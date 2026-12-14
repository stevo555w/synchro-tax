/**
 * Rôle : Contrat abstrait **commun aux 3 providers OAuth 2.0/2.1**
 * supportés par GUC (`google`, `facebook`, `apple`). Centralise :
 *
 *   - les **types partagés** (`OAuthProfile`, `OAuthTokens`,
 *     `OAuthProviderRuntimeConfig`) — contrat entre `OAuthService` et
 *     chaque adapter concret ;
 *   - les **helpers communs** aux 3 providers (`buildAuthorizationUrl`,
 *     `postForm`, `getJson`, `decodeJwtPayload`, `base64url`) ;
 *   - l'**interface publique** (`getAuthorizationUrl`, `exchangeCode`,
 *     `fetchProfile`, `isEnabled`) que chaque adapter DOIT implémenter.
 *
 * ⚠️ **Pas d'I/O réseau dans cette classe** — uniquement des helpers
 *    purs (`buildAuthorizationUrl`, `decodeJwtPayload`, `base64url`) et
 *    des wrappers `fetch` génériques (`postForm`, `getJson`) qui
 *    normalisent les erreurs. Chaque provider concret implémente
 *    `exchangeCode` et `fetchProfile` avec SES endpoints et SON format.
 *
 * ⚠️ **Erreurs normalisées `BadGatewayException` (502)** — toutes les
 *    erreurs réseau / 4xx / 5xx / payload malformé lèvent une
 *    `BadGatewayException` avec un `code` stable
 *    (`oauth.exchange_failed` ou `oauth.userinfo_failed`). Le
 *    `ProblemDetailsFilter` global traduit en RFC 7807. Les use-cases
 *    ne catch PAS ces erreurs — elles remontent telles quelles jusqu'au
 *    client avec un message lisible.
 *
 * ⚠️ **Timeout explicite `AbortSignal.timeout(10_000)`** — les appels
 *    aux endpoints token/userinfo ne doivent JAMAIS pendre indéfiniment
 *    (un provider en maintenance pourrait bloquer un worker). 10 s est
 *    la borne haute acceptable pour une UX login.
 *
 * ⚠️ **Pas de retry automatique dans les providers** — un retry sur un
 *    échange de code OAuth consommerait le code (usage unique). Un
 *    retry sur un fetch userinfo serait acceptable (idempotent) mais le
 *    use-case ne retry pas non plus (échec = flow à recommencer côté
 *    frontend). Décision : pas de retry, prévisible.
 *
 * ⚠️ **`OAuthProvider` type vient de `../oauth.dto`** — import direct
 *    (`import type { OAuthProvider } from '../oauth.dto'`) pour éviter
 *    un cycle. Le DTO est la source de vérité de la whitelist
 *    (`OAUTH_PROVIDERS = ['google', 'facebook', 'apple']`).
 *
 * Dépend de :
 *   - `../oauth.dto.ts` (`OAuthProvider` — union canonique)
 *   - `@nestjs/common` (`BadGatewayException`)
 *
 * Ressources DB touchées : AUCUNE.
 *
 * Migrations d'origine : 0002_identity (whitelist provider check).
 */

import { BadGatewayException } from '@nestjs/common';

import type { OAuthProvider } from '../oauth.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES PARTAGÉS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Configuration runtime d'un provider — objet passé par le constructeur
 * de chaque adapter. **Projection TypeScript de
 * `configuration.oauth.providers.<name>`** (voir `config/configuration.ts`).
 *
 * ⚠️ **`clientSecret` optionnel** — absent pour Apple (qui utilise un
 *    JWT `client_secret` signé à la volée à partir de `teamId` +
 *    `keyId` + `privateKey`). Les autres providers DOIVENT le fournir.
 *
 * ⚠️ **`clientId` optionnel** — un provider sans `clientId` est
 *    **désactivé** (`isEnabled()` retourne `false`). Le service rejette
 *    les requêtes entrantes avec 404 `oauth.provider_disabled`.
 *
 * ⚠️ **`userinfoEndpoint` optionnel** — Google/Apple utilisent
 *    `id_token` (JWT OIDC, décodé localement, pas de round-trip
 *    réseau). Facebook N'A PAS d'`id_token` OIDC standard — il faut
 *    appeler `/me` avec un `access_token`. Le champ est donc obligatoire
 *    pour Facebook, optionnel pour Google/Apple (mais présent dans la
 *    config par cohérence, au cas où l'implémentation évoluerait vers
 *    un fetch userinfo explicite).
 *
 * ⚠️ **`userinfoFields` Facebook-only** — Facebook `/me` retourne
 *    seulement `id` + `name` sans `?fields=...`. Pour obtenir `email` +
 *    `picture`, il faut demander explicitement
 *    `?fields=id,name,email,picture`. L'adapter Facebook joint
 *    `userinfoFields` avec `,`.
 *
 * ⚠️ **`teamId` / `keyId` / `privateKey` Apple-only** — servent à
 *    signer le `client_secret` JWT (ES256, P-256, ieee-p1363). Voir
 *    `apple.provider.ts` pour la génération.
 */
