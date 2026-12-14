/**
 * Rôle : Règles métier de `verification_challenges` : création d'un
 * challenge (génération du code + hash HMAC), vérification d'un code
 * (matching multi-challenges, gestion des tentatives), consommation.
 *
 * Ne fait aucun SQL — toutes les requêtes passent par
 * `VerificationChallengesRepository`.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/verification-challenges/verification-challenges.repository.ts`
 *   - `apps/api/src/config/configuration.ts` (`fastapi.hmacSecret` pour
 *     le hash des codes)
 *   - `apps/api/src/database/tenant-context.ts`
 *
 * Ressources DB touchées : `verification_challenges` et
 * `auth_verification_deliveries` (via le repository).
 *
 * Opérations prises en charge :
 *   - `create()` retourne un code en clair uniquement à l'appelant autorisé
 *     à l'envoyer immédiatement ;
 *   - `createForDelivery()` chiffre le code et persiste challenge + outbox
 *     atomiquement, sans retourner le code ;
 *   - `verify()` vérifie plusieurs challenges actifs, applique la purpose
 *     autorisée, incrémente les tentatives invalides et consomme le succès ;
 *   - les helpers de lecture, consommation et purge délèguent au repository.
 *
 * À respecter :
 *   - **Le code en clair n'est jamais stocké en base** : le challenge conserve
 *     son HMAC-SHA256 (`code_hash`) et l'outbox conserve uniquement son
 *     chiffrement AES-GCM.
 *   - **Un seul challenge actif par (user, purpose)** — `create()` et
 *     `createForDelivery()` suppriment l'ancien avant d'insérer.
 *   - **Vérification multi-challenges** : le code est testé contre TOUS
 *     les challenges actifs de l'utilisateur, car plusieurs purposes
 *     peuvent coexister (ex. signup + sensitive_action). Le premier qui
 *     matche gagne.
 *   - **Restriction de purpose** : `allowedPurposes` filtre les
 *     challenges acceptés. Un code valide pour `password_reset` soumis
 *     à `verify` (allowed = signup/contact_change) est rejeté
 *     SANS être consommé.
 *   - **Incrément des tentatives uniquement en cas de code invalide**
 *     (ou purpose non autorisée). Un code valide ne consomme qu'un seul
 *     essai (celui qui a réussi).
 *   - **Codes** : 6 chiffres générés via `randomInt(0, 1_000_000)`
 *     (crypto.randomInt — uniformément distribué).
 *   - **Expiration** : 10 minutes (`ttlSeconds = 600`), aligné sur
 *     `verification_challenges_expiry`.
 *   - **Tentatives max** : 5 (`maxAttempts = 5`), aligné sur le défaut
 *     de la colonne.
 *   - Erreurs métier : `BadRequestException` avec `code` stable
 *     (`auth.challenge_invalid`, `auth.challenge_expired`,
 *     `auth.challenge_attempts_exceeded`, `auth.challenge_wrong_purpose`).
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security et
 * 0026_auth_verification_delivery.
 */

import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt } from 'node:crypto';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import {
  type ChallengeChannel,
  type ChallengePurpose,
} from './verification-challenges.dto';
import {
  VerificationChallengesRepository,
  type ChallengeRow,
} from './verification-challenges.repository';
import { AuthVerificationDeliveryCipher } from './auth-verification-delivery-cipher';

/** TTL par défaut d'un challenge : 10 minutes. */
export const DEFAULT_CHALLENGE_TTL_SECONDS = 600;

/** Nombre maximal de tentatives avant verrouillage. */
export const DEFAULT_MAX_ATTEMPTS = 5;

/**
 * Entrée de `create()`. Appelée par `RegisterUseCase`,
 * `PasswordResetUseCase`, `VerifyUseCase` (resend),
 * `MfaChallengeUseCase`, `MfaEnrollUseCase`.
 */
