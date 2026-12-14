/**
 * Rôle : **Rate-limiting défensif** du flow MFA (étape 2) — protège
 * contre le bruteforce du code TOTP/recovery après un login password
 * réussi.
 *
 * 3 compteurs Redis indépendants :
 *
 *   1. **Per-token attempts** — max 5 tentatives par `challengeToken`.
 *      Clé : `mfa:token:attempts:{sha256(token)}`.
 *      TTL  : expiration du token (≤ 5 min).
 *      Effet : après 5 essais, tout nouvel essai (même avec le bon
 *              code) → 401 `auth.mfa_challenge_too_many_attempts`.
 *              L'utilisateur doit refaire `POST /v1/auth/login` pour
 *              obtenir un nouveau token.
 *
 *   2. **Per-user lockout** — max 10 échecs consécutifs sur 15 min.
 *      Clé : `mfa:user:failures:{userId}`.
 *      TTL  : 15 min (fenêtre glissante).
 *      Effet : après 10 échecs, tout nouvel essai MFA pour cet user
 *              (même avec un nouveau token) → 403 `auth.user_locked`
 *              (aligné sur le lockout password de `LoginUseCase`).
 *
 *   3. **Success reset** — sur succès, on supprime le compteur
 *      user-failures et le compteur token-attempts (nettoyage
 *      immédiat, pas besoin d'attendre le TTL).
 *
 * ⚠️ **Pourquoi Redis et pas DB** :
 *      - TTL natif (pas de job de nettoyage) ;
 *      - atomicité INCR (pas de race multi-instance) ;
 *      - latence sous-milliseconde (le rate-limit ne doit pas ralentir
 *        le flow normal) ;
 *      - le codebase utilise déjà Redis pour `oauth-state` (voir
 *        `oauth-state.service.ts`).
 *
 * ⚠️ **Pourquoi 2 compteurs et pas 1** :
 *      - Le compteur per-token empêche le bruteforce sur UN token
 *        donné (5 essais max sur 1M combos → 0,0005 % de chance).
 *      - Le compteur per-user empêche le contournement par re-login
 *        (l'attaquant ne peut pas relancer `login` en boucle pour
 *        reset le compteur token).
 *      - Les 2 sont nécessaires pour une défense en profondeur.
 *
 * ⚠️ **Client Redis partagé** — ce service utilise le singleton
 *    `ioredis` exposé par `RedisService.getClient()` (voir
 *    `apps/api/src/common/redis/redis.service.ts`). C'est le pattern
 *    documenté pour les « consommateurs avancés » (BullMQ, token bucket
 *    rate-limit, cache) : un SEUL client, pas de `new Redis()` ad-hoc.
 *    La fermeture propre est gérée par `RedisService.onModuleDestroy()`
 *    (SIGTERM → `quit()`).
 *
 *    ⚠️ **Ne JAMAIS `quit()` ce client** depuis ce service — la
 *       fermeture est centralisée dans `RedisService`.
 *
 * ⚠️ **DI** — `AuthModule` doit importer `RedisModule` (ou le module
 *    qui exporte `RedisService`) pour que ce service puisse être
 *    instancié. Sans cet import, `NestFactory.create()` throw au boot
 *    avec `Nest can't resolve dependencies of MfaChallengeRateLimiter` —
 *    fail-fast préférable à une erreur runtime à la première requête.
 *
 * ⚠️ **`userAgent` non utilisé dans le rate-limit** — le fingerprint
 *    IP/UA est géré par `MfaChallengeUseCase` (log warn, pas de
 *    blocage). Le rate-limit se base uniquement sur le token et
 *    l'userId, qui sont des clés stables et fiables.
 *
 * ⚠️ **Comparaison à `MAX_TOKEN_ATTEMPTS = 5`** — aligné sur
 *    `verification_challenges.max_attempts` (défaut DB). Même
 *    philosophie : 5 essais avant verrouillage.
 *
 * ⚠️ **Comparaison à `MAX_USER_FAILURES = 10`** — 2× le max par token
 *    pour permettre à un utilisateur légitime de rater 2 tokens
 *    successifs (ex. : 2 SMS TOTP en retard) avant d'être verrouillé.
 *    Une fois verrouillé, il doit attendre 15 min ou contacter le
 *    support.
 *
 * Dépend de :
 *   - `../common/redis/redis.service.ts` (`RedisService` —
 *     `getClient()` pour le client partagé, cycle de vie géré)
 *   - `../common/redis/redis.client.ts` (`GucRedisClient` — alias de
 *     type pour le client `ioredis`)
 *   - `@nestjs/common` (`ForbiddenException`, `Injectable`, `Logger`,
 *     `UnauthorizedException`)
 *
 * Ressources DB touchées : AUCUNE (Redis uniquement).
 *
 * Ressources Redis touchées :
 *   - `mfa:token:attempts:{sha256(token)}` (INCR, EXPIRE, DEL) ;
 *   - `mfa:user:failures:{userId}` (INCR, EXPIRE, GET, DEL).
 *
 * Utilisé par :
 *   - `MfaChallengeUseCase` — `checkAndIncrementTokenAttempts()`,
 *     `checkUserLockout()`, `recordUserFailure()`,
 *     `clearUserFailures()`, `clearTokenAttempts()`.
 *
 * Migration d'origine : aucune (Redis uniquement).
 */

