/**
 * Rôle : Contrôleur HTTP de la **façade OAuth 2.0** — expose les
 * **4 endpoints du flow `/v1/auth/oauth/*`** :
 *
 *    | Verbe  | Route                                       | Auth           | Description |
 *    |---|---|---|---|
 *    | `GET`    | `/v1/auth/oauth/:provider`                  | `@Public()`    | Initie le flow login — `302` OU `200` JSON selon `Accept` |
 *    | `GET`    | `/v1/auth/oauth/:provider/callback`         | `@Public()`    | Callback provider — pose cookie + `302` |
 *    | `POST`   | `/v1/auth/oauth/:provider/link`             | SessionGuard   | Lie un provider à un compte existant |
 *    | `DELETE` | `/v1/auth/oauth/:provider/unlink`           | SessionGuard   | Délie un provider |
 *
 * ⚠️ **Les endpoints `/v1/me/oauth/*` sont dans `MeController`** —
 *    `GET /v1/me/oauth/identities` et
 *    `POST /v1/me/oauth/:provider/authorize` vivent dans
 *    `sessions/me.controller.ts` (cohérence : préfixe `/me/*` →
 *    me.controller). Ce contrôleur ne gère QUE le flow `/v1/auth/oauth/*`.
 *
 * ⚠️ **2 endpoints `@Public()` — authorize + callback** :
 *      - `authorize` — l'utilisateur n'est PAS authentifié (il va
 *        consentir chez le provider, session créée au callback).
 *      - `callback` — retour du provider, session créée DANS le
 *        handler (cookie posé par le controller).
 *
 *    ⚠️ `link` / `unlink` exigent SessionGuard — pas de `@Public()`.
 *
 * ⚠️ **Content negotiation sur `authorize`** — `Accept: application/json`
 *    → `200` avec `{ authorizationUrl, state }` (SPA). Sinon → `302`
 *    vers le provider (browser).
 *
 * ⚠️ **Callback — 3 branches** (session / link_required / cancelled).
 *    Le token de session transite via `Set-Cookie` httpOnly UNIQUEMENT
 *    (jamais dans l'URL ni le body).
 *
 * ⚠️ **Cookie `guc_session`** — `httpOnly`, `secure` (prod),
 *    `sameSite: 'lax'`, `path: '/'`, `maxAge: (<ttl> + 7 jours)*1000`.
 *
 * Dépend de :
 *   - `./oauth.service.ts` (`authorize`, `callback`, `link`, `unlink`)
 *   - `./oauth.dto.ts` (DTOs Zod + OpenAPI)
 *   - `../../../common/decorators/public.decorator.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *   - `../../../config/configuration.ts`
 *   - `@nestjs/common`, `@nestjs/swagger`, `@nestjs/config`, `express`
 *
 * Ressources DB touchées : `user_identity_providers`, `users`,
 *   `user_sessions`, `user_consents`, `organizations`.
 *
 * Migrations d'origine :
 *   - `0002_identity`
 *   - `0011_row_level_security`
 *   - `0024_organization_marketplace`
 */

import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  ParseEnumPipe,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';

import { CurrentContext } from '../../../common/decorators/current-context.decorator';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { SESSION_REFRESH_GRACE_SECONDS } from '../../../auth/session-policy';
import type { AppConfiguration } from '../../../config/configuration';
import {
  OAuthAuthorizationQueryDto,
  OAuthAuthorizationQuerySchema,
  OAuthAuthorizationResponse,
  OAuthCallbackQueryDto,
  OAuthCallbackQuerySchema,
  OAuthErrorResponse,
  OAuthLinkBodySchema,
  OAuthLinkRequest,
  OAuthLinkResponse,
  OAUTH_PROVIDERS,
  OAuthUnlinkBodySchema,
  OAuthUnlinkRequest,
  OAuthUnlinkResponse,
  type OAuthAuthorizationQuery,
  type OAuthCallbackQuery,
  type OAuthLinkBody,
  type OAuthUnlinkBody,
  type OAuthProvider,
} from './oauth.dto';
import { OAuthService } from './oauth.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum `{ google, facebook, apple }` pour `ParseEnumPipe`.
 *
 * ⚠️ **Sync avec `OAUTH_PROVIDERS`** — si un provider est ajouté au
 *    DTO, il DOIT être ajouté ici aussi, sinon `ParseEnumPipe` le
 *    rejette 400 AVANT le handler.
 */
