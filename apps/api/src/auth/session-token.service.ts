/**
 * Rôle : Génération, hachage et vérification de format des jetons de
 * session opaques (`user_sessions.token_hash`).
 *
 * Modèle : **jeton opaque signé HMAC-SHA256**. Ce n'est PAS un JWT —
 * aucun payload, aucun claim. Le jeton transporte un secret aléatoire
 * + une signature HMAC du secret. Le hash du jeton entier est stocké en
 * base pour permettre la révocation (logout, admin, expiry).
 *
 * Structure du jeton :
 *
 *   `guc_<random32-base64url>_<hmac16-base64url>`
 *     └─ 4        └─ 43            └─ 22
 *
 *   - `random32`  : 32 octets aléatoires (256 bits) — secret principal
 *   - `hmac16`    : HMAC-SHA256(secret, random32) tronqué à 16 octets
 *   - `secret`    : dérivé de `SESSION_SECRET` (≥ 32 caractères)
 *
 * Longueur totale : 4 + 43 + 1 + 22 = 70 caractères.
 *
 * Dépend de :
 *   - `@nestjs/config` (ConfigService)
 *   - `node:crypto` (randomBytes, createHmac, createHash, timingSafeEqual)
 *
 * Ressources DB touchées : AUCUNE (le hash est calculé ici, l'INSERT
 * dans `user_sessions` est fait par `SessionsRepository`).
 *
 * À implémenter :
 *   - `generate(): { token, tokenHash }`
 *   - `hash(token: string): string`
 *   - `verifyFormat(token: string): boolean`
 *
 * À respecter :
 *   - `generate()` retourne les deux artefacts : le `token` envoyé au
 *     client dans le cookie httpOnly, le `tokenHash` stocké en base.
 *     **Le token ne doit JAMAIS être loggé ni retourné dans une réponse
 *     JSON** (seul le use-case le place dans `Set-Cookie`).
 *   - `verifyFormat()` est une **défense en profondeur rapide** (pas de
 *     DB) : rejette en O(1) tout cookie manifestement altéré. La
 *     vérification d'existence/révocation/expiration reste la
 *     responsabilité de `SessionGuard` (lookup par `tokenHash`).
 *   - `verifyFormat()` ne lève jamais — retourne `false` sur tout input
 *     non conforme (mauvais préfixe, base64url invalide, longueur
 *     incorrecte, HMAC qui ne correspond pas).
 *   - Comparaison HMAC via `timingSafeEqual` (constante en temps).
 *   - `SESSION_SECRET` doit être ≥ 32 caractères (validé par Zod dans
 *     `env.ts`) ; on refuse de démarrer si plus court (fail-fast).
 *
 * Migrations d'origine : 0002_identity
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

import type { AppConfiguration } from '../config/configuration';

/**
 * Préfixe public du jeton. Sert d'identification visuelle côté support
 * (« votre jeton commence par guc_ ») et de garde-fou anti-collision.
 */
const TOKEN_PREFIX = 'guc_';

/** Taille du secret aléatoire — 32 octets = 256 bits d'entropie. */
const RANDOM_BYTES = 32;

/**
 * Taille de la signature HMAC conservée — 16 octets = 128 bits.
 * 128 bits est suffisant pour un rejet rapide : un adversaire doit
 * produire 2^128 HMAC valides pour tomber sur le bon, ce qui n'arrivera
 * jamais avant l'expiration du jeton.
 */
const HMAC_BYTES = 16;

/**
 * Séparateur interne entre le secret et la signature. Les champs ont des
 * longueurs encodées fixes : le parseur repère le séparateur par position,
 * car `_` appartient également à l'alphabet Base64URL.
 */
const SEPARATOR = '_';
const RANDOM_PART_LENGTH = Math.ceil((RANDOM_BYTES * 8) / 6);
const HMAC_PART_LENGTH = Math.ceil((HMAC_BYTES * 8) / 6);
const TOKEN_LENGTH =
  TOKEN_PREFIX.length + RANDOM_PART_LENGTH + 1 + HMAC_PART_LENGTH;

/**
 * Résultat de `generate()` : le jeton à mettre en cookie et son hash à
 * stocker en base.
 */
export interface GeneratedToken {
  /** Jeton complet `guc_<random>_<hmac>` — va dans `Set-Cookie`. */
  readonly token: string;
  /** Hash SHA-256 hex du jeton complet — va dans `user_sessions.token_hash`. */
  readonly tokenHash: string;
}

@Injectable()
export class SessionTokenService {
  private readonly logger = new Logger(SessionTokenService.name);
  private readonly secret: Buffer;

