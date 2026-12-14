/**
 * Rôle : Cas d'usage « génération de l'URL d'autorisation OAuth » —
 * endpoint **JSON-only** appelé par le frontend pour obtenir
 * `{ authorizationUrl, state }` avant d'ouvrir une **popup OAuth**
 * (flow link). Utilisé exclusivement pour la LIAISON d'un provider à
 * un compte existant.
 *
 * ⚠️ **PAS pour le LOGIN** — le login OAuth est un **302 redirect
 *    pleine page** (`GET /v1/auth/oauth/:provider` → adapter redirect).
 *    Ici, on retourne du JSON pour que le frontend gère la popup :
 *    `window.open(authorizationUrl)`, écoute `postMessage`, puis
 *    `POST /v1/auth/oauth/:provider/link` avec `{ code, state }`.
 *
 * **Flow complet (link via popup)** :
 *
 *   1. Frontend (page paramètres) → `oauthAuthorizeJson('google')` →
 *      `POST /v1/me/oauth/:provider/authorize` → retourne
 *      `{ authorizationUrl, state }`.
 *   2. Frontend ouvre une popup vers `authorizationUrl`.
 *   3. L'utilisateur consent chez le provider.
 *   4. Provider redirige la popup vers
 *      `<WEB_PUBLIC_URL>/api/auth/oauth/link/callback?code=...&state=...`
 *      (route handler Next.js).
 *   5. Route handler retourne du HTML qui `postMessage({ code, state })`
 *      à `window.opener`, puis `window.close()`.
 *   6. Le bouton (fenêtre parente) reçoit `{ code, state }` →
 *      `link.mutate({ provider, code, state })` → POST link.
 *
 * ⚠️ **`redirectUri` — DIFFÉRENT du login** — pour le login, le
 *    provider redirige vers `<API_PUBLIC_URL>/v1/auth/oauth/:provider/callback`
 *    (backend gère tout). Pour le link, le provider redirige vers
 *    `<WEB_PUBLIC_URL>/api/auth/oauth/link/callback` (frontend gère
 *    la popup). Ces 2 URIs doivent être **enregistrées séparément**
 *    dans la console de chaque provider.
 *
 * ⚠️ **`state` — généré par `OAuthStateService.buildState()`** — HMAC
 *    signé avec `oauth.stateSecret`, contenu `{ flow: 'link',
 *    userId, expiresAt }` encodé en base64url. Un nonce Redis est
 *    associé pour l'anti-replay (consommé au `POST /link`).
 *
 * ⚠️ **Session requise** — `ctx.userId` DOIT être posé. Un state
 *    flow=link sans `userId` est un bug de câblage → 401
 *    `auth.session_required`.
 *
 * ⚠️ **Pas de check `adapter.isEnabled()` — délégué au service** —
 *    l'adapter vérifie déjà sa propre config (`clientId` + `clientSecret`
 *    présents) via `isEnabled()`. Si désactivé → 404
 *    `oauth.provider_disabled` (via l'adapter).
 *
 * ⚠️ **`orgSlug` N'EST PAS pertinent ici** — le link concerne un
 *    utilisateur déjà authentifié dans SON contexte. Pas de scope
 *    org (contrairement au login `?org=slug`).
 *
 * Dépend de :
 *   - `../oauth-state.service.ts` (`buildState` — HMAC + nonce Redis)
 *   - `../providers/base.provider.ts` (`BaseOAuthProvider`)
 *   - `../providers/google.provider.ts`, `facebook.provider.ts`,
 *     `apple.provider.ts` (adapters concrets)
 *   - `../oauth.dto.ts` (`OAuthProvider`, `OAUTH_PROVIDERS`)
 *   - `../../../../config/configuration.ts` (`AppConfiguration`,
 *     `web.publicUrl`)
 *   - `../../../../database/tenant-context.ts` (`TenantContext`)
 *   - `@nestjs/common`, `@nestjs/config`
 *
 * Ressources DB touchées : AUCUNE (le state est stocké en Redis, pas
 * en DB).
 *
 * Utilisé par :
 *   - `apps/api/src/features/auth/sessions/me.controller.ts`
 *     (endpoint `POST /v1/me/oauth/:provider/authorize` — alias
 *     `POST` au lieu de `GET` : la génération de state modifie
 *     l'état Redis, donc non-idempotent. GET serait incorrect
 *     sémantiquement).
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_identity_providers)
 */

