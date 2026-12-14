/**
 * Rôle : Émission et vérification des **tokens HMAC-SHA256** utilisés
 * dans le flow "changement de contact sécurisé" (email OU phone). Deux
 * tokens distincts, indépendants, pour 2 phases différentes :
 *
 *   1. **`changeToken`** — émis à l'étape 1 (`request`), inclus dans
 *      l'email envoyé au NOUVEAU contact (ou en clair pour un clic
 *      depuis le mail). TTL 15 min. Payload :
 *      ```json
 *      {
 *        "purpose": "contact_change_verify",
 *        "sub": "<userId>",
 *        "cid": "<challengeId>",
 *        "ch": "email" | "phone",
 *        "iat": 1700000000,
 *        "exp": 1700000900
 *      }
 *      ```
 *      Utilisé par `POST /v1/auth/contact-change/verify` (mode B —
 *      `@Public`, token cliqué depuis le mail).
 *
 *   2. **`cancelToken`** — émis à l'étape 1 (`request`), inclus dans
 *      l'email de NOTIFICATION envoyé à l'ANCIEN contact (avec lien
 *      « annuler »). TTL **24 h** (bien plus long — l'utilisateur
 *      légitime peut ouvrir le mail d'annulation tard). Payload :
 *      ```json
 *      {
 *        "purpose": "contact_change_cancel",
 *        "sub": "<userId>",
 *        "cid": "<challengeId>",
 *        "iat": 1700000000,
 *        "exp": 1700086400
 *      }
 *      ```
 *      Utilisé par `POST /v1/auth/contact-change/cancel` (mode
 *      `@Public` — annulation possible depuis n'importe quel device).
 *
 * ⚠️ **Domaines séparés par `purpose`** — même secret HMAC que
 *    `session.secret` (via `PasswordResetTokenService` /
 *    `MfaChallengeTokenService`), mais `purpose` empêche
 *    l'utilisation croisée :
 *      - un `changeToken` ne peut PAS être rejoué sur
 *        `/password-reset/confirm` ;
 *      - un `cancelToken` ne peut PAS être utilisé pour VÉRIFIER
 *        (annuler ≠ confirmer — l'utilisateur ne doit pas pouvoir
 *        "annuler" en cliquant verify, et inversement) ;
 *      - un token MFA ne peut PAS être rejoué ici.
 *
 * ⚠️ **Signature `<base64url(payload)>.<base64url(hmacSha256(payload))>`**
 *    — même structure que les 2 autres token services (cohérence
 *    cryptographique et facilité de debug).
 *
 * ⚠️ **Pas de stockage en DB** — tokens purement cryptographiques,
 *    `challengeId` sert de pointeur vers la source de vérité
 *    (`verification_challenges`). Si le challenge est expiré ou
 *    consommé, le token devient inutile même s'il n'a pas expiré
 *    (le use-case vérifie `consumed_at IS NULL AND expires_at > now()`
 *    côté DB).
 *
 * ⚠️ **Secret partagé avec `session.secret`** — pas de secret dédié
 *    (cohérent avec `PasswordResetTokenService`). Le `purpose`
 *    sépare les domaines. Si un jour on veut des secrets
 *    indépendants (rotation par domaine), ajouter
 *    `contactChangeToken.secret` à la config et remplacer ici.
 *
 * ⚠️ **`timingSafeEqual`** — la comparaison HMAC utilise
 *    `crypto.timingSafeEqual` pour éviter les attaques timing
 *    (même pattern que `SessionTokenService`).
 *
 * Dépend de :
 *   - `crypto` (`createHmac`, `timingSafeEqual`)
 *   - `@nestjs/common` (`Injectable`, `Logger`)
 *   - `@nestjs/config` (`ConfigService`)
 *   - `apps/api/src/config/configuration.ts` (`session.secret`)
 *   - `apps/api/src/features/auth/auth.dto.ts`
 *     (`AUTH_CONTACT_CHANGE_TTL_SECONDS`,
 *     `AUTH_CONTACT_CHANGE_CANCEL_TOKEN_TTL_SECONDS`,
 *     `ContactChangeChannel`)
 *
 * Utilisé par :
 *   - `request-contact-change.use-case.ts` (`generateChangeToken` +
 *     `generateCancelToken` à l'étape 1)
 *   - `verify-contact-change.use-case.ts` mode B (`verifyChangeToken`)
 *   - `cancel-contact-change.use-case.ts` (`verifyCancelToken`)
 *
 * Migrations d'origine : `0002_identity` (verification_challenges).
 *
 * @example Émission à l'étape 1
 *   ```ts
 *   const { token: changeToken, expiresAt } =
 *     this.contactChangeToken.generateChangeToken(user.id, challengeId, 'email');
 *   const { token: cancelToken } =
 *     this.contactChangeToken.generateCancelToken(user.id, challengeId);
 *   // → changeToken injecté dans verifyUrl du mail NEW contact
 *   // → cancelToken injecté dans cancelUrl du mail OLD contact
 *   ```
 *
 * @example Vérification à l'étape 2 (mode B)
 *   ```ts
 *   const payload = this.contactChangeToken.verifyChangeToken(body.changeToken);
 *   if (!payload) throw new BadRequestException({ code: 'auth.change_token_invalid' });
 *   // payload = { userId, challengeId, channel }
 *   ```
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';

import type { AppConfiguration } from '../config/configuration';
import {
  AUTH_CONTACT_CHANGE_CANCEL_TOKEN_TTL_SECONDS,
  AUTH_CONTACT_CHANGE_TTL_SECONDS,
  type ContactChangeChannel,
} from '../features/auth/auth.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Valeur de `purpose` pour les change tokens. Sert à rejeter un token
 * d'un autre flow par simple comparaison.
 */