export interface OAuthProviderRuntimeConfig {
  /** Client ID enregistré chez le provider (undefined = provider désactivé). */
  readonly clientId: string | undefined;
  /** Client secret (absent pour Apple — JWT signé à la volée). */
  readonly clientSecret?: string | undefined;
  /** URI de callback EXACTE enregistrée chez le provider. */
  readonly redirectUri: string;
  /** Scopes demandés à l'autorisation (ordre stable). */
  readonly scopes: readonly string[];
  /** URL d'autorisation (vers laquelle rediriger l'utilisateur). */
  readonly authorizeEndpoint: string;
  /** URL d'échange code → tokens. */
  readonly tokenEndpoint: string;
  /** URL du profil utilisateur (OIDC userinfo ou Facebook /me). */
  readonly userinfoEndpoint?: string;
  /** Champs Facebook `/me` (ignoré par Google/Apple). */
  readonly userinfoFields?: readonly string[];
  /** Apple — identifiant d'équipe (10 chars). */
  readonly teamId?: string;
  /** Apple — identifiant de clé (10 chars). */
  readonly keyId?: string;
  /** Apple — clé privée PEM PKCS#8 (BEGIN PRIVATE KEY). */
  readonly privateKey?: string;
}

/**
 * Tokens OAuth 2.0 retournés par l'endpoint token du provider.
 *
 * ⚠️ **`idToken` optionnel** — présent pour les providers OIDC
 *    (Google, Apple), absent pour Facebook (qui n'émet pas de JWT
 *    OIDC standard, mais un `access_token` opaque).
 *
 * ⚠️ **`refreshToken` optionnel** — Google ne le retourne qu'avec
 *    `access_type=offline` + `prompt=consent`. Apple le retourne
 *    UNIQUEMENT au premier consentement. Facebook n'en émet pas.
 *    Nous n'utilisons PAS le refresh token dans V1 (pas de "login
 *    silencieux" — la session GUC est gérée par notre propre cookie).
 *
 * ⚠️ **`expiresIn` en secondes** — l'access token Google expire en
 *    3600 s, Apple en 3600 s, Facebook en ~5184000 s (60 jours).
 */
export interface OAuthTokens {
  /** Access token OAuth (opaque — utilisé pour appeler les API protégées). */
  readonly accessToken: string;
  /** Refresh token (optionnel, non utilisé en V1). */
  readonly refreshToken?: string;
  /** ID token OIDC (JWT signé) — Google + Apple. Absent pour Facebook. */
  readonly idToken?: string;
  /** Durée de validité de l'access token en secondes. */
  readonly expiresIn: number;
  /** Type du token (toujours "Bearer" pour les providers supportés). */
  readonly tokenType: string;
  /** Scopes effectivement accordés (optionnel — Google/Apple le retournent). */
  readonly scope?: string;
}

/**
 * Profil utilisateur normalisé — extrait du `id_token` (Google/Apple) ou
 * de `/me` (Facebook) par chaque adapter. **C'est le contrat que les
 * use-cases consomment** (pas la réponse brute du provider).
 *
 * ⚠️ **`subject` — identifiant immuable du compte chez le provider**.
 *    Stocké dans `user_identity_providers.subject`. NE JAMAIS exposer
 *    côté client (fuite de corrélation). Voir `OAuthIdentityResponse`.
 *
 * ⚠️ **`email` nullable** — Facebook ne retourne PAS l'email si
 *    l'utilisateur a refusé la permission. Apple retourne un email
 *    relais (`@privaterelay.appleid.com`) si « Hide My Email ».
 *
 * ⚠️ **`displayName` nullable** — Apple ne le fournit QU'AU premier
 *    login (via le paramètre `user` du callback, PAS dans l'id_token).
 *    Les re-logins Apple n'ont pas de nom — si l'application ne l'a pas
 *    persisté au premier link, il est définitivement perdu.
 *
 * ⚠️ **`emailVerified`** — Google fournit `email_verified: true/false`
 *    dans l'id_token. Facebook ne fournit PAS ce claim (politique
 *    implicite : email retourné = vérifié). Apple retourne
 *    `email_verified: "true"/"false"` (string, quirk Apple).
 */