const OAuthProviderEnum: Record<OAuthProvider, OAuthProvider> = {
  google: 'google',
  facebook: 'facebook',
  apple: 'apple',
};

const DEVICE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur de la façade OAuth 2.0 — `/v1/auth/oauth/*` uniquement.
 *
 * ⚠️ **`@Controller()` SANS préfixe** — chaque méthode déclare son
 *    chemin complet (`auth/oauth/...`). Permet de garder les 4 routes
 *    sous le même contrôleur malgré un prefix commun `auth/oauth`.
 */
@ApiTags('auth/oauth')
@ApiCookieAuth('sessionCookie')
@Controller('auth/oauth')
export class OAuthController {
  private readonly logger = new Logger(OAuthController.name);

  private readonly cookieName: string;
  private readonly cookieSecure: boolean;
  private readonly cookieMaxAgeMs: number;
  private readonly successRedirectUri: string;
  private readonly webPublicUrl: string;

  constructor(
    private readonly svc: OAuthService,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.cookieName = config.get('session.cookieName', { infer: true });
    this.cookieSecure = config.get('session.cookieSecure', { infer: true });
    this.cookieMaxAgeMs =
      (config.get('session.ttlSeconds', { infer: true }) +
        SESSION_REFRESH_GRACE_SECONDS) *
      1000;
    this.successRedirectUri = config.get('oauth.successRedirectUri', {
      infer: true,
    });
    this.webPublicUrl = config.get('web.publicUrl', { infer: true });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT 1 — GET /v1/auth/oauth/:provider (authorize login)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Initie le flow OAuth **login** (utilisateur non authentifié).
   *
   * ⚠️ **`@Public()`** — l'utilisateur n'est pas encore connecté, la
   *    session sera créée au callback.
   *
   * ⚠️ **Content negotiation** : `Accept: application/json` → `200`
   *    JSON (SPA) ; sinon → `302` vers le provider (browser).
   *
   * ⚠️ **`?org=<slug>`** — login org-scoped, le slug est embarqué dans
   *    le state (résolu au callback, fallback silencieux si introuvable).
   */
  @Get(':provider')
  @Public()
  @ApiOperation({
    summary: 'Initie un flow OAuth (redirection provider)',
    description:
      'Redirige l’utilisateur vers le provider OAuth (Google, Facebook, ' +
      'Apple) avec un state CSRF signé HMAC + nonce Redis. Si le client ' +
      'envoie `Accept: application/json`, retourne `200` avec l’URL ' +
      'd’autorisation (SPA). Sinon, `302` vers le provider (browser). ' +
      'Query optionnelle `?org=<slug>` pour un login org-scoped.',
  })
  @ApiParam({
    name: 'provider',
    enum: OAUTH_PROVIDERS,
    example: 'google',
  })
  @ApiQuery({ type: OAuthAuthorizationQueryDto })
  @ApiHeader({
    name: 'X-Device-Id',
    required: false,
    description:
      'UUID opaque du navigateur transmis par le BFF. Il est lié au state ' +
      'côté serveur et ne constitue pas une preuve d’authentification.',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiResponse({
    status: 302,
    description: 'Redirection vers le provider (Location header)',
  })
  @ApiResponse({
    status: 200,
    type: OAuthAuthorizationResponse,
    description: 'URL d’autorisation + state (mode JSON — SPA)',
  })
  @ApiResponse({
    status: 404,
    type: OAuthErrorResponse,
    description: 'Provider inconnu ou désactivé',
  })
  @ApiResponse({
    status: 503,
    type: OAuthErrorResponse,
    description: 'OAuth globalement désactivé (`oauth.disabled`)',
  })
  async authorize(
    @CurrentContext() ctx: RequestContext,
    @Param('provider', new ParseEnumPipe(OAuthProviderEnum))
    provider: OAuthProvider,
    @Query(new ZodValidationPipe(OAuthAuthorizationQuerySchema))
    query: OAuthAuthorizationQuery,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const accept = req.headers.accept ?? '';
    const isJsonMode = accept.includes('application/json');

    // ⚠️ **`Cache-Control: no-store` posé AVANT** — la redirection
    //    d'erreur (ci-dessous) doit aussi être non-cacheable.
    res.setHeader('Cache-Control', 'no-store');

    try {
      const rawDeviceId = req.headers['x-device-id'];
      if (
        rawDeviceId !== undefined &&
        (typeof rawDeviceId !== 'string' ||
          !DEVICE_ID_PATTERN.test(rawDeviceId))
      ) {
        throw new BadRequestException({
          type: 'https://guc.cm/errors/auth-device-id-invalid',
          status: 400,
          code: 'auth.device_id_invalid',
        });
      }

      const result = await this.svc.authorize(
        ctx,
        provider,
        query,
        rawDeviceId ?? null,
      );

      if (isJsonMode) {
        res.status(HttpStatus.OK).json(result);
        return;
      }

      res.redirect(HttpStatus.FOUND, result.authorizationUrl);
    } catch (err) {
      // ── Mode JSON (SPA) → laisser propager au ProblemDetailsFilter ──
      if (isJsonMode) throw err;

      // ── Mode browser → REDIRECT vers le frontend ────────────────────
      //
      // ⚠️ **JAMAIS de JSON** — `window.location.href` afficherait le
      //    body brut. On redirige vers `/login?oauth_error=<code>`, la
      //    page login affiche la bannière correspondante.
      const code = this.mapOAuthErrorToCode(err);
      this.logger.warn(
        `[oauth/authorize] provider=${provider} → redirect erreur=${code}`,
        err instanceof Error ? err.message : err,
      );
      res.redirect(
        HttpStatus.FOUND,
        this.buildFrontendErrorRedirect(req, code, query.locale),
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT 2 — GET /v1/auth/oauth/:provider/callback
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Callback OAuth 2.0 — reçoit le retour du provider après consentement.
   *
   * ⚠️ **`@Public()`** — la session est créée DANS ce handler.
   *
   * ⚠️ **3 branches** : `session` (pose cookie + redirect success),
   *    `link_required` (redirect `/login?oauth_link=...`),
   *    `cancelled` (redirect `/login?oauth_cancelled=...`).
   *
   * ⚠️ **Aucun token dans l'URL** — `Set-Cookie` httpOnly uniquement.
   */
  @Get(':provider/callback')
  @Public()
  @ApiOperation({
    summary: 'Callback OAuth (retour provider)',
    description:
      'Reçoit le code d’autorisation (ou `access_denied`) du provider. ' +
      'Pose le cookie `guc_session` et redirige vers ' +
      '`oauth.successRedirectUri` si succès. Sinon redirige vers ' +
      '`/login?oauth_link=...` (compte existant, anti-takeover) ou ' +
      '`/login?oauth_cancelled=...` (refus utilisateur).',
  })
  @ApiParam({
    name: 'provider',
    enum: OAUTH_PROVIDERS,
    example: 'google',
  })
  @ApiQuery({ type: OAuthCallbackQueryDto })
  @ApiResponse({
    status: 302,
    description: 'Redirection finale (success / login)',
  })
  @ApiResponse({ status: 400, type: OAuthErrorResponse })
  @ApiResponse({ status: 403, type: OAuthErrorResponse })
  @ApiResponse({ status: 422, type: OAuthErrorResponse })
  @ApiResponse({ status: 502, type: OAuthErrorResponse })
  @ApiResponse({ status: 503, type: OAuthErrorResponse })
  async callback(
    @CurrentContext() ctx: RequestContext,
    @Param('provider', new ParseEnumPipe(OAuthProviderEnum))
    provider: OAuthProvider,
    @Query(new ZodValidationPipe(OAuthCallbackQuerySchema))
    query: OAuthCallbackQuery,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');

    let result: Awaited<ReturnType<typeof this.svc.callback>>;
    try {
      result = await this.svc.callback(ctx, provider, query, {
        ipAddress: req.ip ?? null,
        userAgent: req.headers['user-agent'] ?? null,
      });
    } catch (err) {
      // ⚠️ **Toujours rediriger** — le callback est une navigation
      //    browser (retour du provider). Un JSON brut serait affiché.
      const code = this.mapOAuthErrorToCode(err);
      this.logger.warn(
        `[oauth/callback] provider=${provider} → redirect erreur=${code}`,
        err instanceof Error ? err.message : err,
      );
      res.redirect(
        HttpStatus.FOUND,
        this.buildFrontendErrorRedirect(req, code),
      );
      return;
    }

    switch (result.kind) {
      case 'session': {
        res.cookie(this.cookieName, result.token, {
          httpOnly: true,
          secure: this.cookieSecure,
          sameSite: 'lax',
          maxAge: this.cookieMaxAgeMs,
          path: '/',
        });
        this.logger.log(
          `OAuth callback — session (provider=${provider}, ` +
            `user=${result.response.user.id})`,
        );
        res.redirect(HttpStatus.FOUND, this.successRedirectUri);
        return;
      }

      case 'link_required': {
        const target =
          `${this.webPublicUrl}/login` +
          `?oauth_link=${encodeURIComponent(provider)}` +
          `&email=${encodeURIComponent(result.maskedEmail)}`;
        this.logger.log(
          `OAuth callback — link_required (provider=${provider})`,
        );
        res.redirect(HttpStatus.FOUND, target);
        return;
      }

      case 'cancelled': {
        const target =
          `${this.webPublicUrl}/login` +
          `?oauth_cancelled=${encodeURIComponent(result.errorCode)}`;
        this.logger.log(
          `OAuth callback — cancelled (provider=${provider}, ` +
            `error=${result.errorCode})`,
        );
        res.redirect(HttpStatus.FOUND, target);
        return;
      }

      default: {
        const _exhaustive: never = result;
        throw new Error(
          `OAuth callback — branche non gérée : ${JSON.stringify(_exhaustive)}`,
        );
      }
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT 3 — POST /v1/auth/oauth/:provider/link
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Lie un provider OAuth à un compte existant.
   *
   * ⚠️ **Session requise** — SessionGuard.
   * ⚠️ **Anti-CSRF** — `state.userId === ctx.userId` vérifié par le
   *    use-case (`oauth.state_user_mismatch` sinon).
   */
  @Post(':provider/link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Lie un provider OAuth à un compte existant',
    description:
      'Finalise une liaison OAuth depuis les paramètres. Le frontend a ' +
      'fait sa propre OAuth dance (popup), POST `{ code, state }` pour ' +
      'rattacher le provider au compte authentifié. Anti-CSRF : ' +
      '`state.userId` doit matcher `ctx.userId`.',
  })
  @ApiParam({
    name: 'provider',
    enum: OAUTH_PROVIDERS,
    example: 'google',
  })
  @ApiBody({ type: OAuthLinkRequest })
  @ApiResponse({
    status: 200,
    type: OAuthLinkResponse,
    description: 'Provider lié',
  })
  @ApiResponse({ status: 400, type: OAuthErrorResponse })
  @ApiResponse({ status: 401, type: OAuthErrorResponse })
  @ApiResponse({ status: 403, type: OAuthErrorResponse })
  @ApiResponse({ status: 409, type: OAuthErrorResponse })
  @ApiResponse({ status: 502, type: OAuthErrorResponse })
  @ApiResponse({ status: 503, type: OAuthErrorResponse })
  async link(
    @CurrentContext() ctx: RequestContext,
    @Param('provider', new ParseEnumPipe(OAuthProviderEnum))
    provider: OAuthProvider,
    @Body(new ZodValidationPipe(OAuthLinkBodySchema))
    body: OAuthLinkBody,
  ): Promise<OAuthLinkResponse> {
    return this.svc.link(ctx, provider, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ENDPOINT 4 — DELETE /v1/auth/oauth/:provider/unlink
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Délie un provider OAuth du compte courant.
   *
   * ⚠️ **Session requise** — SessionGuard.
   * ⚠️ **Garde-fou `last_auth_method`** — refuse 422 si dernier moyen
   *    d'auth (OAuth-only + 1 lien).
   */
  @Delete(':provider/unlink')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Délie un provider OAuth du compte',
    description:
      'Retire le lien OAuth pour l’utilisateur courant. Refuse 422 si ' +
      'c’est le dernier moyen d’authentification (compte sans password). ' +
      'Retourne 404 si le lien n’existe pas.',
  })
  @ApiParam({
    name: 'provider',
    enum: OAUTH_PROVIDERS,
    example: 'google',
  })
  @ApiBody({ type: OAuthUnlinkRequest, required: false })
  @ApiResponse({
    status: 200,
    type: OAuthUnlinkResponse,
    description: 'Provider délié',
  })
  @ApiResponse({ status: 400, type: OAuthErrorResponse })
  @ApiResponse({ status: 401, type: OAuthErrorResponse })
  @ApiResponse({ status: 404, type: OAuthErrorResponse })
  @ApiResponse({ status: 422, type: OAuthErrorResponse })
  @ApiResponse({ status: 503, type: OAuthErrorResponse })
  async unlink(
    @CurrentContext() ctx: RequestContext,
    @Param('provider', new ParseEnumPipe(OAuthProviderEnum))
    provider: OAuthProvider,
    @Body(new ZodValidationPipe(OAuthUnlinkBodySchema))
    body: OAuthUnlinkBody,
  ): Promise<OAuthUnlinkResponse> {
    return this.svc.unlink(ctx, provider, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS PRIVÉS — mapping erreur OAuth + redirect frontend
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mappe une exception OAuth vers un code stable consommé par le
   * frontend (`?oauth_error=<code>`).
   *
   * ⚠️ **Doit matcher `OAUTH_ERROR_KEYS`** de
   *    `features/auth/flows/oauth-flow.tsx`. Un code inconnu côté
   *    frontend n'affiche AUCUN message (fail-silencieux).
   */
  private mapOAuthErrorToCode(err: unknown): string {
    if (err instanceof ConflictException) {
      const body = err.getResponse();
      if (
        typeof body === 'object' &&
        body !== null &&
        'code' in body &&
        body.code === 'auth.device_limit_reached'
      ) {
        return 'device_limit_reached';
      }
    }

    // ── 503 — OAuth globalement désactivé ou provider désactivé ────
    if (err instanceof ServiceUnavailableException) {
      const body = err.getResponse() as { code?: string };
      if (body.code === 'oauth.disabled') return 'oauth_disabled';
      return 'backend_error';
    }

    // ── 404 — provider inconnu / désactivé ─────────────────────────
    if (err instanceof NotFoundException) return 'provider_unknown';

    // ── 400 — query/state invalide (rare côté authorize) ───────────
    if (err instanceof BadRequestException) return 'unexpected';

    // ── Autre (5xx, network, etc.) ─────────────────────────────────
    return 'backend_error';
  }

  /**
   * Construit l'URL absolue de redirection frontend en cas d'erreur OAuth.
   *
   * Format : `<webPublicUrl>/<locale>/login?oauth_error=<code>`
   *
   * ⚠️ **Locale explicite prioritaire** — le frontend passe sa locale
   *    dans la query OAuth. `Accept-Language` reste le fallback des
   *    anciens clients, puis `fr`.
   */
  private buildFrontendErrorRedirect(
    req: Request,
    code: string,
    requestedLocale?: string,
  ): string {
    const locale = requestedLocale ?? this.resolveLocale(req);
    const base = this.webPublicUrl.replace(/\/+$/, ''); // trim trailing /
    return `${base}/${locale}/login?oauth_error=${encodeURIComponent(code)}`;
  }

  /**
   * Extrait la première locale frontend supportée depuis `Accept-Language`.
   *
   * ⚠️ **Fallback `fr`** — cohérent avec `routing.defaultLocale` de
   *    `next-intl`. Si l'utilisateur envoie `en-US,en;q=0.9`, retourne
   *    `en`. Si aucune locale reconnue, `fr`.
   */
  private resolveLocale(req: Request): string {
    const accept = req.headers['accept-language'];
    if (typeof accept !== 'string' || accept.length === 0) return 'fr';

    const SUPPORTED = new Set(['fr', 'en', 'es', 'pt', 'ar', 'sg']);
    const first = accept
      .split(',')
      .map((e) => e.trim().split(';')[0]?.split('-')[0]?.toLowerCase())
      .find((tag) => tag && SUPPORTED.has(tag));

    return first ?? 'fr';
  }
}
