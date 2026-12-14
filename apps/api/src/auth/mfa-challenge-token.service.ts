/**
 * Rôle : Génération / vérification du **challenge token MFA** — jeton
 * HMAC-signé, courte durée de vie (5 min), à usage unique logique.
 * Transfère l'identité de l'utilisateur (userId + organizationId +
 * fingerprint IP/UserAgent) entre les 2 étapes du flow MFA :
 *   1. `POST /v1/auth/login` (email + password) → aucune session ;
 *   2. `POST /v1/auth/mfa/challenge` (challengeToken + code) → session.
 *
 * ⚠️ **Pas de re-validation du mot de passe** — le challenge token
 *    prouve que l'étape 1 a réussi. Le mot de passe n'est plus
 *    nécessaire à l'étape 2.
 *
 * ⚠️ **Signature HMAC-SHA256** — payload base64url + signature
 *    base64url. Le secret est **le même que `session.secret`** (déjà
 *    validé ≥ 32 chars dans `env.ts`). Séparation de domaine assurée
 *    par :
 *      - structure totalement différente (`<payload>.<sig>` vs
 *        `guc_<random>_<hmac>` pour les sessions) ;
 *      - champ `purpose: 'mfa_challenge'` embarqué et couvert par la
 *        signature.
 *
 * ⚠️ **Payload non chiffré** — le client peut décoder le payload (il
 *    est en base64url). Il ne contient QUE des identifiants internes
 *    (UUID) — pas de PII sensible. Le `userAgent` est tronqué à 128
 *    chars pour borner la taille.
 *
 * ⚠️ **TTL 5 min** — assez pour taper 6 chiffres. Au-delà : 401
 *    `auth.mfa_challenge_expired` → relancer `POST /v1/auth/login`.
 *
 * ⚠️ **Pas de stockage serveur** — la signature HMAC est
 *    auto-portante. Pas de Redis, pas de DB pour ce service. Le
 *    **rate-limiting** des tentatives est géré par
 *    `MfaChallengeRateLimiter` (Redis, TTL courts).
 *
 * ⚠️ **Fingerprint IP + UserAgent (V1.1+)** — embarqué dans le
 *    payload pour détecter un changement d'appareil entre l'étape 1
 *    et l'étape 2. Couvert par la signature → non-forgeable côté
 *    client. **Strict mode optionnel** via `MFA_STRICT_FINGERPRINT`
 *    (voir `MfaChallengeUseCase`) — par défaut, seul un log warn est
 *    émis en cas de mismatch (mobile/VPN légitimes).
 *
 * Dépend de :
 *   - `@nestjs/config` (ConfigService)
 *   - `node:crypto` (createHmac, timingSafeEqual)
 *
 * Ressources DB touchées : AUCUNE.
 *
 * Utilisé par :
 *   - `LoginUseCase` — `generate()` sur 401 `auth.mfa_required` ;
 *   - `MfaChallengeUseCase` — `consume()` avant validation du code.
 *
 * Migration d'origine : 0002_identity
 */

import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppConfiguration } from '../config/configuration';

// ══════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════

/**
 * Durée de vie du challenge token (secondes) — 5 min. Suffisant pour
 * taper 6 chiffres depuis Google Authenticator, insuffisant pour un
 * attaquant qui aurait intercepté le token (fenêtre d'exploitation
 * minime).
 */
const CHALLENGE_TTL_SECONDS = 5 * 60;

/**
 * Purpose — discriminant embarqué dans le payload signé pour éviter
 * toute confusion avec un autre token HMAC-signé (session, OAuth state,
 * futur token de reset, etc.).
 */
const CHALLENGE_PURPOSE = 'mfa_challenge';

/**
 * Séparateur interne entre le payload et la signature. `.` est
 * base64url-safe et n'apparaît JAMAIS dans l'alphabet base64url
 * (`A-Z a-z 0-9 - _`) — donc pas d'ambiguïté au split.
 */
const SEPARATOR = '.';

/**
 * Taille maximale du `userAgent` stocké dans le payload (chars).
 * Au-delà, tronqué — un UA plus long n'apporte pas d'info utile pour
 * le fingerprint et ferait grossir inutilement le payload.
 */
const MAX_USER_AGENT_LENGTH = 128;

// ══════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════

/**
 * Payload embarqué dans le challenge token (public — décodable par le
 * client, mais non forgeable sans le secret HMAC).
 *
 * ⚠️ **Ne JAMAIS ajouter de PII sensible** (email, téléphone, nom).
 *    Les UUID seuls ne suffisent pas à un attaquant pour exploiter
 *    l'information — il faut aussi le secret HMAC pour re-signer.
 */
