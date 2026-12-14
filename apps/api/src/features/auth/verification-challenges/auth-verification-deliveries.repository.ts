import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { EncryptedVerificationCode } from './auth-verification-delivery-cipher';
import type { ChallengePurpose } from './verification-challenges.dto';

/**
 * Nombre maximal de tentatives d'envoi pour un challenge de vérification.
 *
 * Cette valeur doit rester alignée sur la contrainte SQL `attempts` et sur la
 * politique de reprise du worker.
 */
export const MAX_AUTH_VERIFICATION_DELIVERY_ATTEMPTS = 5;

/**
 * Demande d'envoi durable réclamée par un worker pour une tentative.
 *
 * Le code OTP chiffré reste dans cette structure interne ; il ne doit être
 * déchiffré que pour l'envoi immédiat, jamais journalisé ni exposé.
 */
export interface ClaimedAuthVerificationDelivery extends EncryptedVerificationCode {
  /** Identifiant de la ligne d'outbox. */
  id: string;
  /** Jeton de bail requis pour terminer, échouer ou replanifier cette demande. */
  claimToken: string;
  /** Nombre de tentatives après l'acquisition de cette demande. */
  attempts: number;
  /** Compte propriétaire du challenge de vérification. */
  userId: string;
  /** Challenge de vérification associé à cet envoi. */
  challengeId: string;
  /** Finalité du challenge, utilisée pour choisir le message et le lien. */
  purpose: ChallengePurpose;
  /** Canal de livraison choisi lors de la création du challenge. */
  channel: 'email' | 'phone';
  /** Adresse e-mail ou numéro E.164 destinataire du code. */
  target: string;
  /** Nom d'affichage utilisé pour personnaliser l'e-mail. */
  fullName: string;
  /** Langue utilisée pour traduire le message envoyé. */
  locale: string;
  /** Action éventuellement reprise après la vérification d'un challenge signup. */
  nextAction: 'password-reset' | null;
  /** Adresse email vérifiée, utilisable comme secours pour un SMS de changement de contact. */
  email: string | null;
  /** Indique si l'adresse email du compte a été vérifiée. */
  emailVerifiedAt: Date | null;
}

/**
 * Dépôt exécuté en contexte système pour réclamer et faire évoluer les
 * demandes d'envoi de codes de vérification sur tous les parcours auth.
 *
 * Les requêtes utilisateur créent l'outbox via le dépôt de challenges ; ce
 * dépôt réservé au worker est le seul à modifier l'état des livraisons.
 */
@Injectable()
export class AuthVerificationDeliveriesRepository extends SqlRepository {
  /**
   * Initialise le dépôt avec le runner de contexte tenant/système partagé.
   *
   * @param runner Exécute les requêtes du worker avec les privilèges système.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Réclame le prochain envoi admissible et supprime les anciennes lignes
   * d'outbox devenues inutiles.
   *
   * La réclamation incrémente le nombre de tentatives et établit un bail de
   * deux minutes. `FOR UPDATE SKIP LOCKED` permet à plusieurs instances API
   * de travailler en parallèle sans réclamer la même ligne. Un challenge
   * expiré ou consommé n'est jamais envoyé ; les demandes ayant épuisé leurs
   * tentatives sont marquées en échec avant la sélection.
   *
   * @returns Une demande réclamée, ou `null` si aucune ligne n'est prête.
   */
  async claimNext(): Promise<ClaimedAuthVerificationDelivery | null> {
    return this.runner.runAsSystem(async (q) => {
      await q.query(
        `DELETE FROM auth_verification_deliveries d
          USING verification_challenges c
         WHERE d.challenge_id = c.id
           AND (
             d.expires_at <= now()
             OR c.consumed_at IS NOT NULL
             OR (
               (d.completed_at IS NOT NULL OR d.failed_at IS NOT NULL)
               AND d.created_at < now() - INTERVAL '30 days'
             )
           )`,
      );

      await q.query(
        `UPDATE auth_verification_deliveries
            SET failed_at = now(),
                locked_until = NULL,
                claim_token = NULL,
                encrypted_code = NULL,
                encryption_iv = NULL,
                encryption_auth_tag = NULL,
                last_error_code = 'max_attempts_exhausted'
          WHERE completed_at IS NULL
            AND failed_at IS NULL
            AND attempts >= $1
            AND (locked_until IS NULL OR locked_until < now())`,
        [MAX_AUTH_VERIFICATION_DELIVERY_ATTEMPTS],
      );

      const { rows } = await q.query<ClaimedAuthVerificationDelivery>(
        `WITH candidate AS (
           SELECT d.id
             FROM auth_verification_deliveries d
             JOIN verification_challenges c ON c.id = d.challenge_id
            WHERE d.completed_at IS NULL
              AND d.failed_at IS NULL
              AND d.available_at <= now()
              AND (d.locked_until IS NULL OR d.locked_until < now())
              AND d.expires_at > now()
              AND c.consumed_at IS NULL
              AND d.attempts < $1
            ORDER BY d.available_at, d.created_at
            FOR UPDATE OF d SKIP LOCKED
            LIMIT 1
         ),
         claimed AS (
           UPDATE auth_verification_deliveries d
              SET attempts = d.attempts + 1,
                  locked_until = now() + INTERVAL '2 minutes',
                  claim_token = gen_random_uuid()
             FROM candidate
            WHERE d.id = candidate.id
           RETURNING d.id, d.user_id AS "userId",
                     d.challenge_id AS "challengeId",
                     d.encrypted_code AS ciphertext,
                     d.encryption_iv AS iv,
                     d.encryption_auth_tag AS "authTag",
                     d.next_action AS "nextAction",
                     d.attempts, d.claim_token AS "claimToken"
         )
         SELECT claimed.id, claimed."userId", claimed."challengeId",
                claimed.ciphertext, claimed.iv, claimed."authTag",
                claimed.attempts, claimed."claimToken",
                c.channel::text AS channel, c.target,
                c.purpose::text AS purpose,
                u.full_name AS "fullName", u.locale,
                claimed."nextAction",
                u.email, u.email_verified_at AS "emailVerifiedAt"
           FROM claimed
           JOIN verification_challenges c ON c.id = claimed."challengeId"
           JOIN users u ON u.id = claimed."userId"`,
        [MAX_AUTH_VERIFICATION_DELIVERY_ATTEMPTS],
      );
      return rows[0] ?? null;
    });
  }

