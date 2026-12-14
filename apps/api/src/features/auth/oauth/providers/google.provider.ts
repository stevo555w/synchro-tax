/**
 * Rôle : Adapter **Google OAuth 2.0 / OpenID Connect** — implémentation
 * concrète de `BaseOAuthProvider` pour le provider `google`.
 *
 * Flux :
 *   1. `getAuthorizationUrl(state)` → URL vers
 *      `https://accounts.google.com/o/oauth2/v2/auth` avec
 *      `scope=openid email profile` + `access_type=online` +
 *      `prompt=select_account`.
 *   2. Callback Google → `GET /callback?code=...&state=...`
 *      (le controller transmet `code` à `exchangeCode`).
 *   3. `exchangeCode(code)` → POST
 *      `https://oauth2.googleapis.com/token` (form-urlencoded) →
 *      `{ access_token, id_token, expires_in, token_type, scope }`.
 *   4. `fetchProfile(tokens)` → **décode `id_token`** (JWT OIDC signé
 *      par Google, claims standard OIDC) — **pas de round-trip réseau
 *      supplémentaire** (contrairement à Facebook).
 *
 * ⚠️ **Google retourne `email_verified: true/false`** dans l'`id_token`.
 *    L'adapter propage ce claim dans `OAuthProfile.emailVerified`. Les
 *    comptes Google Workspace fraîchement créés peuvent retourner
 *    `false` (email non encore vérifié) — le service d'authentification
 *    DOIT refuser dans ce cas (voir `OAuthCallbackUseCase`, V6).
 *
 * ⚠️ **`prompt=select_account`** — force Google à afficher le sélecteur
 *    de compte (au lieu de réutiliser silencieusement la session
 *    existante). UX : l'utilisateur voit clairement quel compte Google
 *    il utilise (évite « je me suis connecté avec le mauvais compte »).
 *
 * ⚠️ **`access_type=online`** — on ne demande PAS de refresh token
 *    (offline). Notre session GUC est gérée par notre propre cookie
 *    httpOnly — on n'a pas besoin de re-consulter Google toutes les
 *    heures. Pas de refresh token = pas de surface d'attaque
 *    supplémentaire (un refresh token volé permet un accès long-terme
 *    à Google).
 *
 * ⚠️ **Pas d'appel à `/userinfo`** — bien que `config.userinfoEndpoint`
 *    soit présent, l'adapter préfère décoder `id_token` :
 *      - 1 round-trip économisé (le token exchange inclut déjà l'id_token) ;
 *      - claims plus riches (`email_verified` absent de `/userinfo`) ;
 *      - signature Google déjà vérifiée par TLS (voir
 *        `BaseOAuthProvider.decodeJwtPayload` pour la justification).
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
// TYPES INTERNES — réponse token Google
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Forme brute de la réponse `POST /token` de Google (endpoint
 * `https://oauth2.googleapis.com/token`).
 *
 * ⚠️ **Toutes les chaînes sont optionnelles** — Google est stable mais
 *    l'adapter valide les champs critiques (`access_token`,
 *    `id_token`, `expires_in`) avant de construire `OAuthTokens`.
 */
interface GoogleTokenResponse {
  access_token?: unknown;
  id_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  token_type?: unknown;
  scope?: unknown;
}

/**
 * Claims utiles de l'`id_token` Google (JWT OIDC).
 *
 * ⚠️ **`email_verified` peut être `boolean` OU string `"true"/"false"`**
 *    selon l'émetteur (Google émet un booléen strict dans les
 *    id_tokens OIDC v2, mais l'ancien format string existe encore
 *    pour certains comptes Workspace). L'adapter normalise en booléen.
 */
interface GoogleIdTokenClaims {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
  picture?: unknown;
}

// ══════════════════════════════════════════════════════════════════════════════
// PROVIDER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Adapter Google OAuth 2.0 / OIDC.
 *
 * ⚠️ **Nom canonique `'google'`** — aligné sur
 *    `user_identity_providers_provider_check` (migration 0002) et
 *    `OAUTH_PROVIDERS` (oauth.dto.ts). NE PAS renommer sans migration
 *    SQL + mise à jour de `OAUTH_PROVIDERS`.
 */
@Injectable()
export class GoogleOAuthProvider extends BaseOAuthProvider {
  constructor(config: ConfigService<AppConfiguration, true>) {
    const runtimeConfig = config.get('oauth.providers.google', {
      infer: true,
    }) as OAuthProviderRuntimeConfig;
    super('google' satisfies OAuthProvider, runtimeConfig);
  }