import {
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';

import { type GucRedisClient } from '../common/redis/redis.client';
import { RedisService } from '../common/redis/redis.service';

// ══════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════

/**
 * Nombre maximal de tentatives par challenge token. Aligné sur
 * `verification_challenges.max_attempts` (défaut DB = 5).
 */
const MAX_TOKEN_ATTEMPTS = 5;

/**
 * Nombre maximal d'échecs consécutifs par utilisateur avant lockout
 * (15 min). Aligné sur le lockout password (`LoginUseCase` :
 * `MAX_FAILED_ATTEMPTS = 5`, `LOCK_SECONDS = 900`), mais doublé pour
 * permettre 2 tokens successifs (ex. SMS TOTP en retard).
 */
const MAX_USER_FAILURES = 10;

/**
 * TTL du compteur user-failures (secondes) — 15 min. Aligné sur le
 * lockout password.
 */
const USER_FAILURE_WINDOW_SECONDS = 15 * 60;

/**
 * Préfixe des clés Redis. Espace de noms pour éviter les collisions
 * avec d'autres rate-limits (`oauth:state:`, `bull:`, etc.).
 */
const TOKEN_KEY_PREFIX = 'mfa:token:attempts:';
const USER_KEY_PREFIX = 'mfa:user:failures:';

// ══════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════

/** Résultat de `checkAndIncrementTokenAttempts()`. */
export interface TokenAttemptResult {
  /** `true` si l'essai est autorisé (< MAX_TOKEN_ATTEMPTS). */
  readonly allowed: boolean;
  /** Nombre d'essais restants AVANT ce check (info de debug). */
  readonly attemptsLeft: number;
}

/** Résultat de `checkUserLockout()`. */
export interface UserLockoutResult {
  /** `true` si l'utilisateur est verrouillé (>= MAX_USER_FAILURES). */
  readonly locked: boolean;
  /** Nombre d'échecs restants avant lockout (info de debug). */
  readonly failuresLeft: number;
}

// ══════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════

@Injectable()
export class MfaChallengeRateLimiter {
  private readonly logger = new Logger(MfaChallengeRateLimiter.name);

  /**
   * Client `ioredis` brut, résolu une fois au constructeur depuis
   * `RedisService.getClient()`. Utilisé pour tous les appels
   * (`incr`, `expire`, `get`, `del`).
   *
   * ⚠️ **Ne jamais `quit()`** ce client — la fermeture propre est
   *    gérée par `RedisService.onModuleDestroy()` (SIGTERM).
   */
  private readonly redis: GucRedisClient;

  constructor(redisService: RedisService) {
    this.redis = redisService.getClient();
    this.logger.log(
      'MfaChallengeRateLimiter initialisé ' +
        `(per-token=${MAX_TOKEN_ATTEMPTS}, per-user=${MAX_USER_FAILURES}/${USER_FAILURE_WINDOW_SECONDS}s)`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════
  // PER-TOKEN ATTEMPTS
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Incrémente le compteur d'essais pour un challenge token et vérifie
   * si l'essai est autorisé.
   *
   * ⚠️ **Atomique** — `INCR` + `EXPIRE` (sur la 1ʳᵉ incrémentation
   *    uniquement, pour ne pas reset le TTL à chaque appel). ioredis
   *    garantit l'atomicité de `INCR` côté Redis, donc pas de race
   *    multi-instance.
   *
   * ⚠️ **`INCR` sur clé inexistante retourne 1** — on utilise ce
   *    signal pour poser le TTL UNE SEULE FOIS. Sans ce guard, un
   *    attaquant qui spammerait l'endpoint prolongerait
   *    indéfiniment le TTL du compteur (il ne serait jamais purgé).
   *
   * @param tokenHash SHA-256 hex du challenge token (64 chars) — clé
   *                  Redis. Jamais le token brut (fuite en logs).
   * @param ttlSeconds TTL restant du token (calculé depuis `exp` du
   *                   payload). Utilisé UNIQUEMENT à la 1ʳᵉ incrémentation.
   * @throws UnauthorizedException (401) `auth.mfa_challenge_too_many_attempts`
   *         si `count > MAX_TOKEN_ATTEMPTS`.
   *
   * @example
   * ```ts
   * const tokenHash = createHash('sha256').update(token).digest('hex');
   * await this.rateLimiter.checkAndIncrementTokenAttempts(
   *   tokenHash,
   *   expiresAt - Math.floor(Date.now() / 1000),
   * );
   * ```
   */
  async checkAndIncrementTokenAttempts(
    tokenHash: string,
    ttlSeconds: number,
  ): Promise<TokenAttemptResult> {
    const key = `${TOKEN_KEY_PREFIX}${tokenHash}`;
    const count = await this.redis.incr(key);

    if (count === 1) {
      // 1ʳᵉ incrémentation — poser le TTL. `Math.max(1, ...)` évite
      // un TTL négatif ou nul (Redis rejette `EXPIRE 0`).
      await this.redis.expire(key, Math.max(1, ttlSeconds));
    }

    if (count > MAX_TOKEN_ATTEMPTS) {
      this.logger.warn(
        `MFA token rate-limit atteint (tokenHash=${tokenHash.slice(0, 8)}…, ` +
          `attempts=${count}/${MAX_TOKEN_ATTEMPTS})`,
      );
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-mfa-challenge-too-many-attempts',
        title: 'Trop de tentatives MFA',
        status: 401,
        detail:
          'Trop de tentatives sur ce challenge. Reconnectez-vous pour ' +
          'obtenir un nouveau code MFA.',
        code: 'auth.mfa_challenge_too_many_attempts',
      });
    }

    return {
      allowed: true,
      attemptsLeft: MAX_TOKEN_ATTEMPTS - count,
    };
  }

  // ══════════════════════════════════════════════════════════════════════
  // PER-USER LOCKOUT
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Vérifie si l'utilisateur est verrouillé (>= MAX_USER_FAILURES dans
   * la fenêtre glissante de 15 min).
   *
   * ⚠️ **Lecture seule** — ne modifie pas le compteur. À appeler AVANT
   *    la validation du code. `recordUserFailure()` est appelé APRÈS
   *    si le code échoue.
   *
   * ⚠️ **Ne supprime PAS la clé expirée** — c'est le TTL Redis qui
   *    s'en charge. Un compteur à 0 mais présent (clé non expirée)
   *    renvoie `failures=0` et n'empêche rien — comportement correct.
   *
   * @param userId UUID de l'utilisateur à vérifier.
   * @throws ForbiddenException (403) `auth.user_locked` si le compteur
   *         est ≥ MAX_USER_FAILURES.
   */
  async checkUserLockout(userId: string): Promise<UserLockoutResult> {
    const key = `${USER_KEY_PREFIX}${userId}`;
    const raw = await this.redis.get(key);
    const failures = raw ? Number.parseInt(raw, 10) : 0;

    if (failures >= MAX_USER_FAILURES) {
      this.logger.warn(
        `MFA user lockout (user=${userId}, failures=${failures}/${MAX_USER_FAILURES})`,
      );
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/auth-user-locked',
        title: 'Compte verrouillé',
        status: 403,
        detail:
          'Trop de tentatives MFA. Réessayez dans 15 minutes ou ' +
          'contactez le support.',
        code: 'auth.user_locked',
      });
    }

    return {
      locked: false,
      failuresLeft: MAX_USER_FAILURES - failures,
    };
  }

  /**
   * Incrémente le compteur d'échecs MFA pour un utilisateur.
   *
   * ⚠️ **Atomique** — `INCR` + `EXPIRE` sur la 1ʳᵉ incrémentation.
   *    Le TTL est `USER_FAILURE_WINDOW_SECONDS` (15 min). Si
   *    l'utilisateur réussit un MFA avant la fin,
   *    `clearUserFailures()` supprime le compteur immédiatement.
   *
   * ⚠️ **Ne throw PAS** — c'est au caller de décider si le lockout
   *    doit être appliqué au prochain check. (On ne veut pas lockout
   *    l'utilisateur sur CE call — le prochain check le fera.)
   *
   * @param userId UUID de l'utilisateur.
   * @returns Nombre d'échecs courant après incrémentation.
   */
  async recordUserFailure(userId: string): Promise<number> {
    const key = `${USER_KEY_PREFIX}${userId}`;
    const count = await this.redis.incr(key);

    if (count === 1) {
      await this.redis.expire(key, USER_FAILURE_WINDOW_SECONDS);
    }

    if (count >= MAX_USER_FAILURES) {
      this.logger.warn(
        `MFA user lockout atteint (user=${userId}, failures=${count}/${MAX_USER_FAILURES})`,
      );
    }

    return count;
  }

  /**
   * Supprime le compteur d'échecs MFA d'un utilisateur (appelé sur
   * succès — l'utilisateur a prouvé qu'il possède le TOTP).
   *
   * ⚠️ **Idempotent** — supprimer une clé inexistante est un no-op
   *    (`DEL` retourne 0, pas d'erreur).
   *
   * @param userId UUID de l'utilisateur.
   */
  async clearUserFailures(userId: string): Promise<void> {
    const key = `${USER_KEY_PREFIX}${userId}`;
    await this.redis.del(key);
  }

  /**
   * Supprime le compteur d'essais d'un challenge token (appelé sur
   * succès — plus besoin de tracker les tentatives).
   *
   * ⚠️ **Idempotent** — supprimer une clé inexistante est un no-op.
   *
   * @param tokenHash SHA-256 hex du challenge token.
   */
  async clearTokenAttempts(tokenHash: string): Promise<void> {
    const key = `${TOKEN_KEY_PREFIX}${tokenHash}`;
    await this.redis.del(key);
  }
}
