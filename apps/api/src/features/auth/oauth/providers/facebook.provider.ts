/**
 * Rôle : Adapter **Facebook Login** (OAuth 2.0 via Meta Graph API) —
 * implémentation concrète de `BaseOAuthProvider` pour le provider
 * `facebook`.
 *
 * Flux :
 *   1. `getAuthorizationUrl(state)` → URL vers
 *      `https://www.facebook.com/v22.0/dialog/oauth` avec
 *      `scope=email,public_profile`.
 *   2. Callback Facebook → `GET /callback?code=...&state=...`.
 *   3. `exchangeCode(code)` → **GET** (query string, PAS POST) vers
 *      `https://graph.facebook.com/v22.0/oauth/access_token` →
 *      `{ access_token, token_type, expires_in }`.
 *   4. `fetchProfile(tokens)` → **GET** `https://graph.facebook.com/v22.0/me`
 *      avec `?fields=id,name,email,picture&access_token=...`.
 *
 * ⚠️ **Facebook N'EST PAS OIDC** — pas d'`id_token` JWT. Le profil est
 *    obtenu par un appel explicite à `/me`. L'adapter construit l'URL
 *    `?fields=...` à partir de `config.userinfoFields` (défini dans
 *    `configuration.ts`).
 *
 * ⚠️ **`email` conditionnel** — Facebook ne retourne `email` QUE si :
 *    - l'utilisateur a un email vérifié côté Facebook ;
 *    - ET a accordé la permission `email` au moment du consentement.
 *    Sinon, le champ est **absent** (pas `null`). L'adapter retourne
 *    `email: null` — le service d'authentification refusera 422
 *    `oauth.email_missing` (création de compte impossible sans email).
 *
 * ⚠️ **Pas de `email_verified`** — Facebook ne fournit PAS ce claim
 *    (contrairement à Google/Apple). Politique implicite : si Facebook
 *    retourne un email, il est vérifié (Meta bloque l'enregistrement
 *    d'emails non vérifiés). L'adapter retourne
 *    `emailVerified: email !== null`.
 *
 * ⚠️ **`picture` imbriquée** — Facebook retourne
 *    `{ picture: { data: { url, width, height, is_silhouette } } }`.
 *    L'adapter extrait `picture.data.url` UNIQUEMENT si
 *    `is_silhouette === false` (sinon `avatarUrl: null` — l'avatar
 *    par défaut de Facebook est un carré gris, inutile côté UI).
 *
 * ⚠️ **Version Graph API `v22.0`** — pinnée dans `configuration.ts`
 *    (`oauth.providers.facebook.authorizeEndpoint` + `tokenEndpoint` +
 *    `userinfoEndpoint`). Meta déprécie ~tous les 2 ans — une version
 *    dépréciée produit un `400 Unsupported get request`. Vérifier
 *    avant mise en prod.
 *
 * ⚠️ **Endpoint token en GET (pas POST)** — Facebook accepte les deux,
 *    mais le GET-query est plus simple (un seul appel). L'adapter
 *    utilise `getJson` (helper de la base).
 *
 * Dépend de :
 *   - `base.provider.ts` (`BaseOAuthProvider`, `OAuthProfile`,
 *     `OAuthTokens`, `OAuthProviderRuntimeConfig`)
 *   - `../oauth.dto.ts` (`OAuthProvider` — union)
 *   - `@nestjs/common` (`BadGatewayException`, `Injectable`)
 *   - `@nestjs/config` (`ConfigService`)
 *   - `../../../config/configuration.ts` (`AppConfiguration`)
 *
 * Ressources DB touchées : AUCUNE.
 */