  /**
   * Google est activé si `clientId` ET `clientSecret` sont présents.
   *
   * ⚠️ Un Google configuré avec `clientId` seul est **désactivé**
   *    (401 `invalid_client` côté Google si on tentait l'échange).
   */
  isEnabled(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret);
  }

  /**
   * Construit l'URL d'autorisation Google.
   *
   * Paramètres spécifiques :
   *   - `access_type=online`          — pas de refresh token.
   *   - `prompt=select_account`       — sélecteur de compte obligatoire.
   *   - `include_granted_scopes=true` — incrémental auth (V2).
   *
   * ⚠️ **`redirectUri` override** — si fourni (flow link popup),
   *    remplace `config.redirectUri` pour cet appel.
   *
   * @param state       State CSRF signé par `OAuthService`.
   * @param redirectUri Override de `config.redirectUri` (optionnel).
   * @returns URL `https://accounts.google.com/o/oauth2/v2/auth?...`.
   */
  getAuthorizationUrl(state: string, redirectUri?: string): string {
    return this.buildAuthorizationUrl(
      state,
      {
        access_type: 'online',
        prompt: 'select_account',
        include_granted_scopes: 'true',
      },
      redirectUri,
    );
  }

  /**
   * Échange le `code` Google contre des tokens.
   *
   * ⚠️ **POST form-urlencoded** vers
   *    `https://oauth2.googleapis.com/token`. Google retourne du JSON
   *    (contrairement à l'ancien endpoint `oauth2/v1/token` qui
   *    retournait du form-urlencoded).
   *
   * @param code Code OAuth reçu au callback.
   * @returns Tokens normalisés (`OAuthTokens`).
   *
   * @throws BadGatewayException (502, `oauth.exchange_failed`) si le
   *         code est invalide (`invalid_grant`), expiré, ou déjà
   *         consommé.
   */
  async exchangeCode(code: string): Promise<OAuthTokens> {
    const raw = (await this.postForm(this.config.tokenEndpoint, {
      code,
      client_id: this.config.clientId!,
      client_secret: this.config.clientSecret!,
      redirect_uri: this.config.redirectUri,
      grant_type: 'authorization_code',
    })) as GoogleTokenResponse;

    // ── Validation défensive des champs critiques ────────────────────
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
        title: 'Réponse token Google invalide',
        status: 502,
        detail: 'Le champ `access_token` est absent de la réponse Google.',
        code: 'oauth.exchange_failed',
      });
    }
    if (!idToken) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Réponse token Google invalide',
        status: 502,
        detail: 'Le champ `id_token` est absent — requis pour lire le profil.',
        code: 'oauth.exchange_failed',
      });
    }
    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Réponse token Google invalide',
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
      scope: typeof raw.scope === 'string' ? raw.scope : undefined,
    };
  }

  /**
   * Extrait le profil depuis l'`id_token` Google.
   *
   * ⚠️ **Pas de round-trip réseau** — le décodage base64url du payload
   *    JWT est instantané (pas de fetch JWKS, pas d'appel `/userinfo`).
   *    Voir `BaseOAuthProvider.decodeJwtPayload` pour la justification
   *    sécurité (TLS-sourced).
   *
   * Champs extraits :
   *   - `sub`            → `subject` (identifiant immuable).
   *   - `email`          → `email` (nullable — rare mais possible).
   *   - `email_verified` → `emailVerified` (booléen strict après
   *                        normalisation string→bool).
   *   - `name`           → `displayName` (nullable).
   *   - `picture`        → `avatarUrl` (URL HTTPS).
   *
   * @param tokens Tokens retournés par `exchangeCode` (doit contenir
   *               `idToken`).
   * @param _options Ignoré — Google ne fournit pas de `userParam`
   *                 (contrairement à Apple — le nom est dans l'id_token).
   * @returns Profil normalisé (`OAuthProfile`).
   *
   * @throws BadGatewayException (502, `oauth.userinfo_failed`) si :
   *   - `idToken` absent de `tokens` ;
   *   - payload JWT malformé ;
   *   - `sub` absent ou non-string.
   */
  async fetchProfile(
    tokens: OAuthTokens,
    _options?: { userParam?: string },
  ): Promise<OAuthProfile> {
    if (!tokens.idToken) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'ID token Google absent',
        status: 502,
        detail:
          'L’id_token Google est requis pour lire le profil. Vérifiez la ' +
          'configuration du scope `openid`.',
        code: 'oauth.userinfo_failed',
      });
    }

    const claims = BaseOAuthProvider.decodeJwtPayload(
      tokens.idToken,
    ) as GoogleIdTokenClaims;

    const subject = typeof claims.sub === 'string' ? claims.sub : null;
    if (!subject) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Profil Google invalide',
        status: 502,
        detail: 'Le claim `sub` est absent ou mal typé.',
        code: 'oauth.userinfo_failed',
      });
    }

    return {
      subject,
      email: typeof claims.email === 'string' ? claims.email : null,
      displayName: typeof claims.name === 'string' ? claims.name : null,
      avatarUrl:
        typeof claims.picture === 'string' &&
        claims.picture.startsWith('https://')
          ? claims.picture
          : null,
      // Normalise boolean OU "true"/"false" → boolean strict.
      emailVerified:
        claims.email_verified === true || claims.email_verified === 'true',
    };
  }
}
