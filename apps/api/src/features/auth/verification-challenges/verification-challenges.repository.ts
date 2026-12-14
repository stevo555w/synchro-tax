/**
 * Rôle : Dépôt SQL de `verification_challenges`. Seul point d'accès SQL
 * à la table. Toutes les requêtes passent par `TenantContextRunner`
 * (RLS appliquée par la base).
 *
 * ⚠️ Particularité : `verification_challenges` est **user-scoped** (FK
 * `user_id`), pas org-scoped. La RLS (migration 0011) autorise :
 *   - SELECT/UPDATE/DELETE où `user_id = app.user_id`
 *   - INSERT où `user_id = app.user_id`
 * Le `RegisterUseCase` positionne `ctx.userId = new_user.id` avant
 * l'INSERT.
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts`
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `verification_challenges` et
 * `auth_verification_deliveries`.
 *
 * Opérations prises en charge :
 *   - lire les challenges actifs ou un challenge par ID/users/purpose ;
 *   - créer un challenge, avec ou sans demande de livraison durable ;
 *   - incrémenter les tentatives et consommer un challenge sous concurrence ;
 *   - purger les challenges expirés ;
 *   - réclamer une livraison, puis la terminer, l'échouer ou la replanifier.
 *
 * À respecter :
 *   - Jamais d'interpolation : `$1`, `$2`, …
 *   - `code_hash` peut exister dans les rows internes nécessaires à la
 *     vérification, mais ne doit jamais être sérialisé dans une réponse HTTP.
 *   - Un `UPDATE`/`DELETE` ne touche qu'un utilisateur (`WHERE user_id = $1`).
 *   - `attempts` est incrémenté côté SQL (`attempts = attempts + 1`), pas
 *     côté JS, pour rester atomique sous concurrence.
 *   - Le code destiné au worker est chiffré avant son insertion dans l'outbox
 *     et n'est jamais stocké en clair.
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security,
 * 0026_auth_verification_delivery.
 */

import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  ChallengeChannel,
  ChallengePurpose,
} from './verification-challenges.dto';
import type { EncryptedVerificationCode } from './auth-verification-delivery-cipher';

/**
 * Row d'un challenge — **inclut `codeHash`** (nécessaire au service pour
 * la vérification, mais jamais sérialisé en réponse HTTP).
 */
export interface ChallengeRow {
  id: string;
  channel: ChallengeChannel;
  target: string;
  purpose: ChallengePurpose;
  /** ⚠️ Sensible — ne jamais exposer. */
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  createdAt: Date;
  expiresAt: Date;
  consumedAt: Date | null;
  /** A nonterminal, unexpired outbox row exists for this challenge. */
  deliveryPending?: boolean;
  /** The outbox row exhausted retries or could not be decrypted. */
  deliveryFailed?: boolean;
  /** Continuation encoded in the delivery link, when one was queued. */
  nextAction?: 'password-reset' | null;
}

/**
 * Colonnes retournées par les SELECT du repository. Inclut `code_hash`
 * pour la vérification côté service.
 */
const SELECT_COLUMNS = `
  id,
  channel::text             AS channel,
  target,
  purpose::text             AS purpose,
  code_hash                 AS "codeHash",
  attempts,
  max_attempts              AS "maxAttempts",
  created_at                AS "createdAt",
  expires_at                AS "expiresAt",
  consumed_at               AS "consumedAt"
`;

/**
 * Entrée de `create()`. Appelée par `VerificationChallengesService`.
 */
export interface CreateChallengeRowInput {
  userId: string;
  channel: ChallengeChannel;
  target: string;
  purpose: ChallengePurpose;
  /** Empreinte HMAC-SHA256 hexadécimale du code (jamais le code en clair). */
  codeHash: string;
  /** Durée de vie du challenge (secondes). */
  ttlSeconds: number;
  /** Nombre maximal de tentatives (1–20). */
  maxAttempts: number;
  /** Parcours à reprendre après vérification, si applicable. */
  nextAction?: 'password-reset';
}