export interface OAuthProfile {
  /** Identifiant immuable chez le provider (champ `sub` OIDC ou `id` Graph). */
  readonly subject: string;
  /** Email vérifié (ou null si non fourni par le provider). */
  readonly email: string | null;
  /** Nom affiché retourné par le provider (ou null). */
  readonly displayName: string | null;
  /** URL HTTPS de l'avatar (ou null si absent / silhouette par défaut). */
  readonly avatarUrl: string | null;
  /** Email vérifié par le provider (voir politique par provider). */
  readonly emailVerified: boolean;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSE ABSTRAITE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrat abstrait commun aux 3 providers. Implémenté par
 * `GoogleOAuthProvider`, `FacebookOAuthProvider`, `AppleOAuthProvider`.
 *
 * ⚠️ **4 méthodes abstraites** (`getAuthorizationUrl`, `exchangeCode`,
 *    `fetchProfile`, `isEnabled`) — chacune doit être surchargée.
 *
 * ⚠️ **2 helpers protégés concrets** (`buildAuthorizationUrl`,
 *    `postForm`, `getJson`) — utilisés par les sous-classes pour ne
 *    pas dupliquer la logique HTTP / URL building.
 *
 * ⚠️ **1 helper statique** (`decodeJwtPayload`) — décodage base64url
 *    du payload JWT (utilisé par Google et Apple pour lire `id_token`).
 */
export abstract class BaseOAuthProvider {
  constructor(
    /** Nom canonique du provider (`google` | `facebook` | `apple`). */
    readonly name: OAuthProvider,
    /** Configuration runtime (projection de `configuration.oauth.providers.*`). */
    protected readonly config: OAuthProviderRuntimeConfig,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // CONTRAT PUBLIC
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Le provider est-il **utilisable en production** ? — c.-à-d. tous les
   * secrets requis sont configurés.
   *
   * - Google / Facebook : `clientId` + `clientSecret` présents.
   * - Apple : `clientId` + `teamId` + `keyId` + `privateKey` présents.
   *
   * ⚠️ Un provider désactivé → 404 `oauth.provider_disabled` (le
   *    service rejette avant même d'appeler `getAuthorizationUrl`).
   */
  abstract isEnabled(): boolean;

  /**
   * Construit l'URL d'autorisation vers laquelle rediriger l'utilisateur
   * (ou que le frontend doit ouvrir dans une popup).
   *
   * @param state       State CSRF **déjà signé HMAC** par
   *                    `OAuthService` / `OAuthStateService`. L'adapter
   *                    ne fait que l'URL-encoder — il NE VALIDE PAS la
   *                    signature (c'est le rôle du service au callback).
   * @param redirectUri **Optionnel** — URI de retour override.
   *                    - **Absent** → fallback `config.redirectUri`
   *                      (URI *login*, backend callback
   *                      `/v1/auth/oauth/:provider/callback`).
   *                    - **Fourni** → utilisé tel quel. Cas d'usage :
   *                      flow **link popup** — l'URI est
   *                      `<webPublicUrl>/api/auth/oauth/link/callback`
   *                      (route handler Next.js qui postMessage au
   *                      opener). **Doit être enregistrée séparément**
   *                      dans la console du provider, sinon
   *                      `redirect_uri_mismatch`.
   * @returns URL d'autorisation complète (avec `client_id`,
   *          `redirect_uri`, `scope`, `state`, et tout paramètre
   *          spécifique au provider).
   */
  abstract getAuthorizationUrl(state: string, redirectUri?: string): string;

  /**
   * Échange un `code` OAuth contre des `OAuthTokens`.
   *
   * ⚠️ Le `code` est à **usage unique** — un second échange avec le
   *    même code échoue (`invalid_grant` côté provider). En cas d'échec
   *    réseau après envoi, l'utilisateur doit relancer le flow.
   *
   * @param code Code OAuth 2.0 reçu au callback.
   * @returns Tokens normalisés (`OAuthTokens`).
   *
   * @throws BadGatewayException (502, `oauth.exchange_failed`) si :
   *   - l'endpoint token retourne 4xx/5xx ;
   *   - le body de réponse est malformé (JSON invalide, champs manquants) ;
   *   - timeout réseau (10 s).
   */
  abstract exchangeCode(code: string): Promise<OAuthTokens>;

  /**
   * Récupère le profil utilisateur normalisé à partir des tokens.
   *
   * - Google : décode `id_token` (JWT OIDC), pas de round-trip réseau.
   * - Facebook : GET `/me?fields=...` avec `access_token` (round-trip).
   * - Apple : décode `id_token` + merge éventuel du nom depuis
   *   `options.userParam` (uniquement au premier consentement).
   *
   * @param tokens Tokens retournés par `exchangeCode`.
   * @param options Options spécifiques au provider :
   *   - `userParam` (Apple uniquement) : JSON string retourné par Apple
   *     au callback lors du premier consentement. Contient `{ name:
   *     { firstName, lastName } }`. Absent sur les logins suivants —
   *     l'implémentation DOIT tolérer l'absence.
   * @returns Profil normalisé (`OAuthProfile`).
   *
   * @throws BadGatewayException (502, `oauth.userinfo_failed`) si :
   *   - l'`id_token` est absent ou malformé ;
   *   - l'appel `/me` échoue ;
   *   - un champ obligatoire (`sub` / `id`) est manquant.
   */
  abstract fetchProfile(
    tokens: OAuthTokens,
    options?: { userParam?: string },
  ): Promise<OAuthProfile>;

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS PROTÉGÉS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Construit une URL d'autorisation avec les paramètres standard OAuth
   * (`client_id`, `redirect_uri`, `response_type=code`, `scope`,
   * `state`) + tout paramètre spécifique au provider.
   *
   * ⚠️ **Paramètres ordonnés** — l'ordre est stable pour faciliter le
   *    debug (les logs ressemblent à ce que le provider verra).
   *    L'ordre n'a PAS d'impact fonctionnel (les query params sont
   *    désordonnés côté serveur).
   *
   * ⚠️ **Encodage `URLSearchParams`** — gère automatiquement
   *    `encodeURIComponent` sur les valeurs (important pour `state`
   *    qui contient `.`, `-`, `_`).
   *
   * ⚠️ **`redirectUri` override (flow link)** — si fourni, remplace
   *    `config.redirectUri` pour CET appel uniquement. Permet au flow
   *    link (popup SPA) d'utiliser
   *    `<webPublicUrl>/api/auth/oauth/link/callback` sans dupliquer la
   *    config par flow. Le flow login garde `config.redirectUri`
   *    (backend callback).
   *
   * @param state       State CSRF signé HMAC.
   * @param extraParams Paramètres supplémentaires (provider-specific) :
   *   - Google : `access_type=online`, `prompt=select_account`,
   *     `include_granted_scopes=true`.
   *   - Facebook : rien.
   *   - Apple : `response_mode=query`.
   * @param redirectUri Override de `config.redirectUri` (optionnel).
   * @returns URL complète prête à ouvrir.
   */
  protected buildAuthorizationUrl(
    state: string,
    extraParams: Record<string, string> = {},
    redirectUri?: string,
  ): string {
    if (!this.config.clientId) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Configuration OAuth incomplète',
        status: 502,
        detail: `Provider ${this.name} : clientId manquant.`,
        code: 'oauth.provider_disabled',
      });
    }