  /**
   * Termine une livraison acceptée par le fournisseur et efface le code OTP
   * chiffré.
   *
   * Le jeton de réclamation empêche un worker dont le bail a été remplacé de
   * terminer la demande d'un autre worker.
   *
   * @param id Identifiant de la ligne d'outbox.
   * @param claimToken Jeton de bail retourné par {@link claimNext}.
   * @returns `true` si cette réclamation a modifié la ligne, sinon `false`.
   */
  async markCompleted(id: string, claimToken: string): Promise<boolean> {
    const updated = await this.executeAsSystem(
      `UPDATE auth_verification_deliveries
          SET completed_at = now(),
              locked_until = NULL,
              claim_token = NULL,
              encrypted_code = NULL,
              encryption_iv = NULL,
              encryption_auth_tag = NULL,
              last_error_code = NULL
        WHERE id = $1 AND claim_token = $2 AND completed_at IS NULL`,
      [id, claimToken],
    );
    return updated > 0;
  }

  /**
   * Marque définitivement une livraison en échec et efface son code OTP
   * chiffré.
   *
   * @param id Identifiant de la ligne d'outbox.
   * @param claimToken Jeton de bail retourné par {@link claimNext}.
   * @param errorCode Code interne stable décrivant l'échec définitif.
   * @returns `true` si cette réclamation a modifié la ligne, sinon `false`.
   */
  async markFailed(
    id: string,
    claimToken: string,
    errorCode: string,
  ): Promise<boolean> {
    const updated = await this.executeAsSystem(
      `UPDATE auth_verification_deliveries
          SET failed_at = now(),
              locked_until = NULL,
              claim_token = NULL,
              encrypted_code = NULL,
              encryption_iv = NULL,
              encryption_auth_tag = NULL,
              last_error_code = $3
        WHERE id = $1 AND claim_token = $2 AND completed_at IS NULL`,
      [id, claimToken, errorCode],
    );
    return updated > 0;
  }

  /**
   * Libère une tentative rejetée par le fournisseur et planifie la suivante.
   *
   * Le code OTP reste chiffré dans l'outbox. Le jeton rend la mise à jour
   * conditionnelle au fait que le worker détient toujours le bail.
   *
   * @param id Identifiant de la ligne d'outbox.
   * @param claimToken Jeton de bail retourné par {@link claimNext}.
   * @param errorCode Code interne stable décrivant le dernier échec.
   * @param delaySeconds Délai en secondes avant la prochaine réclamation.
   * @returns `true` si la reprise a été planifiée, sinon `false`.
   */
  async scheduleRetry(
    id: string,
    claimToken: string,
    errorCode: string,
    delaySeconds: number,
  ): Promise<boolean> {
    const updated = await this.executeAsSystem(
      `UPDATE auth_verification_deliveries
          SET available_at = now() + make_interval(secs => $4),
              locked_until = NULL,
              claim_token = NULL,
              last_error_code = $3
        WHERE id = $1 AND claim_token = $2 AND completed_at IS NULL`,
      [id, claimToken, errorCode, delaySeconds],
    );
    return updated > 0;
  }
}
