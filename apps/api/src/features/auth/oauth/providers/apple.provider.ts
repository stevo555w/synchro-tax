/**
 * Rôle : Adapter **Sign in with Apple** (OIDC particulier) —
 * implémentation concrète de `BaseOAuthProvider` pour le provider
 * `apple`.
 *
 * ⚠️ **Particularité majeure : PAS de `client_secret` statique** —
 *    Apple exige un **JWT `client_secret` signé à la volée** avec la
 *    clé privée Apple (`.p8` téléchargée depuis developer.apple.com).
 *    Le JWT est signé avec ES256 (ECDSA P-256, `dsaEncoding: 'ieee-p1363'`)
 *    et contient `{ iss: teamId, iat, exp, aud: 'https://appleid.apple.com',
 *    sub: clientId }`. TTL max recommandé : 6 mois (Apple le refuse
 *    au-delà), mais on génère frais à chaque échange (TTL 5 min) — plus
 *    sûr (pas de cache à invalider) et gratuit (la signature prend < 1 ms).
 *
 * Flux :
 *   1. `getAuthorizationUrl(state)` → URL vers
 *      `https://appleid.apple.com/auth/authorize` avec
 *      `scope=name email` + `response_mode=query`.
 *   2. Callback Apple → `GET /callback?code=...&state=...&user=...`
 *      ⚠️ Le paramètre `user` (JSON string) n'est présent QU'AU PREMIER
 *      consentement. Il contient `{ name: { firstName, lastName } }`.
 *   3. `exchangeCode(code)` → POST form-urlencoded
 *      `https://appleid.apple.com/auth/token` avec
 *      `client_secret=<JWT>` → `{ access_token, id_token, refresh_token,
 *      expires_in, token_type }`.
 *   4. `fetchProfile(tokens, { userParam })` → **décode `id_token`** +
 *      merge éventuel du `name` depuis `userParam` (premier consentement).
 *
 * ⚠️ **`response_mode=query`** — l'alternative `form_post` renvoie le
 *    `code` via POST body, ce qui nécessiterait un endpoint POST dédié.
 *    `query` fonctionne pour notre architecture (le `code` et le
 *    `state` sont dans le query string, suffisant pour échanger). Le
 *    `user` param (nom) est aussi dans le query string (JSON url-encodé).
 *
 * ⚠️ **`email_verified` en string** — Apple émet `email_verified:
 *    "true"|"false"` (string, quirk Apple). Normalisé en booléen strict
 *    par l'adapter.
 *
 * ⚠️ **`is_private_email`** — Apple fournit `is_private_email: "true"`
 *    quand l'utilisateur choisit « Hide My Email ». L'email retourné
 *    est alors un relais `@privaterelay.appleid.com` (fonctionne pour
 *    l'envoi mais peut être désactivé). On l'accepte tel quel
 *    (`emailVerified: true` — Apple a vérifié le relais).
 *
 * ⚠️ **`name` UNIQUEMENT au premier login** — le `user` param du
 *    callback n'est présent qu'une fois. L'adapter le merge dans
 *    `OAuthProfile.displayName` si présent. Le service DOIT persister
 *    ce nom (sinon perdu définitivement).
 *
 * ⚠️ **Format clé privée** — PEM PKCS#8 (`BEGIN PRIVATE KEY`).
 *    Le format `BEGIN RSA PRIVATE KEY` (PKCS#1) est REFUSÉ par Apple
 *    (convertir avec `openssl pkcs8 -topk8 -nocrypt`). L'adapter
 *    valide le format au premier échange (via `crypto.createPrivateKey`
 *    qui throw si le PEM est invalide).
 *
 * Dépend de :
 *   - `base.provider.ts` (`BaseOAuthProvider`, `OAuthProfile`,
 *     `OAuthTokens`, `OAuthProviderRuntimeConfig`)
 *   - `../oauth.dto.ts` (`OAuthProvider` — union)
 *   - `@nestjs/common` (`BadGatewayException`, `Injectable`)
 *   - `@nestjs/config` (`ConfigService`)
 *   - `../../../config/configuration.ts` (`AppConfiguration`)
 *   - `node:crypto` (`createPrivateKey`, `sign` — ES256 / ieee-p1363)
 *
 * Ressources DB touchées : AUCUNE.
 *
 * Migrations d'origine : 0002_identity (whitelist provider check).
 */

import { BadGatewayException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPrivateKey, sign, type KeyObject } from 'node:crypto';