export interface CreateChallengeInput {
  /** UUID de l'utilisateur cible (déjà créé, même en `pending_verification`). */
  userId: string;
  /** Canal de diffusion. */
  channel: ChallengeChannel;
  /** Adresse email ou numéro E.164 — la cible qui recevra le code. */
  target: string;
  /** Purpose du challenge. */
  purpose: ChallengePurpose;
  /** Durée de validité personnalisée, en secondes. */
  ttlSeconds?: number;
  /** Parcours à reprendre après vérification d'un challenge signup. */
  nextAction?: 'password-reset';
}

@Injectable()
export class VerificationChallengesService {
  private readonly logger = new Logger(VerificationChallengesService.name);
  private readonly hmacSecret: string;

  /**
   * Initialise le hachage des challenges et le support de livraison chiffrée.
   *
   * @param repo Dépôt SQL pour la création et la vérification des challenges.
   * @param deliveryCipher Chiffre les OTP conservés dans l'outbox durable.
   * @param config Configuration applicative contenant le secret HMAC.
   * @throws Si le secret HMAC est absent ou comporte moins de 32 caractères.
   */
  constructor(
    private readonly repo: VerificationChallengesRepository,
    private readonly deliveryCipher: AuthVerificationDeliveryCipher,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.hmacSecret = config.get('fastapi.hmacSecret', { infer: true });
    if (!this.hmacSecret || this.hmacSecret.length < 32) {
      throw new Error(
        '[verification-challenges] SERVICE_HMAC_SECRET absent ou < 32 caractères.',
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CRÉATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau challenge pour un utilisateur.
   *
   * Étapes :
   *   1. Génère un code à 6 chiffres (crypto.randomInt).
   *   2. Calcule le HMAC-SHA256 hex du code.
   *   3. Remplace les challenges actifs et insère le nouveau en une requête.
   *   4. Retourne le code EN CLAIR pour que l'appelant l'envoie par SMS
   *      ou email — le service ne fait pas l'envoi lui-même.
   *
   * ⚠️ Le code en clair ne doit JAMAIS être loggé. Le retour est destiné
   * exclusivement au gateway d'envoi.
   *
   * @param ctx   Contexte tenant (RLS — `ctx.userId` doit égaler `input.userId`)
   * @param input Identité cible + purpose
   * @returns `{ challengeId, code }` — le code en clair à envoyer
   */
  async create(
    ctx: TenantContext,
    input: CreateChallengeInput,
  ): Promise<{
    challengeId: string;
    code: string;
    createdAt: Date;
    expiresAt: Date;
  }> {
    // Code à 6 chiffres — crypto.randomInt pour distribution uniforme.
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');

    // Hash HMAC-SHA256 (clé = SERVICE_HMAC_SECRET partagé).
    const codeHash = this.hashCode(code);

    // Supprime l'ancien challenge et insère le nouveau en une requête.
    const row = await this.repo.create(ctx, {
      userId: input.userId,
      channel: input.channel,
      target: input.target,
      purpose: input.purpose,
      codeHash,
      ttlSeconds: input.ttlSeconds ?? DEFAULT_CHALLENGE_TTL_SECONDS,
      maxAttempts: DEFAULT_MAX_ATTEMPTS,
    });

    this.logger.log(
      `Challenge créé (user=${input.userId}, purpose=${input.purpose}, channel=${input.channel}, id=${row.id})`,
    );

    return {
      challengeId: row.id,
      code,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  /**
   * Creates a verification challenge and its encrypted delivery request
   * atomically, without returning the plaintext code to the caller.
   *
   * The challenge, encrypted code, and delivery intent are committed
   * atomically. A worker sends the message outside the originating
   * request path. The plaintext code is never returned to the caller.
   *
   * @param ctx Tenant context for the target user.
   * @param input User, destination channel, target, purpose, and optional flow metadata.
   * @returns Challenge identifiers and validity timestamps; never the OTP.
   */
  async createForDelivery(
    ctx: TenantContext,
    input: CreateChallengeInput,
  ): Promise<{
    challengeId: string;
    createdAt: Date;
    expiresAt: Date;
  }> {
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const row = await this.repo.createWithDelivery(
      ctx,
      {
        userId: input.userId,
        channel: input.channel,
        target: input.target,
        purpose: input.purpose,
        codeHash: this.hashCode(code),
        ttlSeconds: input.ttlSeconds ?? DEFAULT_CHALLENGE_TTL_SECONDS,
        maxAttempts: DEFAULT_MAX_ATTEMPTS,
      },
      this.deliveryCipher.encrypt(code),
      input.nextAction ?? null,
    );

    this.logger.log(
      `Challenge et demande de livraison créés (user=${input.userId}, purpose=${input.purpose}, channel=${input.channel}, id=${row.id})`,
    );

    return {
      challengeId: row.id,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // VÉRIFICATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie un code contre les challenges actifs d'un utilisateur.
   *
   * Le code est testé séquentiellement contre tous les challenges
   * actifs. Le premier qui matche ET dont la purpose est dans
   * `allowedPurposes` est consommé.
   *
   * Cas d'erreur :
   *   - Aucun challenge actif       → `auth.challenge_expired` (400)
   *   - Code ne matche aucun        → incrémente les tentatives de
   *     TOUS les challenges, puis `auth.challenge_invalid` (400)
   *   - Code matche mais purpose
   *     non autorisée                → `auth.challenge_wrong_purpose`
   *     (400) — le challenge n'est **pas** consommé (le client peut
   *     utiliser le bon endpoint)
   *   - Tentatives dépassées        → `auth.challenge_attempts_exceeded`
   *     (400) — le challenge est verrouillé
   *
   * @param ctx             Contexte tenant
   * @param userId          UUID de l'utilisateur (déjà résolu par l'appelant)
   * @param code            Code à 6 chiffres fourni par le client
   * @param allowedPurposes Purposes acceptées pour cet endpoint
   * @returns `{ purpose, challengeId }` — purpose du challenge consommé
   *          et son id (utile pour signer un token de continuation, ex.
   *          `resetToken` du flow password-reset).
   */
  async verify(
    ctx: TenantContext,
    userId: string,
    code: string,
    allowedPurposes: readonly ChallengePurpose[],
  ): Promise<{ purpose: ChallengePurpose; challengeId: string }> {
    // 1. Charge tous les challenges actifs.
    const challenges = await this.repo.findAllActiveByUser(ctx, userId);

    if (challenges.length === 0) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-challenge-expired',
        title: 'Code expiré',
        status: 400,
        detail:
          'Aucun code de vérification actif pour ce compte. ' +
          'Relancez la procédure pour recevoir un nouveau code.',
        code: 'auth.challenge_expired',
      });
    }

    // 2. Cherche un match sur le hash.
    const codeHash = this.hashCode(code);
    const match = challenges.find((c) => c.codeHash === codeHash);

    // 3. Pas de match → toutes les tentatives sont incrémentées (anti brute-force).
    if (!match) {
      for (const c of challenges) {
        await this.repo.incrementAttempts(ctx, c.id);
      }
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-challenge-invalid',
        title: 'Code invalide',
        status: 400,
        detail: 'Le code saisi est incorrect.',
        code: 'auth.challenge_invalid',
      });
    }

    // 4. Match mais purpose non autorisée → rejet SANS consommer ni incrémenter.
    if (!allowedPurposes.includes(match.purpose)) {
      this.logger.warn(
        `Code valide mais purpose "${match.purpose}" refusée sur cet endpoint (user=${userId})`,
      );
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-challenge-wrong-purpose',
        title: 'Code utilisé sur le mauvais endpoint',
        status: 400,
        detail:
          `Ce code correspond à une finalité « ${match.purpose} ». ` +
          'Utilisez l’endpoint approprié.',
        code: 'auth.challenge_wrong_purpose',
      });
    }

    // 5. Vérifie les tentatives (déjà garanti par incrementAttempts dans
    //    les appels précédents, mais on revérifie par sécurité).
    if (match.attempts >= match.maxAttempts) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-challenge-attempts-exceeded',
        title: 'Trop de tentatives',
        status: 400,
        detail:
          'Ce code a été verrouillé après trop de tentatives. ' +
          'Relancez la procédure pour recevoir un nouveau code.',
        code: 'auth.challenge_attempts_exceeded',
      });
    }

    // 6. Consomme — idempotent, protège contre une course concurrente.
    const consumed = await this.repo.markConsumed(ctx, match.id);
    if (!consumed) {
      // Course : un autre appel a consommé le challenge entre la lecture
      // et le marquage. On traite comme un code déjà utilisé.
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-challenge-expired',
        title: 'Code déjà utilisé',
        status: 400,
        detail: 'Ce code a déjà été utilisé.',
        code: 'auth.challenge_expired',
      });
    }

    this.logger.log(
      `Challenge vérifié et consommé (user=${userId}, purpose=${match.purpose}, id=${match.id})`,
    );

    return { purpose: match.purpose, challengeId: match.id };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PURGE (worker)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Supprime les challenges expirés avant `before`. Appelée par le
   * worker `expiry-purger`.
   */
  async deleteExpired(ctx: TenantContext, before: Date): Promise<number> {
    return this.repo.deleteExpired(ctx, before);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE ACTIVE (helper pour les use-cases resend)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le challenge actif d'un utilisateur pour une purpose
   * donnée, ou `null` s'il n'en existe aucun.
   *
   * ⚠️ **Utilisé par les endpoints resend** — pour vérifier le
   *    cooldown (`existing.createdAt`) avant de créer un nouveau
   *    challenge. Ne consomme PAS le challenge (contrairement à
   *    `verify`).
   *
   * ⚠️ **Un seul challenge actif par (user, purpose)** — la règle est
   *    garantie par `create()` qui supprime l'ancien. Si 2 challenges
   *    existaient par erreur (race, bug), on retourne le premier
   *    trouvé (le comportement reste correct car `create()` nettoie).
   *
   * @param ctx     Contexte tenant.
   * @param userId  UUID de l'utilisateur cible.
   * @param purpose Purpose attendue (`signup`, `password_reset`, etc.).
   * @returns `ChallengeRow` si un challenge actif existe, `null` sinon.
   */
  async findActiveByPurpose(
    ctx: TenantContext,
    userId: string,
    purpose: ChallengePurpose,
  ): Promise<ChallengeRow | null> {
    return this.repo.findActiveByUserAndPurpose(ctx, userId, purpose);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE PAR ID (helper pour les flows "verify token")
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge un challenge par ID + user + purpose, **sans filtrer sur
   * l'état actif**.
   *
   * ⚠️ **Utilisé par les flows « verify token »** (contact change,
   *    futurs magic links) — le token HMAC porte `{ userId,
   *    challengeId }`, mais le use-case doit lire `channel` + `target`
   *    pour appliquer le changement. Comme le challenge a déjà été
   *    consommé (atomiquement) avant la lecture, `findActiveByPurpose`
   *    retournerait `null`. `findByIdForPurpose` retourne le row
   *    quel que soit son état (actif, consommé, expiré).
   *
   * ⚠️ **Wrapper fin** — aucune logique métier. Délègue à
   *    `repo.findByIdForPurpose()`.
   *
   * ⚠️ **`codeHash` retourné** — ne JAMAIS sérialiser en réponse
   *    HTTP. Le use-case lit uniquement `channel` et `target`.
   *
   * @param ctx         Contexte tenant.
   * @param userId      UUID de `users.id`.
   * @param challengeId UUID du challenge.
   * @param purpose     Purpose attendue (filtre défense-en-profondeur).
   * @returns `ChallengeRow` ou `null`.
   */
  async findByIdForPurpose(
    ctx: TenantContext,
    userId: string,
    challengeId: string,
    purpose: ChallengePurpose,
  ): Promise<ChallengeRow | null> {
    return this.repo.findByIdForPurpose(ctx, userId, challengeId, purpose);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CONSOMMATION ATOMIQUE (helper pour les flows "verify token" / cancel)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Consomme un challenge en vérifiant TOUS les invariants d'activité
   * de manière atomique — `consumed_at IS NULL AND expires_at > now()
   * AND purpose = $3 AND user_id = $2`.
   *
   * **Différence avec `verify(ctx, userId, code, allowedPurposes)`** :
   *   - `verify()` exige un **code** (flow standard code-saisi).
   *   - `consumeIfActive()` NE DEMANDE PAS de code — elle consomme
   *     directement. Utilisée quand le client a déjà prouvé son
   *     identité par un autre moyen (token HMAC signé : `changeToken`,
   *     `cancelToken`).
   *
   * ⚠️ **Ne PAS utiliser `consumeIfActive()` sans preuve préalable** —
   *    sans token HMAC vérifié OU sans session + code, un appelant
   *    pourrait consommer n'importe quel challenge arbitrairement.
   *    Le caller DOIT avoir vérifié le token avant.
   *
   * ⚠️ **Race-safe** — un seul UPDATE concurrent réussit
   *    (`rowCount = 1`). Le caller traite `false` comme « challenge
   *    déjà consommé/expiré/purpose-invalide » — selon le contexte :
   *      - **verify token** → `400 auth.challenge_invalid` ;
   *      - **cancel** → `cancelled: false` (idempotent).
   *
   * ⚠️ **Idempotent par construction** — un 2ᵉ appel avec le même
   *    `(userId, challengeId, purpose)` retourne `false` (le
   *    `consumed_at IS NULL` du WHERE ne matche plus).
   *
   * @param ctx         Contexte tenant.
   * @param userId      UUID de `users.id`.
   * @param challengeId UUID du challenge à consommer.
   * @param purpose     Purpose attendue.
   * @returns `true` si CET appel a effectivement consommé le
   *          challenge ; `false` sinon (déjà consommé / expiré /
   *          mauvaise purpose).
   *
   * @example Verify token (Mode B) — après vérif HMAC
   *   ```ts
   *   const payload = this.tokens.verifyChangeToken(body.changeToken);
   *   if (!payload) throw new BadRequestException({ code: 'auth.change_token_invalid' });
   *   const consumed = await this.challenges.consumeIfActive(
   *     ctx, payload.userId, payload.challengeId, 'contact_change',
   *   );
   *   if (!consumed) throw this.invalidChallenge();
   *   ```
   *
   * @example Cancel — idempotent
   *   ```ts
   *   const cancelled = await this.challenges.consumeIfActive(
   *     ctx, payload.userId, payload.challengeId, 'contact_change',
   *   );
   *   return { ok: true, cancelled };
   *   ```
   */
  async consumeIfActive(
    ctx: TenantContext,
    userId: string,
    challengeId: string,
    purpose: ChallengePurpose,
  ): Promise<boolean> {
    return this.repo.markConsumedForPurpose(ctx, userId, challengeId, purpose);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Calcule le HMAC-SHA256 hexadécimal d'un code.
   *
   * On utilise HMAC (et non SHA-256 pur) pour empêcher une attaque par
   * rainbow table sur les 1 000 000 de codes possibles : sans la clé
   * `SERVICE_HMAC_SECRET`, un attaquant avec accès à la base ne peut
   * pas pré-calculer les hashes.
   */
  private hashCode(code: string): string {
    return createHmac('sha256', this.hmacSecret).update(code).digest('hex');
  }
}