interface ChallengePayload {
  /** UUID de l'utilisateur validé à l'étape mot de passe. */
  userId: string;
  /**
   * UUID de l'organisation cible (login via `<slug>.guc.cm` ou
   * `?org=<slug>`), ou `null` si login générique. Restitué par
   * `consume()` pour créer la session avec le bon contexte.
   */
  organizationId: string | null;
  /** Discriminant de domaine — toujours `'mfa_challenge'`. */
  purpose: typeof CHALLENGE_PURPOSE;
  /** Timestamp d'expiration (epoch seconds). */
  exp: number;
  /**
   * IP de l'étape 1 (nullable — dépend de la config proxy).
   * Utilisée pour détecter un changement d'appareil (log warn).
   */
  ipAddress: string | null;
  /**
   * UserAgent de l'étape 1, tronqué à 128 chars (nullable).
   * Utilisé pour détecter un changement d'appareil (log warn).
   */
  userAgent: string | null;
}

/**
 * Résultat de `consume()` — toutes les informations restituées après
 * vérification HMAC + expiration.
 */
export interface ConsumedChallenge {
  /** UUID de l'utilisateur authentifié à l'étape 1. */
  readonly userId: string;
  /**
   * UUID de l'organisation cible (login org-scoped), ou `null`.
   * À passer à `SessionsService.createForUser({ organizationId })`.
   */
  readonly organizationId: string | null;
  /**
   * IP enregistrée à l'étape 1 (nullable). Comparer avec l'IP de
   * l'étape 2 pour détecter un changement d'appareil.
   */
  readonly ipAddress: string | null;
  /**
   * UserAgent enregistré à l'étape 1 (nullable, tronqué à 128).
   * Comparer avec l'UA de l'étape 2.
   */
  readonly userAgent: string | null;
  /**
   * Timestamp d'expiration (epoch seconds) — utile pour calculer le
   * TTL restant du compteur rate-limit (Redis).
   */
  readonly expiresAt: number;
}

// ══════════════════════════════════════════════════════════════════════════
// SERVICE
// ══════════════════════════════════════════════════════════════════════════

@Injectable()
export class MfaChallengeTokenService {
  private readonly logger = new Logger(MfaChallengeTokenService.name);
  private readonly hmacSecret: Buffer;

  /**
   * @param config `ConfigService` typé — `session.secret` est requis et
   *               déjà validé par Zod (≥ 32 caractères) dans `env.ts`.
   *               On réutilise le même secret que `SessionTokenService`
   *               (séparation de domaine par `purpose` + structure).
   * @throws Error au démarrage si le secret est absent ou trop court —
   *         fail-fast, aucun challenge ne peut être signé sans secret.
   */
  constructor(config: ConfigService<AppConfiguration, true>) {
    const raw = config.get('session.secret', { infer: true });
    if (typeof raw !== 'string' || raw.length < 32) {
      throw new Error(
        '[auth/mfa-challenge-token] SESSION_SECRET absent ou < 32 caractères. ' +
          'Générer un secret avec `openssl rand -base64 48` et le placer dans apps/api/.env.',
      );
    }
    this.hmacSecret = Buffer.from(raw, 'utf-8');
    this.logger.log(
      `MfaChallengeTokenService initialisé (HMAC-SHA256, TTL=${CHALLENGE_TTL_SECONDS}s, purpose=${CHALLENGE_PURPOSE})`,
    );
  }

  // ══════════════════════════════════════════════════════════════════════
  // GÉNÉRATION
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Génère un challenge token signé HMAC pour un utilisateur qui vient
   * de réussir l'étape mot de passe.
   *
   * Format : `<base64url(payload)>.<base64url(hmac)>`.
   *
   * ⚠️ **Le token ne doit JAMAIS être loggé** — il vaut un mot de passe
   *    temporaire. Le logger du use-case doit masquer le token avant
   *    tout log.
   *
   * ⚠️ **`ipAddress` et `userAgent` sont OPTIONNELS** — passés par
   *    `LoginUseCase` depuis `req.ip` et `req.headers['user-agent']`.
   *    Si absents (test unitaire, server-to-server), mis à `null` et
   *    la comparaison de fingerprint sera silencieuse à l'étape 2.
   *
   * @param userId         UUID de l'utilisateur authentifié à l'étape 1.
   * @param organizationId UUID de l'org cible, ou `null` (login générique).
   * @param ipAddress      IP de la requête à l'étape 1, ou `null`.
   * @param userAgent      UserAgent de la requête à l'étape 1, ou `null`.
   * @returns Challenge token signé.
   *
   * @example
   * ```ts
   * const challengeToken = this.challengeToken.generate(
   *   user.id,
   *   input.organizationId ?? null,
   *   input.ipAddress,
   *   input.userAgent,
   * );
   * ```
   */
  generate(
    userId: string,
    organizationId: string | null = null,
    ipAddress: string | null = null,
    userAgent: string | null = null,
  ): string {
    const now = Math.floor(Date.now() / 1000);
    const payload: ChallengePayload = {
      userId,
      organizationId,
      purpose: CHALLENGE_PURPOSE,
      exp: now + CHALLENGE_TTL_SECONDS,
      ipAddress,
      userAgent: userAgent ? userAgent.slice(0, MAX_USER_AGENT_LENGTH) : null,
    };

    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString(
      'base64url',
    );
    const sigB64 = createHmac('sha256', this.hmacSecret)
      .update(payloadB64, 'utf-8')
      .digest('base64url');

    return `${payloadB64}${SEPARATOR}${sigB64}`;
  }