import type { AppConfiguration } from '../../../../config/configuration';
import type { OAuthProvider } from '../oauth.dto';
import {
  BaseOAuthProvider,
  type OAuthProfile,
  type OAuthProviderRuntimeConfig,
  type OAuthTokens,
} from './base.provider';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * URL d'audience Apple (`aud`) — valeur DOIT être exactement
 * `https://appleid.apple.com` dans le `client_secret` JWT (contrairement
 * au `client_id` qui est notre Services ID `com.guc.web`).
 */
const APPLE_AUDIENCE = 'https://appleid.apple.com';

/**
 * TTL du `client_secret` JWT en secondes. Apple accepte jusqu'à 6 mois
 * (15 552 000 s) mais recommande court. On génère frais à chaque
 * échange — 5 min est largement suffisant (le POST token est immédiat
 * après la génération).
 */
const APPLE_CLIENT_SECRET_TTL_SECONDS = 5 * 60;

// ══════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Forme brute de la réponse `POST /auth/token` Apple.
 */
interface AppleTokenResponse {
  access_token?: unknown;
  id_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  token_type?: unknown;
}

/**
 * Claims utiles de l'`id_token` Apple.
 *
 * ⚠️ **`email_verified` et `is_private_email` sont des STRINGS**
 *    (`"true"` / `"false"`) — quirk Apple. Normalisés en booléen par
 *    l'adapter.
 */
interface AppleIdTokenClaims {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  is_private_email?: unknown;
}

/**
 * Forme du `user` param Apple (premier consentement uniquement).
 *
 * ⚠️ **Tous les champs optionnels** — Apple peut renvoyer `{}` si
 *    l'utilisateur n'a pas partagé son nom.
 */
interface AppleUserParam {
  name?: {
    firstName?: unknown;
    lastName?: unknown;
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// PROVIDER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adapter Sign in with Apple (OIDC).
 *
 * ⚠️ **Nom canonique `'apple'`** — aligné sur
 *    `user_identity_providers_provider_check` (migration 0002).
 */
@Injectable()
export class AppleOAuthProvider extends BaseOAuthProvider {
  /**
   * Clé privée parsée une fois au démarrage (pas à chaque échange).
   * `crypto.createPrivateKey` valide le format (PKCS#8) et échoue
   * fail-fast si la clé est malformée.
   *
   * `null` = Apple désactivé (clientId ou clé absents).
   */
  private readonly privateKey: KeyObject | null;

  constructor(config: ConfigService<AppConfiguration, true>) {
    const runtimeConfig = config.get('oauth.providers.apple', {
      infer: true,
    }) as OAuthProviderRuntimeConfig;
    super('apple' satisfies OAuthProvider, runtimeConfig);

    // ── Parse de la clé privée au boot (fail-fast) ───────────────────
    //  `createPrivateKey` valide le PEM à la construction. Une clé
    //  malformée (PKCS#1 au lieu de PKCS#8, PEM tronqué) throw au
    //  démarrage du module — fail-fast préférable à un échec au
    //  premier login.
    if (
      this.config.clientId &&
      this.config.teamId &&
      this.config.keyId &&
      this.config.privateKey
    ) {
      try {
        this.privateKey = createPrivateKey(this.config.privateKey);
      } catch (err) {
        throw new Error(
          `[AppleOAuthProvider] Clé privée Apple invalide (format PEM ` +
            `PKCS#8 attendu, BEGIN PRIVATE KEY). Erreur : ` +
            `${(err as Error).message}`,
        );
      }
    } else {
      this.privateKey = null;
    }
  }

  /**
   * Apple est activé si `clientId` + `teamId` + `keyId` + `privateKey`
   * sont tous présents ET la clé privée a été parsée avec succès.
   *
   * ⚠️ **4 conditions** (vs 2 pour Google/Facebook) — Apple n'utilise
   *    pas de `client_secret` statique, il faut tout le matériel de
   *    signature JWT.
   */
  isEnabled(): boolean {
    return (
      Boolean(this.config.clientId) &&
      Boolean(this.config.teamId) &&
      Boolean(this.config.keyId) &&
      this.privateKey !== null
    );
  }

  /**
   * Construit l'URL d'autorisation Apple.
   *
   * Paramètre spécifique :
   *   - `response_mode=query` — Apple renvoie `code`, `state`, et
   *     `user` (premier consentement) via query string.
   *
   * ⚠️ **Alternative `response_mode=form_post`** — renvoie via POST
   *    body. Rejetée car elle nécessiterait un endpoint POST dédié au
   *    callback. `query` fonctionne pour notre architecture.
   *
   * ⚠️ **`redirectUri` override** — si fourni (flow link popup),
   *    remplace `config.redirectUri` pour cet appel.
   *
   * @param state       State CSRF signé par `OAuthService`.
   * @param redirectUri Override de `config.redirectUri` (optionnel).
   * @returns URL `https://appleid.apple.com/auth/authorize?...`.
   */
  getAuthorizationUrl(state: string, redirectUri?: string): string {
    return this.buildAuthorizationUrl(
      state,
      {
        response_mode: 'query',
      },
      redirectUri,
    );
  }

  /**
   * Échange le `code` Apple contre des tokens.
   *
   * ⚠️ **`client_secret` = JWT signé à la volée** — voir
   *    `buildClientSecretJwt()`.
   *
   * ⚠️ **POST form-urlencoded** vers
   *    `https://appleid.apple.com/auth/token`.
   *
   * @param code Code OAuth reçu au callback.
   * @returns Tokens normalisés (`OAuthTokens`).
   *
   * @throws BadGatewayException (502, `oauth.exchange_failed`) si :
   *   - l'endpoint retourne 4xx/5xx (code expiré, JWT invalide, etc.) ;
   *   - `access_token` ou `id_token` absent.
   */
  async exchangeCode(code: string): Promise<OAuthTokens> {
    if (!this.privateKey) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Configuration Apple incomplète',
        status: 502,
        detail:
          'APPLE_PRIVATE_KEY est requis pour signer le client_secret. ' +
          'Vérifiez APPLE_TEAM_ID, APPLE_KEY_ID et APPLE_PRIVATE_KEY.',
        code: 'oauth.provider_disabled',
      });
    }