@Injectable()
export class VerificationChallengesRepository extends SqlRepository {
  /**
   * Creates the challenge repository with tenant-aware SQL execution.
   *
   * @param runner Applies the request's tenant context and database RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste tous les challenges actifs d'un utilisateur.
   *
   * « Actif » = `consumed_at IS NULL` ET `expires_at > now()`. Utilisé
   * par `VerificationChallengesService.verify()` pour tester
   * le code fourni contre tous les challenges en cours (plusieurs
   * purposes peuvent coexister).
   *
   * @param ctx    Contexte tenant (RLS)
   * @param userId UUID de `users.id`
   */
  async findAllActiveByUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<ChallengeRow[]> {
    return this.query<ChallengeRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM verification_challenges
        WHERE user_id = $1
          AND consumed_at IS NULL
          AND expires_at > now()
        ORDER BY created_at DESC`,
      [userId],
    );
  }

  /**
   * Cherche le challenge actif le plus récent pour un (user, purpose) et
   * ajoute l'état de sa livraison asynchrone lorsqu'une ligne d'outbox existe.
   *
   * Utilisé par les flows de login et de resend. « Actif » porte sur le
   * challenge, pas sur sa livraison : un code déjà envoyé reste vérifiable
   * et un échec de livraison n'invalide pas le challenge.
   *
   * @param ctx Contexte tenant (RLS).
   * @param userId UUID du propriétaire du challenge.
   * @param purpose Type de challenge recherché.
   * @returns Le challenge actif le plus récent, avec ses états d'outbox,
   *   ou `null` si aucun challenge actif n'existe.
   */
  async findActiveByUserAndPurpose(
    ctx: TenantContext,
    userId: string,
    purpose: ChallengePurpose,
  ): Promise<ChallengeRow | null> {
    return this.queryOne<ChallengeRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS},
              (
                SELECT d.next_action
                  FROM auth_verification_deliveries d
                 WHERE d.user_id = $1
                   AND d.challenge_id = verification_challenges.id
              ) AS "nextAction",
              EXISTS (
                SELECT 1
                  FROM auth_verification_deliveries d
                 WHERE d.user_id = $1
                   AND d.challenge_id = verification_challenges.id
                   AND d.completed_at IS NULL
                   AND d.failed_at IS NULL
                   AND d.expires_at > now()
              ) AS "deliveryPending",
              EXISTS (
                SELECT 1
                  FROM auth_verification_deliveries d
                 WHERE d.user_id = $1
                   AND d.challenge_id = verification_challenges.id
                   AND d.failed_at IS NOT NULL
              ) AS "deliveryFailed"
         FROM verification_challenges
        WHERE user_id = $1
          AND purpose = $2::challenge_purpose
          AND consumed_at IS NULL
          AND expires_at > now()
        ORDER BY created_at DESC
        LIMIT 1`,
      [userId, purpose],
    );
  }

  /**
   * Cherche un challenge par **ID + user + purpose**, **SANS filtrer
   * sur l'état actif** (contrairement à `findActiveByUserAndPurpose`).
   *
   * **Cas d'usage** — les flows « contact change » ont besoin de lire
   * `channel` + `target` APRÈS avoir consommé le challenge (le row
   * existe toujours, juste avec `consumed_at` set). Utiliser
   * `findActiveByUserAndPurpose` retournerait `null` dans ce cas.
   *
   * ⚠️ **Ne PAS confondre avec `findActiveByUserAndPurpose`** —
   *    cette dernière filtre sur `consumed_at IS NULL AND expires_at >
   *    now()`, utile pour les flows « avant consommation » (resend
   *    cooldown, verify pre-read). `findByIdForPurpose` retourne le
   *    row **quel que soit son état** (consommé, expiré, actif).
   *
   * ⚠️ **Filtre `purpose` obligatoire** — un caller qui ne connaît
   *    que l'ID (ex. depuis un token HMAC) doit toujours préciser
   *    la purpose attendue. Sinon un token `password_reset` leaké
   *    pourrait servir à lire un challenge `contact_change` du même
   *    user.
   *
   * ⚠️ **Filtre `user_id` explicite** — même si RLS le fait déjà,
   *    l'expliciter garantit l'index (idx_challenges_user_purpose_id)
   *    et documente l'intention.
   *
   * @param ctx         Contexte tenant (RLS — `ctx.userId` doit
   *                    correspondre à `userId`).
   * @param userId      UUID de `users.id` (propriétaire du challenge).
   * @param challengeId UUID du challenge à charger.
   * @param purpose     Purpose attendue — rejette si le challenge a
   *                    une autre purpose (défense en profondeur).
   * @returns Le row complet (avec `codeHash` — à ne JAMAIS exposer)
   *          ou `null` si introuvable.
   *
   * @example
   *   ```ts
   *   const row = await this.repo.findByIdForPurpose(
   *     ctx, userId, challengeId, 'contact_change',
   *   );
   *   if (!row) throw new BadRequestException({ code: 'auth.challenge_invalid' });
   *   // row.channel = 'email', row.target = 'new@example.cm'
   *   ```
   */
  async findByIdForPurpose(
    ctx: TenantContext,
    userId: string,
    challengeId: string,
    purpose: ChallengePurpose,
  ): Promise<ChallengeRow | null> {
    return this.queryOne<ChallengeRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM verification_challenges
        WHERE id = $1
          AND user_id = $2
          AND purpose = $3::challenge_purpose
        LIMIT 1`,
      [challengeId, userId, purpose],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Consomme un challenge de manière **atomique** en vérifiant TOUTES
   * les conditions d'activité dans le `WHERE`.
   *
   * Différence avec `markConsumed()` :
   *   - `markConsumed()` ne filtre QUE `consumed_at IS NULL` — race-safe
   *     pour un ID connu, mais ne protège pas contre un challenge
   *     **expiré** entre la lecture et l'UPDATE.
   *   - `markConsumedForPurpose()` filtre aussi `expires_at > now()`
   *     et `purpose = $3`. **Recommandé** pour les flows « verify
   *     token » où le client ne fournit PAS de code — le serveur doit
   *     re-vérifier TOUTES les invariants avant de consommer.
   *
   * ⚠️ **Race-safe** — `WHERE consumed_at IS NULL` garantit qu'UN
   *    SEUL appel concurrent réussit (`rowCount = 1`). Un 2ᵉ appel
   *    retourne `false` immédiatement (pas d'exception — le caller
   *    décide comment mapper : `auth.challenge_invalid` pour
   *    verify, `cancelled: false` pour cancel).
   *
   * ⚠️ **`expires_at > now()` inclus** — au moment exact où le
   *    challenge expire, il ne peut plus être consommé. Le caller
   *    doit traiter `false` comme « challenge expiré/consommé »
   *    (idempotent).
   *
   * ⚠️ **`purpose` explicite** — même remarque que `findByIdForPurpose` :
   *    défense en profondeur contre un token leaké d'un autre flow.
   *
   * ⚠️ **`user_id` explicite** — même remarque (RLS en plus).
   *
   * ⚠️ **Pas de `RETURNING`** — on ne fait qu'un boolean, pas besoin
   *    de recharger le row (le caller a déjà les `channel`/`target`
   *    via `findByIdForPurpose` si nécessaire).
   *
   * @param ctx         Contexte tenant.
   * @param userId      UUID de `users.id`.
   * @param challengeId UUID du challenge à consommer.
   * @param purpose     Purpose attendue.
   * @returns `true` si CET appel a effectivement consommé le
   *          challenge ; `false` s'il était déjà consommé, expiré,
   *          ou avec une purpose différente.
   *
   * @example Verify token (Mode B) — race-safe
   *   ```ts
   *   const consumed = await this.repo.markConsumedForPurpose(
   *     ctx, payload.userId, payload.challengeId, 'contact_change',
   *   );
   *   if (!consumed) throw new BadRequestException({ code: 'auth.challenge_invalid' });
   *   ```
   *
   * @example Cancel — idempotent
   *   ```ts
   *   const cancelled = await this.repo.markConsumedForPurpose(
   *     ctx, payload.userId, payload.challengeId, 'contact_change',
   *   );
   *   return { ok: true, cancelled };
   *   ```
   */
  async markConsumedForPurpose(
    ctx: TenantContext,
    userId: string,
    challengeId: string,
    purpose: ChallengePurpose,
  ): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `UPDATE verification_challenges
          SET consumed_at = now()
        WHERE id = $1
          AND user_id = $2
          AND purpose = $3::challenge_purpose
          AND consumed_at IS NULL
          AND expires_at > now()`,
      [challengeId, userId, purpose],
    );
    return count > 0;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Remplace les challenges actifs de même purpose et insère le nouveau.
   *
   * La suppression et l'insertion partagent une seule requête DB. La CTE
   * `cleared` impose la dépendance avant l'INSERT, tout en calculant
   * `expires_at` côté SQL pour éviter les dérives d'horloge.
   *
   * @param ctx Contexte tenant du propriétaire.
   * @param input Contact, purpose, empreinte du code et limites du challenge.
   * @returns Le challenge créé avec ses dates calculées par la base.
   * @throws Si l'insertion ne retourne aucune ligne.
   */
  async create(
    ctx: TenantContext,
    input: CreateChallengeRowInput,
  ): Promise<ChallengeRow> {
    const row = await this.queryOne<ChallengeRow>(
      ctx,
      `WITH removed AS (
         DELETE FROM verification_challenges
          WHERE user_id = $1
            AND purpose = $4::challenge_purpose
            AND consumed_at IS NULL
          RETURNING id
       ),
       cleared AS (
         SELECT count(*) FROM removed
       )
       INSERT INTO verification_challenges
         (user_id, channel, target, purpose, code_hash, max_attempts, expires_at)
       SELECT $1, $2::contact_channel, $3, $4::challenge_purpose, $5, $6,
              now() + make_interval(secs => $7)
         FROM cleared
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.userId,
        input.channel,
        input.target,
        input.purpose,
        input.codeHash,
        input.maxAttempts,
        input.ttlSeconds,
      ],
    );
    if (!row) {
      throw new Error('verification_challenges: INSERT sans RETURNING');
    }
    return row;
  }

  /**
   * Remplace le challenge actif et insère sa demande de livraison chiffrée
   * dans la même instruction SQL.
   *
   * La chaîne de CTE garantit qu'une ligne d'outbox ne peut exister sans son
   * challenge. L'empreinte du code sert à la vérification ultérieure ; le code
   * chiffré est réservé au worker de livraison.
   *
   * @param ctx Contexte tenant dont l'utilisateur doit correspondre à `input.userId`.
   * @param input Paramètres du challenge, dont l'empreinte irréversible du code.
   * @param encryptedCode Texte chiffré authentifié, IV et tag utilisés par le worker.
   * @returns Métadonnées du challenge, sans code en clair.
   * @throws Si l'insertion du challenge ou de l'outbox ne retourne aucune ligne.
   */
  async createWithDelivery(
    ctx: TenantContext,
    input: CreateChallengeRowInput,
    encryptedCode: EncryptedVerificationCode,
    nextAction: 'password-reset' | null = input.nextAction ?? null,
  ): Promise<ChallengeRow> {
    const row = await this.queryOne<ChallengeRow>(
      ctx,
      `WITH removed AS (
         DELETE FROM verification_challenges
          WHERE user_id = $1
            AND purpose = $4::challenge_purpose
            AND consumed_at IS NULL
          RETURNING id
       ),
       cleared AS (
         SELECT count(*) FROM removed
       ),
       created AS (
         INSERT INTO verification_challenges
           (user_id, channel, target, purpose, code_hash, max_attempts, expires_at)
         SELECT $1, $2::contact_channel, $3, $4::challenge_purpose, $5, $6,
                now() + make_interval(secs => $7)
           FROM cleared
         RETURNING id, user_id, channel::text AS channel, target,
                   purpose::text AS purpose, code_hash AS "codeHash",
                   attempts, max_attempts AS "maxAttempts",
                   created_at AS "createdAt", expires_at AS "expiresAt",
                   consumed_at AS "consumedAt"
       ),
       queued AS (
         INSERT INTO auth_verification_deliveries
           (user_id, challenge_id, encrypted_code, encryption_iv,
            encryption_auth_tag, expires_at, next_action)
         SELECT created.user_id, created.id, $8, $9, $10,
                created."expiresAt", $11
           FROM created
         RETURNING challenge_id
       )
       SELECT created.id, created.channel, created.target, created.purpose,
              created."codeHash", created.attempts, created."maxAttempts",
              created."createdAt", created."expiresAt", created."consumedAt"
         FROM created
         JOIN queued ON queued.challenge_id = created.id`,
      [
        input.userId,
        input.channel,
        input.target,
        input.purpose,
        input.codeHash,
        input.maxAttempts,
        input.ttlSeconds,
        encryptedCode.ciphertext,
        encryptedCode.iv,
        encryptedCode.authTag,
        nextAction,
      ],
    );
    if (!row) {
      throw new Error('verification_challenges: INSERT outbox sans RETURNING');
    }
    return row;
  }

  /**
   * Incrémente `attempts` de manière atomique.
   *
   * Si `attempts + 1 > max_attempts`, la mise à jour n'affecte aucune
   * ligne (WHERE bloque) et `null` est retourné : le challenge est
   * verrouillé, plus aucune vérification ne peut aboutir.
   *
   * @param ctx Contexte tenant.
   * @param id Identifiant du challenge à incrémenter.
   * @returns Le row après incrément, ou `null` si `max_attempts` est atteint.
   */
  async incrementAttempts(
    ctx: TenantContext,
    id: string,
  ): Promise<ChallengeRow | null> {
    return this.queryOne<ChallengeRow>(
      ctx,
      `UPDATE verification_challenges
          SET attempts = attempts + 1
        WHERE id = $1
          AND attempts < max_attempts
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  /**
   * Marque un challenge comme consommé.
   *
   * Idempotent par construction : si `consumed_at` est déjà non-null,
   * l'UPDATE n'affecte aucune ligne. Permet au caller de détecter une
   * course (deux vérifications concurrentes du même code).
   *
   * @param ctx Contexte tenant.
   * @param id Identifiant du challenge à consommer.
   * @returns `true` si le challenge vient d'être consommé par cet appel.
   */
  async markConsumed(ctx: TenantContext, id: string): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `UPDATE verification_challenges
          SET consumed_at = now()
        WHERE id = $1
          AND consumed_at IS NULL`,
      [id],
    );
    return count > 0;
  }

  /**
   * Supprime les challenges expirés avant `before` — réservé au worker
   * `expiry-purger` (rétention).
   *
   * @param ctx Contexte système/tenant autorisé à purger les challenges.
   * @param before Seuil de rétention; seules les lignes expirées avant cette
   *   date et déjà consommées ou effectivement expirées sont supprimées.
   * @returns Nombre de lignes supprimées.
   */
  async deleteExpired(ctx: TenantContext, before: Date): Promise<number> {
    return this.execute(
      ctx,
      `DELETE FROM verification_challenges
        WHERE expires_at < $1
          AND (consumed_at IS NOT NULL OR expires_at < now())`,
      [before],
    );
  }
}