  // ══════════════════════════════════════════════════════════════════════
  // CONSOMMATION
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Vérifie et consomme un challenge token.
   *
   * Vérifications dans l'ordre (fail-fast) :
   *   1. Format `<payload>.<sig>` (2 segments non vides).
   *   2. Signature HMAC (timing-safe).
   *   3. Payload JSON valide + shape correcte (userId, purpose, exp,
   *      organizationId nullable, ipAddress nullable, userAgent nullable).
   *   4. `purpose === 'mfa_challenge'`.
   *   5. `exp > now` (expiration).
   *
   * ⚠️ **Ne consomme pas réellement le token** — pas de stockage
   *    serveur. L'usage unique est garanti par :
   *      - le TTL court (5 min) ;
   *      - la consommation du TOTP (fenêtre 30 s) — le même code ne
   *        peut pas être rejoué dans la même fenêtre ;
   *      - le rate-limiting côté `MfaChallengeRateLimiter` (Redis).
   *
   * @param token Challenge token brut.
   * @returns Toutes les informations restituées après vérification.
   *
   * @throws UnauthorizedException (401) :
   *   - `auth.mfa_challenge_invalid` — format/signature/payload/purpose KO ;
   *   - `auth.mfa_challenge_expired` — `exp` dépassé (TTL 5 min).
   */
  consume(token: string): ConsumedChallenge {
    // ── 1. Format ─────────────────────────────────────────────────────
    if (typeof token !== 'string' || token.length === 0) {
      throw this.invalidToken('Token vide ou de type incorrect.');
    }
    const parts = token.split(SEPARATOR);
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw this.invalidToken('Format du challenge token invalide.');
    }

    const [payloadB64, sigB64] = parts;

    // ── 2. Vérification HMAC timing-safe ──────────────────────────────
    const expectedSig = createHmac('sha256', this.hmacSecret)
      .update(payloadB64, 'utf-8')
      .digest('base64url');
    const a = Buffer.from(expectedSig, 'utf-8');
    const b = Buffer.from(sigB64, 'utf-8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw this.invalidToken('Signature HMAC invalide.');
    }

    // ── 3. Décodage payload + shape ───────────────────────────────────
    let payload: ChallengePayload;
    try {
      const json = Buffer.from(payloadB64, 'base64url').toString('utf-8');
      const raw: unknown = JSON.parse(json);
      const r = raw as Partial<ChallengePayload> & Record<string, unknown>;
      if (
        typeof raw !== 'object' ||
        raw === null ||
        typeof r.userId !== 'string' ||
        typeof r.purpose !== 'string' ||
        typeof r.exp !== 'number' ||
        // organizationId : string OU null
        !(r.organizationId === null || typeof r.organizationId === 'string') ||
        // ipAddress : string OU null
        !(r.ipAddress === null || typeof r.ipAddress === 'string') ||
        // userAgent : string OU null
        !(r.userAgent === null || typeof r.userAgent === 'string')
      ) {
        throw new Error('shape invalide');
      }
      payload = raw as ChallengePayload;
    } catch {
      throw this.invalidToken('Payload malformé.');
    }

    // ── 4. Purpose strict ─────────────────────────────────────────────
    if (payload.purpose !== CHALLENGE_PURPOSE) {
      throw this.invalidToken('Purpose incohérent.');
    }

    // ── 5. Expiration ─────────────────────────────────────────────────
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp <= now) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-mfa-challenge-expired',
        title: 'Challenge MFA expiré',
        status: 401,
        detail:
          'Le délai pour saisir le code MFA est écoulé. Reconnectez-vous.',
        code: 'auth.mfa_challenge_expired',
      });
    }

    return {
      userId: payload.userId,
      organizationId: payload.organizationId,
      ipAddress: payload.ipAddress,
      userAgent: payload.userAgent,
      expiresAt: payload.exp,
    };
  }

  // ══════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Construit une `UnauthorizedException` uniforme pour tous les rejets
   * de challenge token (format, signature, payload, purpose).
   *
   * ⚠️ **Message volontairement générique** côté client — pas de détail
   *    sur la cause exacte (format vs signature vs payload) pour ne pas
   *    aider un attaquant à distinguer les cas. Le détail passe en
   *    `logger.debug` uniquement.
   */
  private invalidToken(logDetail: string): UnauthorizedException {
    this.logger.debug(`Challenge token rejeté : ${logDetail}`);
    return new UnauthorizedException({
      type: 'https://guc.cm/errors/auth-mfa-challenge-invalid',
      title: 'Challenge MFA invalide',
      status: 401,
      detail: 'Le challenge MFA est invalide ou a expiré. Reconnectez-vous.',
      code: 'auth.mfa_challenge_invalid',
    });
  }
}