    const clientSecret = this.buildClientSecretJwt();

    const raw = (await this.postForm(this.config.tokenEndpoint, {
      client_id: this.config.clientId!,
      client_secret: clientSecret,
      code,
      grant_type: 'authorization_code',
      redirect_uri: this.config.redirectUri,
    })) as AppleTokenResponse;

    // ── Validation défensive ─────────────────────────────────────────
    const accessToken =
      typeof raw.access_token === 'string' ? raw.access_token : null;
    const idToken = typeof raw.id_token === 'string' ? raw.id_token : null;
    const expiresIn =
      typeof raw.expires_in === 'number'
        ? raw.expires_in
        : typeof raw.expires_in === 'string'
          ? Number.parseInt(raw.expires_in, 10)
          : NaN;
    const tokenType =
      typeof raw.token_type === 'string' ? raw.token_type : 'Bearer';

    if (!accessToken) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Réponse token Apple invalide',
        status: 502,
        detail: 'Le champ `access_token` est absent de la réponse Apple.',
        code: 'oauth.exchange_failed',
      });
    }
    if (!idToken) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Réponse token Apple invalide',
        status: 502,
        detail: 'Le champ `id_token` est absent — requis pour lire le profil.',
        code: 'oauth.exchange_failed',
      });
    }
    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Réponse token Apple invalide',
        status: 502,
        detail: 'Le champ `expires_in` est absent ou invalide.',
        code: 'oauth.exchange_failed',
      });
    }

    return {
      accessToken,
      idToken,
      refreshToken:
        typeof raw.refresh_token === 'string' ? raw.refresh_token : undefined,
      expiresIn,
      tokenType,
    };
  }

  /**
   * Extrait le profil depuis l'`id_token` Apple + merge éventuel du
   * nom depuis `options.userParam`.
   *
   * ⚠️ **`displayName` UNIQUEMENT au premier consentement** — Apple ne
   *    fournit `user.name` qu'au premier login. Si `options.userParam`
   *    est absent (logins suivants), `displayName: null`.
   *
   * ⚠️ **`emailVerified` en string Apple** — `"true"`/`"false"` string
   *    normalisé en booléen strict.
   *
   * ⚠️ **`is_private_email`** — quand `"true"`, l'email est un relais
   *    `@privaterelay.appleid.com`. On l'accepte tel quel — il est
   *    fonctionnel pour l'envoi (redirigé par Apple) mais peut être
   *    révoqué par l'utilisateur.
   *
   * @param tokens Tokens retournés par `exchangeCode`.
   * @param options `userParam` — JSON string du paramètre `user` du
   *                callback Apple (premier consentement uniquement).
   * @returns Profil normalisé (`OAuthProfile`).
   *
   * @throws BadGatewayException (502, `oauth.userinfo_failed`) si :
   *   - `idToken` absent ;
   *   - payload JWT malformé ;
   *   - `sub` absent.
   */
  async fetchProfile(
    tokens: OAuthTokens,
    options?: { userParam?: string },
  ): Promise<OAuthProfile> {
    if (!tokens.idToken) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'ID token Apple absent',
        status: 502,
        detail:
          'L’id_token Apple est requis pour lire le profil. Vérifiez la ' +
          'configuration du scope `openid`.',
        code: 'oauth.userinfo_failed',
      });
    }

    const claims = BaseOAuthProvider.decodeJwtPayload(
      tokens.idToken,
    ) as AppleIdTokenClaims;

    const subject = typeof claims.sub === 'string' ? claims.sub : null;
    if (!subject) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Profil Apple invalide',
        status: 502,
        detail: 'Le claim `sub` est absent ou mal typé.',
        code: 'oauth.userinfo_failed',
      });
    }

    // ── Merge du displayName depuis userParam (premier login) ────────
    //  Apple n'émet le nom qu'UNE FOIS. Sans persistance côté service,
    //  il est perdu. L'adapter le récupère si présent et retourne
    //  `null` sinon (le service le persistera au premier link).
    let displayName: string | null = null;
    if (options?.userParam) {
      try {
        const parsed = JSON.parse(options.userParam) as AppleUserParam;
        const first =
          typeof parsed.name?.firstName === 'string'
            ? parsed.name.firstName.trim()
            : '';
        const last =
          typeof parsed.name?.lastName === 'string'
            ? parsed.name.lastName.trim()
            : '';
        const full = `${first} ${last}`.trim();
        displayName = full.length > 0 ? full : null;
      } catch {
        // Payload malformé — on ignore silencieusement. Le nom est
        // optionnel ; mieux vaut un profil sans nom qu'un échec de
        // login complet.
        displayName = null;
      }
    }

    // ── Normalisation emailVerified (string Apple → bool) ────────────
    const emailVerifiedRaw = claims.email_verified;
    const emailVerified =
      emailVerifiedRaw === true || emailVerifiedRaw === 'true';

    return {
      subject,
      email: typeof claims.email === 'string' ? claims.email : null,
      displayName,
      // Apple ne fournit PAS d'avatar.
      avatarUrl: null,
      emailVerified,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — signature du client_secret JWT (ES256)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Génère un `client_secret` JWT signé ES256, frais à chaque échange.
   *
   * Structure du JWT :
   *   - **Header** : `{ alg: 'ES256', kid: keyId }`.
   *   - **Payload** : `{ iss: teamId, iat: now, exp: now + 300,
   *     aud: 'https://appleid.apple.com', sub: clientId }`.
   *   - **Signature** : ECDSA P-256 sur SHA-256, encodage
   *     `ieee-p1363` (raw r||s, PAS DER — c'est le format JWT).
   *
   * ⚠️ **`dsaEncoding: 'ieee-p1363'` est CRITIQUE** — sans ça, Node
   *    produit une signature DER (`\x30\x44...`), qu'Apple refuse avec
   *    `invalid_client`. Le JWT spec exige le format r||s brut.
   *
   * ⚠️ **`sub: clientId`** (pas teamId) — l'audience JWT est Apple
   *    (`aud`), le sujet est notre Services ID (`sub`). `iss` (issuer)
   *    est le Team ID. Apple valide ces trois champs.
   *
   * @returns JWT `client_secret` prêt à POSTer.
   */
  private buildClientSecretJwt(): string {
    if (!this.privateKey) {
      // Garde défensive — `exchangeCode` vérifie déjà, mais on garde
      // l'invariant local.
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Configuration Apple incomplète',
        status: 502,
        detail: 'Clé privée Apple absente.',
        code: 'oauth.provider_disabled',
      });
    }

    const now = Math.floor(Date.now() / 1000);

    const header = {
      alg: 'ES256' as const,
      kid: this.config.keyId!,
    };
    const payload = {
      iss: this.config.teamId!,
      iat: now,
      exp: now + APPLE_CLIENT_SECRET_TTL_SECONDS,
      aud: APPLE_AUDIENCE,
      sub: this.config.clientId!,
    };

    const headerB64 = BaseOAuthProvider.base64url(
      Buffer.from(JSON.stringify(header), 'utf-8'),
    );
    const payloadB64 = BaseOAuthProvider.base64url(
      Buffer.from(JSON.stringify(payload), 'utf-8'),
    );
    const signingInput = `${headerB64}.${payloadB64}`;

    const signature = sign('sha256', Buffer.from(signingInput, 'utf-8'), {
      key: this.privateKey,
      dsaEncoding: 'ieee-p1363',
    });
    const signatureB64 = BaseOAuthProvider.base64url(signature);

    return `${signingInput}.${signatureB64}`;
  }
}