import { BadGatewayException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../../../config/configuration';
import type { OAuthProvider } from '../oauth.dto';
import {
  BaseOAuthProvider,
  type OAuthProfile,
  type OAuthProviderRuntimeConfig,
  type OAuthTokens,
} from './base.provider';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES — réponses Facebook Graph API
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Forme brute de la réponse `GET /oauth/access_token` Facebook.
 *
 * ⚠️ **Tous les champs optionnels** — Facebook peut retourner des
 *    erreurs 200 OK avec `{ error: {...} }` (au lieu d'un 4xx). On
 *    détecte ça dans `exchangeCode`.
 */
interface FacebookTokenResponse {
  access_token?: unknown;
  token_type?: unknown;
  expires_in?: unknown;
  error?: unknown;
}

/**
 * Forme brute de la réponse `GET /me` Facebook.
 */
interface FacebookUserInfo {
  id?: unknown;
  name?: unknown;
  email?: unknown;
  picture?: unknown;
}

/**
 * Forme de `picture` dans la réponse `/me`.
 */
interface FacebookPicture {
  data?: {
    url?: unknown;
    width?: unknown;
    height?: unknown;
    is_silhouette?: unknown;
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// PROVIDER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adapter Facebook Login (Graph API Meta).
 *
 * ⚠️ **Nom canonique `'facebook'`** — aligné sur
 *    `user_identity_providers_provider_check` (migration 0002).
 */
@Injectable()
export class FacebookOAuthProvider extends BaseOAuthProvider {
  constructor(config: ConfigService<AppConfiguration, true>) {
    const runtimeConfig = config.get('oauth.providers.facebook', {
      infer: true,
    }) as OAuthProviderRuntimeConfig;
    super('facebook' satisfies OAuthProvider, runtimeConfig);
  }

  /**
   * Facebook est activé si `clientId` ET `clientSecret` sont présents.
   */
  isEnabled(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret);
  }

  /**
   * Construit l'URL d'autorisation Facebook.
   *
   * ⚠️ **Pas de paramètre spécifique Facebook** — `response_type=code`
   *    est standard, `scope` vient de `config.scopes`
   *    (`email public_profile`). Contrairement à Google, pas
   *    d'`access_type` ni de `prompt`.
   *
   * ⚠️ **`redirectUri` override** — si fourni (flow link popup),
   *    remplace `config.redirectUri` pour cet appel.
   *
   * @param state       State CSRF signé par `OAuthService`.
   * @param redirectUri Override de `config.redirectUri` (optionnel).
   * @returns URL `https://www.facebook.com/v22.0/dialog/oauth?...`.
   */
  getAuthorizationUrl(state: string, redirectUri?: string): string {
    return this.buildAuthorizationUrl(state, {}, redirectUri);
  }

  /**
   * Échange le `code` Facebook contre un access token.
   *
   * ⚠️ **GET query** — Facebook accepte POST et GET. On utilise GET
   *    (un seul appel, pas de body).
   *
   * ⚠️ **Détection d'erreur 200 OK + `{ error }`** — Facebook peut
   *    retourner un statut 200 avec un objet `error` (quirk Graph API).
   *    On vérifie `raw.error` ET `raw.access_token`.
   *
   * @param code Code OAuth reçu au callback.
   * @returns Tokens normalisés (SANS `idToken` — Facebook n'en émet pas).
   *
   * @throws BadGatewayException (502, `oauth.exchange_failed`) si :
   *   - l'endpoint retourne 4xx/5xx ;
   *   - la réponse contient `error` (200 OK trompeur) ;
   *   - `access_token` absent.
   */
  async exchangeCode(code: string): Promise<OAuthTokens> {
    const params = new URLSearchParams({
      client_id: this.config.clientId!,
      client_secret: this.config.clientSecret!,
      redirect_uri: this.config.redirectUri,
      code,
    });
    const url = `${this.config.tokenEndpoint}?${params.toString()}`;

    const raw = (await this.getJson(
      url,
      'oauth.exchange_failed',
    )) as FacebookTokenResponse;

    // Facebook peut renvoyer 200 OK + error object (quirk Graph API).
    if (raw.error !== undefined) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Échange de code OAuth échoué',
        status: 502,
        detail:
          'Facebook a retourné une erreur dans la réponse token : ' +
          JSON.stringify(raw.error).slice(0, 200),
        code: 'oauth.exchange_failed',
      });
    }

    const accessToken =
      typeof raw.access_token === 'string' ? raw.access_token : null;
    if (!accessToken) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Réponse token Facebook invalide',
        status: 502,
        detail: 'Le champ `access_token` est absent de la réponse Facebook.',
        code: 'oauth.exchange_failed',
      });
    }

    const expiresIn =
      typeof raw.expires_in === 'number'
        ? raw.expires_in
        : typeof raw.expires_in === 'string'
          ? Number.parseInt(raw.expires_in, 10)
          : NaN;

    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Réponse token Facebook invalide',
        status: 502,
        detail: 'Le champ `expires_in` est absent ou invalide.',
        code: 'oauth.exchange_failed',
      });
    }

    return {
      accessToken,
      expiresIn,
      tokenType: typeof raw.token_type === 'string' ? raw.token_type : 'Bearer',
      // PAS d'idToken (Facebook n'est pas OIDC).
    };
  }

  /**
   * Extrait le profil en appelant `/me` avec les champs demandés.
   *
   * ⚠️ **Round-trip réseau** — contrairement à Google/Apple, Facebook
   *    n'émet pas d'`id_token` OIDC. Il faut un GET `/me` explicite
   *    (10 s timeout, géré par `getJson`).
   *
   * @param tokens Tokens retournés par `exchangeCode`.
   * @param _options Ignoré — Facebook ne fournit pas de `userParam`.
   * @returns Profil normalisé (`OAuthProfile`).
   *
   * @throws BadGatewayException (502, `oauth.userinfo_failed`) si :
   *   - l'appel `/me` échoue ;
   *   - `id` absent (Facebook ne devrait jamais l'omettre — défensif) ;
   *   - `email` présent mais non-string (payload corrompu).
   */
  async fetchProfile(
    tokens: OAuthTokens,
    _options?: { userParam?: string },
  ): Promise<OAuthProfile> {
    const params = new URLSearchParams({
      fields: (
        this.config.userinfoFields ?? ['id', 'name', 'email', 'picture']
      ).join(','),
      access_token: tokens.accessToken,
    });
    const url = `${this.config.userinfoEndpoint}?${params.toString()}`;

    const raw = (await this.getJson(
      url,
      'oauth.userinfo_failed',
    )) as FacebookUserInfo;

    const subject = typeof raw.id === 'string' ? raw.id : null;
    if (!subject) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Profil Facebook invalide',
        status: 502,
        detail: 'Le champ `id` est absent de la réponse `/me`.',
        code: 'oauth.userinfo_failed',
      });
    }

    // ── Email conditionnel ───────────────────────────────────────────
    //  Absent si l'utilisateur a refusé la permission ou n'a pas
    //  d'email vérifié côté Facebook. On retourne `null` dans ce cas
    //  (le service d'authentification refusera 422 `oauth.email_missing`).
    const email = typeof raw.email === 'string' ? raw.email : null;

    // ── Avatar (filtré sur silhouette) ───────────────────────────────
    //  Facebook retourne `picture = { data: { url, is_silhouette } }`.
    //  `is_silhouette: true` = avatar par défaut (carré gris) → on
    //  ignore (avatarUrl: null).
    let avatarUrl: string | null = null;
    if (raw.picture && typeof raw.picture === 'object') {
      const picture = raw.picture as FacebookPicture;
      const data = picture.data;
      if (
        data &&
        typeof data.url === 'string' &&
        data.url.startsWith('https://') &&
        data.is_silhouette !== true
      ) {
        avatarUrl = data.url;
      }
    }

    return {
      subject,
      email,
      displayName: typeof raw.name === 'string' ? raw.name : null,
      avatarUrl,
      // Politique implicite Facebook : email retourné = vérifié.
      emailVerified: email !== null,
    };
  }
}