const CHANGE_TOKEN_PURPOSE = 'contact_change_verify' as const;

/**
 * Valeur de `purpose` pour les cancel tokens.
 */
const CANCEL_TOKEN_PURPOSE = 'contact_change_cancel' as const;

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Payload décodé du `changeToken` — structure interne (jamais exposée
 * au client).
 */
interface ChangeTokenPayload {
  /** Domaine du token (toujours `'contact_change_verify'`). */
  purpose: typeof CHANGE_TOKEN_PURPOSE;
  /** UUID de l'utilisateur cible. */
  sub: string;
  /** UUID du challenge `contact_change` actif. */
  cid: string;
  /** Canal ciblé (email ou phone). */
  ch: ContactChangeChannel;
  /** Issued-at (unix seconds). */
  iat: number;
  /** Expiration (unix seconds). */
  exp: number;
}

/**
 * Payload décodé du `cancelToken` — structure interne.
 */
interface CancelTokenPayload {
  /** Domaine du token (toujours `'contact_change_cancel'`). */
  purpose: typeof CANCEL_TOKEN_PURPOSE;
  /** UUID de l'utilisateur cible. */
  sub: string;
  /** UUID du challenge à annuler. */
  cid: string;
  /** Issued-at (unix seconds). */
  iat: number;
  /** Expiration (unix seconds). */
  exp: number;
}

/**
 * Résultat de `verifyChangeToken()` en cas de succès.
 */
export interface VerifiedChangeToken {
  /** UUID de l'utilisateur cible. */
  userId: string;
  /** UUID du challenge `contact_change` sous-jacent. */
  challengeId: string;
  /** Canal ciblé (email ou phone). */
  channel: ContactChangeChannel;
}

/**
 * Résultat de `verifyCancelToken()` en cas de succès.
 */
export interface VerifiedCancelToken {
  /** UUID de l'utilisateur cible. */
  userId: string;
  /** UUID du challenge à annuler. */
  challengeId: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Service d'émission et vérification des contact-change tokens.
 */
@Injectable()
export class ContactChangeTokenService {
  private readonly logger = new Logger(ContactChangeTokenService.name);
  private readonly secret: Buffer;