  /**
   * @param config `ConfigService` typé — `session.secret` est requis et
   *               déjà validé par Zod (≥ 32 caractères) dans `env.ts`.
   * @throws Error au démarrage si le secret est absent ou trop court —
   *         fail-fast, aucune session ne peut être signée sans secret.
   */
  constructor(config: ConfigService<AppConfiguration, true>) {
    const raw = config.get('session.secret', { infer: true });
    if (typeof raw !== 'string' || raw.length < 32) {
      throw new Error(
        '[auth/session-token] SESSION_SECRET absent ou < 32 caractères. ' +
          'Générer un secret avec `openssl rand -base64 48` et le placer dans apps/api/.env.',
      );
    }
    this.secret = Buffer.from(raw, 'utf-8');
    this.logger.log(
      `SessionTokenService initialisé (HMAC-SHA256, random=${RANDOM_BYTES * 8}b, hmac=${HMAC_BYTES * 8}b)`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // API PUBLIQUE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Génère un nouveau jeton de session.
   *
   * Le jeton est composé de :
   *   1. `randomBytes(32)` → encodé base64url (43 caractères)
   *   2. HMAC-SHA256(secret, random) tronqué à 16 octets → base64url (22 caractères)
   *   3. préfixe `guc_` + séparateur `_`
   *
   * Le `tokenHash` est `SHA-256(token complet)` en hex. Il est stocké
   * dans `user_sessions.token_hash` (contrainte UNIQUE) et sert à toute
   * lookup ultérieure (SessionGuard, révocation).
   *
   * @returns `{ token, tokenHash }` — `token` à mettre en cookie,
   *          `tokenHash` à stocker en base
   *
   * @example
   * ```ts
   * const { token, tokenHash } = this.sessionToken.generate();
   * // token     = "guc_AbCd…_XyZ…"
   * // tokenHash = "3a7f…" (64 chars hex)
   * await this.userSessions.create(ctx, { userId, tokenHash, … });
   * res.cookie(cookieName, token, { httpOnly: true, secure: true, sameSite: 'lax' });
   * ```
   */
  generate(): GeneratedToken {
    const random = randomBytes(RANDOM_BYTES);
    const hmac = createHmac('sha256', this.secret)
      .update(random)
      .digest()
      .subarray(0, HMAC_BYTES);

    const token =
      `${TOKEN_PREFIX}` +
      `${random.toString('base64url')}${SEPARATOR}` +
      `${hmac.toString('base64url')}`;

    return { token, tokenHash: this.hash(token) };
  }

  /**
   * Calcule le hash SHA-256 hex d'un jeton.
   *
   * Utilisé à deux endroits :
   *   - à la création (`generate()` déjà appelé en interne)
   *   - au lookup (`SessionGuard`) — on hash le cookie reçu, puis on
   *     cherche ce hash dans `user_sessions.token_hash`.
   *
   * @param token Jeton complet (`guc_…`)
   * @returns Hash SHA-256 hexadécimal (64 caractères)
   */
  hash(token: string): string {
    return createHash('sha256').update(token, 'utf-8').digest('hex');
  }

  /**
   * Vérifie la **structure** d'un jeton et la signature HMAC.
   *
   * Ne fait **aucun** accès DB. Utilisé par `SessionGuard` comme
   * fast-reject avant la lookup :
   *   1. `verifyFormat(cookie)` → `false` ⇒ 401 immédiat (pas de DB)
   *   2. `hash(cookie)` → lookup `user_sessions.token_hash` ⇒ check
   *      `revoked_at`, `expires_at` (fait par le guard)
   *
   * Ne lève jamais : retourne `false` pour tout input non conforme
   * (type non-string, mauvais préfixe, base64url invalide, longueurs
   * incorrectes, signature HMAC invalide).
   *
   * @param token Cookie brut lu par `SessionGuard`
   * @returns `true` si la structure et la signature sont valides
   */
  verifyFormat(token: string): boolean {
    if (
      typeof token !== 'string' ||
      token.length !== TOKEN_LENGTH ||
      !token.startsWith(TOKEN_PREFIX)
    ) {
      return false;
    }

    const separatorIndex = TOKEN_PREFIX.length + RANDOM_PART_LENGTH;
    if (token[separatorIndex] !== SEPARATOR) return false;

    const randomPart = token.slice(TOKEN_PREFIX.length, separatorIndex);
    const hmacPart = token.slice(separatorIndex + 1);

    let random: Buffer;
    let providedHmac: Buffer;
    try {
      random = Buffer.from(randomPart, 'base64url');
      providedHmac = Buffer.from(hmacPart, 'base64url');
    } catch {
      return false;
    }

    if (random.length !== RANDOM_BYTES) return false;
    if (providedHmac.length !== HMAC_BYTES) return false;

    const expectedHmac = createHmac('sha256', this.secret)
      .update(random)
      .digest()
      .subarray(0, HMAC_BYTES);

    return timingSafeEqual(providedHmac, expectedHmac);
  }
}
