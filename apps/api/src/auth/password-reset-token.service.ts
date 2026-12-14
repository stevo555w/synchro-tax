/**
 * Rôle : Émission et vérification des **reset tokens** HMAC-SHA256
 * signés, utilisés pour lier l'étape 2 (`verify-code`) et l'étape 3
 * (`confirm`) du flow password-reset.
 *
 * **Payload du token** (base64url-encodé) :
 *   ```json
 *   {
 *     "purpose": "password_reset",
 *     "sub": "<userId>",
 *     "cid": "<challengeId>",
 *     "iat": 1700000000,
 *     "exp": 1700000600
 *   }
 *   ```
 *
 * Signature : `<base64url(payload)>.<base64url(hmacSha256(payload))>`.
 *
 * ⚠️ **Pourquoi un token séparé du challenge** — le challenge
 *    `verification_challenges` est CONSOMMÉ à l'étape 2 (marqué
 *    `consumed_at`). Le `resetToken` prouve que l'étape 2 a réussi
 *    **sans re-vérifier le code** à l'étape 3. Sans token, l'étape 3
 *    devrait re-demander le code (UX pourrie) ou re-vérifier le
 *    challenge (idempotence cassée).
 *
 * ⚠️ **Domaine séparé par `purpose`** — même secret HMAC que
 *    `session.secret` (via `MfaChallengeTokenService`), mais
 *    `purpose: 'password_reset'` empêche l'utilisation croisée
 *    (un MFA challenge token ne peut pas être rejoué à l'étape 3,
 *    et vice-versa).
 *
 * ⚠️ **TTL court** — `AUTH_PASSWORD_RESET_TOKEN_TTL_SECONDS` (600 s
 *    = 10 min). Fenêtre entre la validation du code et l'application
 *    du nouveau mot de passe. Au-delà, le client doit refaire
 *    l'étape 1 (nouvelle demande de code).
 *
 * ⚠️ **Pas de stockage en DB** — le token est purement
 *    cryptographique. L'invalidation de l'étape 3 est garantie par
 *    la consommation du challenge en étape 2 (le token est valide
 *    tant qu'il n'a pas expiré ; en pratique, la modification du
 *    mot de passe révoque toutes les sessions, le second `confirm`
 *    avec le même token échouerait côté policy — voir note JSDoc
 *    de `executeConfirm`).
 *
 * Dépend de :
 *   - `crypto` (`createHmac`, `timingSafeEqual`)
 *   - `@nestjs/common` (`Injectable`)
 *   - `@nestjs/config` (`ConfigService`)
 *   - `apps/api/src/config/configuration.ts` (`session.secret`)
 *
 * Utilisé par :
 *   - `password-reset.use-case.ts` (`generate` en étape 2,
 *     `verify` en étape 3)
 *
 * Migrations d'origine : `0002_identity` (verification_challenges).
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';

import type { AppConfiguration } from '../config/configuration';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * TTL du reset token en secondes (10 min). Aligné sur la constante
 * exportée par `auth.dto.ts` (`AUTH_PASSWORD_RESET_TOKEN_TTL_SECONDS`).
 *
 * ⚠️ **Ne PAS diverger** — dupliqué ici pour éviter une dépendance
 *    `auth → auth.dto` (le service est dans `auth/`, le DTO dans
 *    `features/auth/`). Un changement doit être propagé aux 2 endroits.
 */
const RESET_TOKEN_TTL_SECONDS = 600;

/**
 * Valeur de `purpose` embarquée dans le payload — sert à rejeter un
 * token d'un autre flow (MFA, etc.) par simple comparaison.
 */
const RESET_TOKEN_PURPOSE = 'password_reset';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Payload décodé du token — structure interne (jamais exposée au client).
 */
interface ResetTokenPayload {
  /** Domaine du token (toujours `'password_reset'`). */
  purpose: typeof RESET_TOKEN_PURPOSE;
  /** UUID de l'utilisateur cible. */
  sub: string;
  /** UUID du challenge consommé à l'étape 2 (traçabilité). */
  cid: string;
  /** Issued-at (unix seconds). */
  iat: number;
  /** Expiration (unix seconds). */
  exp: number;
}

/**
 * Résultat de `verify()` en cas de succès.
 */
export interface VerifiedResetToken {
  /** UUID de l'utilisateur cible. */
  userId: string;
  /** UUID du challenge consommé (traçabilité / audit). */
  challengeId: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Service d'émission et vérification des reset tokens.
 */
@Injectable()
export class PasswordResetTokenService {
  private readonly logger = new Logger(PasswordResetTokenService.name);
  private readonly secret: Buffer;