import {
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import { OAUTH_PROVIDERS, type OAuthProvider } from '../oauth/oauth.dto';
import { OAuthStateService } from '../oauth/oauth-state.service';
import type { BaseOAuthProvider } from '../oauth/providers/base.provider';
import { AppleOAuthProvider } from '../oauth/providers/apple.provider';
import { FacebookOAuthProvider } from '../oauth/providers/facebook.provider';
import { GoogleOAuthProvider } from '../oauth/providers/google.provider';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Résultat du use-case — URL d'autorisation + state opaque.
 */
export interface OAuthAuthorizeResult {
  /**
   * URL complète d'autorisation du provider — à ouvrir via
   * `window.open(...)`. Contient `client_id`, `redirect_uri`, `scope`,
   * `state` pré-encodés.
   */
  authorizationUrl: string;
  /**
   * State opaque signé HMAC — à conserver et à renvoyer au
   * `POST /v1/auth/oauth/:provider/link` avec le `code`.
   */
  state: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class OAuthAuthorizeUseCase {
  private readonly logger = new Logger(OAuthAuthorizeUseCase.name);

  /**
   * Registre des providers — dispatch O(1) par nom.
   */
  private readonly providers: Record<OAuthProvider, BaseOAuthProvider>;

  constructor(
    private readonly config: ConfigService<AppConfiguration, true>,
    private readonly state: OAuthStateService,
    google: GoogleOAuthProvider,
    facebook: FacebookOAuthProvider,
    apple: AppleOAuthProvider,
  ) {
    this.providers = { google, facebook, apple };
  }

  /**
   * Génère l'URL d'autorisation OAuth + un state signé pour le flow
   * **link** (liaison d'un provider à un compte existant).
   *
   * @param ctx      Contexte tenant — `userId` DOIT être posé.
   * @param provider Nom canonique du provider (`google`|`facebook`|`apple`).
   * @returns `{ authorizationUrl, state }`.
   *
   * @throws UnauthorizedException (401, `auth.session_required`) si
   *         `ctx.userId` absent.
   * @throws NotFoundException (404, `oauth.provider_unknown`) si
   *         provider hors whitelist.
   * @throws NotFoundException (404, `oauth.provider_disabled`) si
   *         l'adapter n'est pas configuré (clientId/clientSecret
   *         manquants).
   */
  async execute(
    ctx: TenantContext,
    provider: OAuthProvider,
  ): Promise<OAuthAuthorizeResult> {
    // ── 1. Garde-fou session — le flow link exige l'authentification ─
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/unauthorized',
        title: 'Authentification requise',
        status: 401,
        detail:
          'La liaison d’un compte OAuth nécessite une session active. ' +
          'Reconnectez-vous puis réessayez.',
        code: 'auth.session_required',
      });
    }

    // ── 2. Garde-fou provider whitelist ───────────────────────────────
    if (!OAUTH_PROVIDERS.includes(provider)) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider OAuth inconnu',
        status: 404,
        detail: `Provider « ${provider} » non supporté.`,
        code: 'oauth.provider_unknown',
      });
    }

    // ── 3. Garde-fou provider enabled ─────────────────────────────────
    //    L'adapter throw 404 `oauth.provider_disabled` si
    //    `clientId`/`clientSecret` sont absents dans la config.
    const adapter = this.providers[provider];
    if (!adapter.isEnabled()) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Provider OAuth désactivé',
        status: 404,
        detail:
          `Le provider « ${provider} » n’est pas configuré sur cette ` +
          `instance. Utilisez un autre provider ou contactez le support.`,
        code: 'oauth.provider_disabled',
      });
    }

    // ── 4. Générer le state (flow='link' + userId + nonce Redis) ─────
    //    Le `buildState()` signe HMAC-SHA256 avec `oauth.stateSecret`
    //    et stocke un nonce one-time dans Redis avec TTL (5 min).
    //    Consommé atomiquement au `POST /link`.
    const state = await this.state.buildState({
      flow: 'link',
      userId: ctx.userId,
    });

    // ── 5. Construire le redirectUri (différent du login) ────────────
    //    Pour le link, le provider redirige la popup vers un **route
    //    handler frontend** qui postMessage à `window.opener`. Pour
    //    le login, le provider redirige directement vers le backend
    //    (`/v1/auth/oauth/:provider/callback`) qui gère tout.
    //
    //    ⚠️ Ces 2 URIs doivent être enregistrées SÉPARÉMENT dans la
    //    console Google/Facebook/Apple. Une URI non whitelistée →
    //    `redirect_uri_mismatch` retourné par le provider (UI d'erreur
    //    côté provider, pas côté backend).
    const webPublicUrl = this.config.get('web.publicUrl', { infer: true });
    const redirectUri = `${webPublicUrl}/api/auth/oauth/link/callback`;

    // ── 6. Construire l'URL d'autorisation ────────────────────────────
    //    L'adapter encode `client_id`, `redirect_uri`, `scope`,
    //    `state` et le `response_type=code` dans l'URL.
    const authorizationUrl = adapter.getAuthorizationUrl(state, redirectUri);

    this.logger.log(
      `OAuth authorize JSON (user=${ctx.userId}, provider=${provider})`,
    );

    // ── 7. Réponse ────────────────────────────────────────────────────
    return { authorizationUrl, state };
  }
}