    const params = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: redirectUri ?? this.config.redirectUri,
      response_type: 'code',
      scope: this.config.scopes.join(' '),
      state,
      ...extraParams,
    });

    return `${this.config.authorizeEndpoint}?${params.toString()}`;
  }

  /**
   * POST `application/x-www-form-urlencoded` vers l'endpoint token.
   * Utilisé par Google et Apple (Facebook utilise GET).
   *
   * ⚠️ **Timeout 10 s** — `AbortSignal.timeout(10_000)`.
   *
   * ⚠️ **`Accept: application/json`** — Google et Apple retournent du
   *    JSON par défaut, mais forcer le header évite les surprises si
   *    un proxy intermédiaire renvoie du HTML d'erreur.
   *
   * @throws BadGatewayException (502, `oauth.exchange_failed`) si le
   *         statut HTTP n'est pas 2xx.
   */
  protected async postForm(
    url: string,
    body: Record<string, string>,
  ): Promise<unknown> {
    const formBody = new URLSearchParams(body).toString();
    const res = await this.safeFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: formBody,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Échange de code OAuth échoué',
        status: 502,
        detail:
          `Provider ${this.name} — ${res.status} ${res.statusText}` +
          (text ? `: ${text.slice(0, 200)}` : ''),
        code: 'oauth.exchange_failed',
      });
    }

    return res.json();
  }

  /**
   * GET JSON générique (utilisé par Facebook pour son endpoint token
   * GET-query et pour `/me`).
   *
   * ⚠️ **Timeout 10 s** + `Accept: application/json`.
   *
   * @param errorCode Code d'erreur à lever en cas d'échec HTTP
   *                  (`oauth.exchange_failed` ou `oauth.userinfo_failed`).
   *
   * @throws BadGatewayException (502) si le statut HTTP n'est pas 2xx.
   */
  protected async getJson(
    url: string,
    errorCode: 'oauth.exchange_failed' | 'oauth.userinfo_failed',
    headers: Record<string, string> = {},
  ): Promise<unknown> {
    const res = await this.safeFetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', ...headers },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title:
          errorCode === 'oauth.exchange_failed'
            ? 'Échange de code OAuth échoué'
            : 'Récupération du profil OAuth échouée',
        status: 502,
        detail:
          `Provider ${this.name} — ${res.status} ${res.statusText}` +
          (text ? `: ${text.slice(0, 200)}` : ''),
        code: errorCode,
      });
    }

    return res.json();
  }

  /**
   * Wrapper `fetch` avec timeout. Les erreurs réseau (DNS, TLS, timeout)
   * sont traduites en `BadGatewayException` (`oauth.exchange_failed` —
   * le même code que les échecs HTTP, car du point de vue du client
   * c'est indistinguable).
   */
  private async safeFetch(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'Provider OAuth injoignable',
        status: 502,
        detail: `Provider ${this.name} — échec réseau : ${message}`,
        code: 'oauth.exchange_failed',
      });
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS STATIQUES (JWT)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Décode le payload d'un JWT OIDC **sans vérifier la signature**.
   *
   * ⚠️ **Sécurité — pourquoi ne pas vérifier la signature ?**
   *    L'`id_token` est reçu par un POST TLS direct depuis l'endpoint
   *    token du provider (Google ou Apple). La chaîne de confiance TLS
   *    garantit que l'émetteur est bien le provider. Vérifier la
   *    signature nécessiterait un fetch JWKS supplémentaire (round-trip
   *    + parsing RSA/EC) pour un gain de sécurité **nul** dans ce
   *    contexte (l'attaquant devrait déjà contrôler la réponse TLS,
   *    auquel cas il contrôle aussi le JWKS).
   *
   *    ⚠️ Cette approche est **invalide** si l'`id_token` est reçu côté
   *    CLIENT et posté au backend (SPA qui gère le flow OAuth
   *    elle-même). Dans ce cas, une vérification JWKS est OBLIGATOIRE.
   *    Notre flow V1 : le backend reçoit le code OAuth et échange
   *    contre tokens — donc TLS-sourced, safe.
   *
   * @param jwt JWT OIDC (`<header>.<payload>.<signature>`).
   * @returns Objet JSON du payload (`Record<string, unknown>`).
   *
   * @throws BadGatewayException (502, `oauth.userinfo_failed`) si le
   *         JWT est malformé (3 segments, base64url valide, JSON
   *         parsable).
   */
  protected static decodeJwtPayload(jwt: string): Record<string, unknown> {
    const parts = jwt.split('.');
    if (parts.length !== 3) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'ID token OIDC invalide',
        status: 502,
        detail: 'Le JWT ne contient pas 3 segments (header.payload.signature).',
        code: 'oauth.userinfo_failed',
      });
    }

    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);

    try {
      const json = Buffer.from(padded, 'base64').toString('utf-8');
      const parsed: unknown = JSON.parse(json);
      if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Payload JWT non objet.');
      }
      return parsed as Record<string, unknown>;
    } catch (err) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/bad-gateway',
        title: 'ID token OIDC invalide',
        status: 502,
        detail: `Impossible de décoder le payload JWT : ${(err as Error).message}`,
        code: 'oauth.userinfo_failed',
      });
    }
  }

  /**
   * Encode un Buffer en base64url (sans padding) — utilisé par Apple
   * pour construire le `client_secret` JWT (header + payload +
   * signature ES256).
   *
   * ⚠️ **Différence base64 vs base64url** :
   *   - `+` → `-`
   *   - `/` → `_`
   *   - padding `=` supprimé
   *
   * @param buf Buffer brut (header/payload sérialisé, signature).
   * @returns Chaîne base64url.
   */
  protected static base64url(buf: Buffer): string {
    return buf
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
}