  constructor(config: ConfigService<AppConfiguration, true>) {
    // ⚠️ **Même secret HMAC que `session.secret`** — pas un secret
    //    dédié (réutilisation sûre car `purpose` sépare les domaines).
    //    Si tu préfères un secret séparé, ajoute
    //    `passwordResetToken.secret` à la config et remplace ici.
    const rawSecret = config.get('session.secret', { infer: true });
    if (!rawSecret || rawSecret.length < 32) {
      throw new Error(
        'PasswordResetTokenService : session.secret manquant ou trop court (min 32 chars)',
      );
    }
    this.secret = Buffer.from(rawSecret, 'utf8');
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉMISSION (étape 2 → étape 3)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Émet un reset token signé HMAC-SHA256 pour un challenge consommé.
   *
   * @param userId      UUID de l'utilisateur cible.
   * @param challengeId UUID du challenge consommé à l'étape 2.
   * @returns `{ token, expiresAt }` — `expiresAt` en ISO 8601 pour
   *          l'affichage côté client (countdown).
   *
   * @example
   *   ```ts
   *   const { token, expiresAt } = this.resetToken.generate(user.id, challenge.id);
   *   return { ok: true, resetToken: token, expiresAt };
   *   ```
   */
  generate(
    userId: string,
    challengeId: string,
  ): { token: string; expiresAt: string } {
    const now = Math.floor(Date.now() / 1000);
    const exp = now + RESET_TOKEN_TTL_SECONDS;

    const payload: ResetTokenPayload = {
      purpose: RESET_TOKEN_PURPOSE,
      sub: userId,
      cid: challengeId,
      iat: now,
      exp,
    };

    const payloadJson = JSON.stringify(payload);
    const payloadB64 = Buffer.from(payloadJson, 'utf8').toString('base64url');

    const hmac = createHmac('sha256', this.secret)
      .update(payloadB64, 'utf8')
      .digest('base64url');

    const token = `${payloadB64}.${hmac}`;
    const expiresAt = new Date(exp * 1000).toISOString();

    this.logger.debug(
      `Reset token émis (user=${userId}, challenge=${challengeId}, exp=${expiresAt})`,
    );

    return { token, expiresAt };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // VÉRIFICATION (étape 3)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie un reset token et retourne son payload décodé.
   *
   * Retourne `null` si :
   *   - le format est invalide (`<payload>.<hmac>` attendu) ;
   *   - la signature HMAC ne match pas (constante-time) ;
   *   - le payload JSON est malformé ;
   *   - `purpose` ≠ `'password_reset'` ;
   *   - `sub` ou `cid` manquants ;
   *   - `exp` dépassé.
   *
   * ⚠️ **Toutes les erreurs se ressemblent** — le caller doit
   *    lever la même `BadRequestException` (anti-enum, anti-timing).
   *    Ne PAS exposer « token expiré » vs « token invalide ».
   *
   * @param token - Token brut (`<payload>.<hmac>`).
   * @returns `{ userId, challengeId }` si valide, `null` sinon.
   *
   * @example
   *   ```ts
   *   const payload = this.resetToken.verify(body.resetToken);
   *   if (!payload) throw new BadRequestException({ code: 'auth.reset_token_invalid' });
   *   ```
   */
  verify(token: string): VerifiedResetToken | null {
    // ── 1. Format ──────────────────────────────────────────────────────
    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [payloadB64, providedHmac] = parts;
    if (!payloadB64 || !providedHmac) return null;

    // ── 2. Signature (constant-time) ───────────────────────────────────
    const expectedHmac = createHmac('sha256', this.secret)
      .update(payloadB64, 'utf8')
      .digest('base64url');

    // Longueurs différentes → impossible sans fuite de timing significative
    if (providedHmac.length !== expectedHmac.length) return null;

    const a = Buffer.from(providedHmac, 'utf8');
    const b = Buffer.from(expectedHmac, 'utf8');
    if (!timingSafeEqual(a, b)) return null;

    // ── 3. Décodage du payload ─────────────────────────────────────────
    let payload: ResetTokenPayload;
    try {
      const decoded = Buffer.from(payloadB64, 'base64url').toString('utf8');
      payload = JSON.parse(decoded);
    } catch {
      return null;
    }

    // ── 4. Validation des champs ───────────────────────────────────────
    if (payload.purpose !== RESET_TOKEN_PURPOSE) return null;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0)
      return null;
    if (typeof payload.cid !== 'string' || payload.cid.length === 0)
      return null;
    if (typeof payload.exp !== 'number') return null;

    // ── 5. Expiration ──────────────────────────────────────────────────
    const now = Math.floor(Date.now() / 1000);
    if (now > payload.exp) return null;

    return { userId: payload.sub, challengeId: payload.cid };
  }
}