  constructor(config: ConfigService<AppConfiguration, true>) {
    // ⚠️ Même secret que `session.secret` — voir JSDoc d'en-tête.
    const rawSecret = config.get('session.secret', { infer: true });
    if (!rawSecret || rawSecret.length < 32) {
      throw new Error(
        'ContactChangeTokenService : session.secret manquant ou trop court (min 32 chars)',
      );
    }
    this.secret = Buffer.from(rawSecret, 'utf8');
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CHANGE TOKEN — émission / vérification
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Émet un `changeToken` HMAC-SHA256 pour un challenge `contact_change`
   * actif.
   *
   * ⚠️ **TTL 15 min** — `AUTH_CONTACT_CHANGE_TTL_SECONDS` (900 s).
   *    Aligné sur le TTL du challenge sous-jacent : les deux expirent
   *    en même temps, pas de fenêtre où le token est valide mais le
   *    challenge expiré (l'inverse est OK — token expiré = code
   *    inutile, on refait une demande).
   *
   * ⚠️ **`channel` embarqué dans le payload** — permet à
   *    `verifyChangeToken()` de retourner le canal sans requérir de
   *    DB lookup (le use-case fait quand même le lookup pour valider
   *    que le challenge est actif, mais le token est auto-suffisant
   *    pour distinguer email/phone).
   *
   * @param userId      UUID de l'utilisateur cible.
   * @param challengeId UUID du challenge `contact_change` actif.
   * @param channel     Canal ciblé (email ou phone).
   * @returns `{ token, expiresAt }` — `expiresAt` en ISO 8601.
   */
  generateChangeToken(
    userId: string,
    challengeId: string,
    channel: ContactChangeChannel,
  ): { token: string; expiresAt: string } {
    const now = Math.floor(Date.now() / 1000);
    const exp = now + AUTH_CONTACT_CHANGE_TTL_SECONDS;

    const payload: ChangeTokenPayload = {
      purpose: CHANGE_TOKEN_PURPOSE,
      sub: userId,
      cid: challengeId,
      ch: channel,
      iat: now,
      exp,
    };

    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const hmac = createHmac('sha256', this.secret)
      .update(payloadB64, 'utf8')
      .digest('base64url');

    const token = `${payloadB64}.${hmac}`;
    const expiresAt = new Date(exp * 1000).toISOString();

    this.logger.debug(
      `Change token émis (user=${userId}, challenge=${challengeId}, ` +
        `channel=${channel}, exp=${expiresAt})`,
    );

    return { token, expiresAt };
  }

  /**
   * Vérifie un `changeToken` et retourne son payload décodé.
   *
   * Retourne `null` si :
   *   - format invalide (`<payload>.<hmac>` attendu) ;
   *   - signature HMAC invalide (constant-time) ;
   *   - payload JSON malformé ;
   *   - `purpose` ≠ `'contact_change_verify'` ;
   *   - `sub`, `cid` ou `ch` manquants ;
   *   - `ch` ∉ `{'email', 'phone'}` ;
   *   - `exp` dépassé.
   *
   * ⚠️ **Toutes les erreurs se ressemblent** — le caller doit lever
   *    la même `BadRequestException` (anti-timing).
   *
   * @param token - Token brut (`<payload>.<hmac>`).
   * @returns `{ userId, challengeId, channel }` si valide, `null` sinon.
   */
  verifyChangeToken(token: string): VerifiedChangeToken | null {
    const decoded = this.verifyAndDecode<ChangeTokenPayload>(
      token,
      CHANGE_TOKEN_PURPOSE,
    );
    if (!decoded) return null;

    if (typeof decoded.sub !== 'string' || decoded.sub.length === 0) {
      return null;
    }
    if (typeof decoded.cid !== 'string' || decoded.cid.length === 0) {
      return null;
    }
    if (decoded.ch !== 'email' && decoded.ch !== 'phone') {
      return null;
    }

    return {
      userId: decoded.sub,
      challengeId: decoded.cid,
      channel: decoded.ch,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CANCEL TOKEN — émission / vérification
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Émet un `cancelToken` HMAC-SHA256 pour annuler un changement en
   * attente.
   *
   * ⚠️ **TTL 24 h** — `AUTH_CONTACT_CHANGE_CANCEL_TOKEN_TTL_SECONDS`
   *    (86 400 s). Beaucoup plus long que le change token (15 min)
   *    car l'utilisateur légitime peut ouvrir le mail de notification
   *    tard (lendemain matin, weekend, etc.). Si le challenge est
   *    déjà expiré au moment du clic, `cancelled: false` (idempotent,
   *    pas d'erreur).
   *
   * ⚠️ **`channel` PAS embarqué** — le cancel ne fait que invalider
   *    le challenge ; il n'a pas besoin de savoir si c'était email
   *    ou phone. Le `challengeId` suffit (le challenge stocke déjà
   *    le canal).
   *
   * @param userId      UUID de l'utilisateur cible.
   * @param challengeId UUID du challenge à annuler.
   * @returns `{ token, expiresAt }` — `expiresAt` en ISO 8601.
   */
  generateCancelToken(
    userId: string,
    challengeId: string,
  ): { token: string; expiresAt: string } {
    const now = Math.floor(Date.now() / 1000);
    const exp = now + AUTH_CONTACT_CHANGE_CANCEL_TOKEN_TTL_SECONDS;

    const payload: CancelTokenPayload = {
      purpose: CANCEL_TOKEN_PURPOSE,
      sub: userId,
      cid: challengeId,
      iat: now,
      exp,
    };

    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const hmac = createHmac('sha256', this.secret)
      .update(payloadB64, 'utf8')
      .digest('base64url');

    const token = `${payloadB64}.${hmac}`;
    const expiresAt = new Date(exp * 1000).toISOString();

    this.logger.debug(
      `Cancel token émis (user=${userId}, challenge=${challengeId}, ` +
        `exp=${expiresAt})`,
    );

    return { token, expiresAt };
  }

  /**
   * Vérifie un `cancelToken` et retourne son payload décodé.
   *
   * @param token - Token brut (`<payload>.<hmac>`).
   * @returns `{ userId, challengeId }` si valide, `null` sinon.
   */
  verifyCancelToken(token: string): VerifiedCancelToken | null {
    const decoded = this.verifyAndDecode<CancelTokenPayload>(
      token,
      CANCEL_TOKEN_PURPOSE,
    );
    if (!decoded) return null;

    if (typeof decoded.sub !== 'string' || decoded.sub.length === 0) {
      return null;
    }
    if (typeof decoded.cid !== 'string' || decoded.cid.length === 0) {
      return null;
    }

    return {
      userId: decoded.sub,
      challengeId: decoded.cid,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérifie signature + format + expiration, retourne le payload typé
   * si valide, `null` sinon.
   *
   * ⚠️ **Factorisation pour les 2 types de tokens** — évite la
   *    duplication de la logique cryptographique (HMAC, timing-safe,
   *    expiration). Les vérifications spécifiques (sub, cid, ch)
   *    restent dans les méthodes appelantes.
   *
   * @internal
   */
  private verifyAndDecode<TPayload extends { purpose: string; exp: number }>(
    token: string,
    expectedPurpose: TPayload['purpose'],
  ): TPayload | null {
    if (typeof token !== 'string') return null;

    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [payloadB64, providedHmac] = parts;
    if (!payloadB64 || !providedHmac) return null;

    // Signature (constant-time)
    const expectedHmac = createHmac('sha256', this.secret)
      .update(payloadB64, 'utf8')
      .digest('base64url');

    if (providedHmac.length !== expectedHmac.length) return null;

    const a = Buffer.from(providedHmac, 'utf8');
    const b = Buffer.from(expectedHmac, 'utf8');
    if (!timingSafeEqual(a, b)) return null;

    // Décodage payload
    let decoded: TPayload;
    try {
      decoded = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8'),
      ) as TPayload;
    } catch {
      return null;
    }

    // Validation purpose + expiration
    if (decoded.purpose !== expectedPurpose) return null;
    if (typeof decoded.exp !== 'number') return null;
    if (Math.floor(Date.now() / 1000) > decoded.exp) return null;

    return decoded;
  }
}
