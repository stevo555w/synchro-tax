/**
 * Rôle : Contrôleur d'agrégation des 6 flux d'authentification
 * publiques. Expose `/v1/auth/*` et délègue à des use-cases dédiés
 * (`./use-cases/`).
 *
 * ⚠️ **Routes couvertes** (9 endpoints) :
 *   - `POST /v1/auth/login`                          → LoginUseCase (retourne 200 + cookie OU 401 mfa_required + challengeToken)
 *   - `POST /v1/auth/register`                       → RegisterUseCase (201, ne pose PAS de cookie)  
 *   - `POST /v1/auth/logout`                         → LogoutUseCase (session requise, 200 + clearCookie)
 *   - `POST /v1/auth/verify`                         → VerifyUseCase (@Public, active le compte)
 *   - `POST /v1/auth/verify/link`                    → VerifyUseCase.executeLink (@Public, consomme le token signup)
 *   - `POST /v1/auth/verify/resend`                  → VerifyUseCase.executeResend (@Public, renvoie OTP signup)
 *   - `POST /v1/auth/password-reset/request`         → PasswordResetUseCase.executeRequest (anti-énum, toujours 200)
 *   - `POST /v1/auth/password-reset/resend-code`     → PasswordResetUseCase.executeResend (anti-énum, toujours 200)
 *   - `POST /v1/auth/password-reset/verify-code`     → PasswordResetUseCase.executeVerifyCode (code → resetToken)
 *   - `POST /v1/auth/password-reset/confirm`         → PasswordResetUseCase.executeConfirm (resetToken → nouveau mdp)
 *   - `POST /v1/auth/mfa/challenge`                  → MfaChallengeUseCase (challengeToken + code → cookie)  
 *
 * ⚠️ **Flow MFA 2 étapes** — `login` ne valide **jamais** de code TOTP :
 *    il émet un `challengeToken` (HMAC signé, TTL 5 min) dans le 401
 *    `auth.mfa_required`. Le client appelle ensuite
 *    `POST /v1/auth/mfa/challenge` avec ce token + `totpCode` OU
 *    `recoveryCode`. **Aucune re-validation du mot de passe**.
 *
 * ⚠️ **Routes NON couvertes ici** (contrôleurs dédiés, un par domaine
 *    self-service) :
 *   - `/v1/me/mfa/factors/*`        → `mfa-factors.controller.ts`
 *   - `/v1/me/mfa/recovery-codes/*` → `mfa-recovery-codes.controller.ts`
 *   - `/v1/me/devices/*`            → `devices.controller.ts`
 *   - `/v1/me/consents/*`           → `consents.controller.ts`
 *   - `/v1/me/sessions/*` + `/v1/me`→ `me.controller.ts`
 *   - `/v1/ussd/webhook`            → `ussd-sessions.controller.ts` (HMAC)
 *   - `/v1/platform/users/*`        → `users.controller.ts` (PlatformRoleGuard)
 *
 * Dépend de :
 *   - `./auth.dto.ts` (7 schémas Zod + 7 classes OpenAPI + 8 classes réponse)
 *   - `./use-cases/login.use-case.ts`
 *   - `./use-cases/register.use-case.ts`
 *   - `./use-cases/logout.use-case.ts`
 *   - `./use-cases/verify.use-case.ts`
 *   - `./use-cases/password-reset.use-case.ts`
 *   - `./use-cases/mfa-challenge.use-case.ts`
 *   - `../common/decorators/current-context.decorator.ts`
 *   - `../common/decorators/public.decorator.ts`
 *   - `../common/pipes/zod-validation.pipe.ts`
 *   - `../config/configuration.ts` (`session.cookieName`, `session.cookieSecure`, `session.ttlSeconds`)
 *
 * Ressources DB touchées : aucune directement — toutes déléguées aux
 * use-cases (`users`, `user_sessions`, `mfa_factors`,
 * `mfa_recovery_codes`, `verification_challenges`, `user_consents`).
 *
 * À respecter :
 *   - **`@Public()`** sur : `login`, `register`, `verify`,
 *     `password-reset/request`, `password-reset/confirm`,
 *     `mfa/challenge`. Sans ce décorateur, `SessionGuard` (global)
 *     rejette en 401 avant même d'atteindre le handler.
 *   - **`logout` n'est PAS `@Public()`** — SessionGuard doit avoir posé
 *     `ctx.userId` et `ctx.sessionId` sinon 401.
 *   - **Cookie de session** : après `login` (sans MFA) / `mfa/challenge`
 *     réussi, poser `Set-Cookie: <cookieName>=<token>; HttpOnly;
 *     Secure; SameSite=Lax; Max-Age=<ttl + grâce>; Path=/`. Le `token`
 *     n'apparaît JAMAIS dans le body — un XSS ne peut pas le lire.
 *   - **`clearCookie`** après `logout` réussi (le jeton est déjà
 *     révoqué côté serveur, on nettoie côté client).
 *   - **`mfa_required`** : `login` retourne 401 avec
 *     `code: 'auth.mfa_required'`, `requiresMfa: true` ET
 *     `challengeToken`. Le client appelle `mfa/challenge`.
 *   - **Anti-énumération `password-reset/request`** : retourne TOUJOURS
 *     `{ ok: true }` (200), que le compte existe ou non.
 *   - **`register` ne pose PAS de cookie** : le compte est
 *     `pending_verification`. Le client doit `verify` puis
 *     `login`.
 *   - **i18n** : les erreurs sont traduites via `ProblemDetailsFilter`
 *     (RFC 9457) avec les clés `errors.auth-*`.
 *   - **OpenAPI** : `@ApiBody({ type: XxxRequest })` et
 *     `@ApiResponse({ type: XxxResponse })` pointent vers les classes
 *     de `auth.dto.ts` — pas de schéma inline.
 *   - **Zod validation** : chaque body passe par
 *     `new ZodValidationPipe(XxxSchema)` — la source de vérité runtime
 *     reste `auth.dto.ts`.
 *
 * Migration d'origine : 0002_identity, 0019_channels_security
 */

import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  Param,
  SetMetadata,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBody,
  ApiCookieAuth,
  ApiExtraModels,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiParam,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ProblemDetailsResponse } from '../../common/openapi/problem-details.dto';
import { AuthLinkWatchService } from './auth-link-watch.service';
import {
  ALLOW_EXPIRED_SESSION_REFRESH_KEY,
  SESSION_REFRESH_GRACE_SECONDS,
} from '../../auth/session-policy';

import {
  CurrentContext,
  type RequestContext,
} from '../../common/decorators/current-context.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { AppConfiguration } from '../../config/configuration';
import type { TenantContext } from '../../database/tenant-context';

// DTOs — Zod (runtime) + classes (OpenAPI) + types inférés (use-cases)
import {
  // Schémas Zod
  LoginSchema,
  RegisterSchema,
  VerifySchema,
  PasswordResetRequestSchema,
  PasswordResetConfirmSchema,
  MfaChallengeSchema,
  PasswordResetVerifyCodeSchema,
  PasswordResetResendSchema,
  VerifyResendSchema,
  AuthVerificationLinkStatusSchema,
  CancelContactChangeSchema,
  VerifyContactChangeSchema,
  LogoutSchema,

  // Classes body (OpenAPI)
  LoginRequest,
  RegisterRequest,
  VerifyRequest,
  PasswordResetRequest,
  PasswordResetVerifyCodeRequest,
  PasswordResetConfirmRequest,
  PasswordResetResendRequest,
  VerifyResendRequest,
  MfaChallengeRequest,
  VerifyContactChangeRequest,
  CancelContactChangeRequest,
  LogoutRequest,
  // Classes réponse (OpenAPI)
  LoginResponse,
  LoginWithOrganizationResponse,
  RegisterForOrgResponse,
  MfaRequiredResponse,
  RegisterResponse,
  VerifyResponse,
  AuthVerificationLinkRequest,
  AuthVerificationLinkSchema,
  AuthVerificationLinkStatusRequest,
  AuthVerificationLinkStatusResponse,
  PasswordResetRequestResponse,
  PasswordResetVerifyCodeResponse,
  PasswordResetConfirmResponse,
  PasswordResetResendResponse,
  VerifyResendResponse,
  LogoutResponse,
  MfaChallengeResponse,
  RefreshSessionResponse,
  PendingVerificationResponse,
  VerifyContactChangeResponse,
  CancelContactChangeResponse,
  // Types inférés (signatures)
  type LoginBody,
  type RegisterBody,
  type VerifyBody,
  type AuthVerificationLinkBody,
  type AuthVerificationLinkStatusBody,
  type PasswordResetRequestBody,
  type PasswordResetConfirmBody,
  type PasswordResetResendBody,
  type VerifyResendBody,
  type MfaChallengeBody,
  type LogoutBody,
  type PasswordResetVerifyCodeBody,
  type CancelContactChangeBody,
  type VerifyContactChangeBody,
} from './auth.dto';

import { LoginUseCase } from './use-cases/login.use-case';
import { LogoutUseCase } from './use-cases/logout.use-case';
import { LoginByOrgUseCase } from './use-cases/login-by-org.use-case';
import { RegisterForOrgUseCase } from './use-cases/register-for-org.use-case';
import { MfaChallengeUseCase } from './use-cases/mfa-challenge.use-case';
import { PasswordResetUseCase } from './use-cases/password-reset.use-case';
import { PasswordResetRequestRateLimiter } from '../../auth/password-reset-request-rate-limiter.service';
import { RegisterUseCase } from './use-cases/register.use-case';
import { VerifyUseCase } from './use-cases/verify.use-case';
import { RefreshSessionUseCase } from './use-cases/refresh-session.use-case';
import { VerifyContactChangeUseCase } from './use-cases/verify-contact-change.use-case';
import { CancelContactChangeUseCase } from './use-cases/cancel-contact-change.use-case';

function getDeviceIdHeader(request: Request): string | null {
  const rawDeviceId = request.headers['x-device-id'];
  if (rawDeviceId === undefined) return null;

  const parsed = z.uuid().safeParse(rawDeviceId);
  if (!parsed.success) {
    throw new BadRequestException({
      type: 'https://guc.cm/errors/auth-device-id-invalid',
      status: 400,
      code: 'auth.device_id_invalid',
    });
  }

  return parsed.data;
}

/**
 * Contrôleur agrégateur `/v1/auth/*`.
 *
 * Chaque endpoint HTTP délègue à un use-case dédié :
 *   - orchestration métier = use-case
 *   - HTTP (cookies, IP, User-Agent) = controller
 *   - validation = Zod via `ZodValidationPipe`
 *   - OpenAPI = classes de `auth.dto.ts`
 */
@ApiTags('auth')
@ApiExtraModels(ProblemDetailsResponse)
@Controller('auth')
export class AuthController {
  private readonly cookieName: string;
  private readonly cookieSecure: boolean;
  private readonly sessionTtlSeconds: number;

  constructor(
    config: ConfigService<AppConfiguration, true>,
    private readonly login: LoginUseCase,
    private readonly register: RegisterUseCase,
    private readonly logout: LogoutUseCase,
    private readonly Verify: VerifyUseCase,
    private readonly passwordReset: PasswordResetUseCase,
    private readonly mfaChallenge: MfaChallengeUseCase,
    private readonly loginByOrg: LoginByOrgUseCase,
    private readonly registerForOrg: RegisterForOrgUseCase,
    private readonly refresh: RefreshSessionUseCase,
    private readonly verifyContactChange: VerifyContactChangeUseCase,
    private readonly cancelContactChange: CancelContactChangeUseCase,
    private readonly linkWatch: AuthLinkWatchService,
    private readonly passwordResetRateLimiter: PasswordResetRequestRateLimiter,
  ) {
    this.cookieName = config.get('session.cookieName', { infer: true });
    this.cookieSecure = config.get('session.cookieSecure', { infer: true });
    this.sessionTtlSeconds = config.get('session.ttlSeconds', { infer: true });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/login
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Connexion — email OU téléphone + mot de passe.
   *
   * **Succès (200)** : cookie de session posé + `{ user, session }`
   * (utilisateur sans TOTP enrôlé).
   *
   * **Cas MFA (401)** : si un TOTP est enrôlé, lève 401
   * `auth.mfa_required` avec `requiresMfa: true` **et `challengeToken`**
   * (HMAC signé, TTL 5 min). Le client doit appeler
   * `POST /v1/auth/mfa/challenge` avec ce token + code TOTP/recovery.
   * **Aucune session n'est créée à cette étape**, et le mot de passe
   * n'est PAS re-validé à l'étape 2.
   *
   * **Anti-énumération** : email inconnu et mot de passe faux renvoient
   * 401 `auth.invalid_credentials` identiques.
   *
   * **Lock-out** : 5 échecs mot de passe → 403 `auth.user_locked`
   * pendant 15 min.
   */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'X-Device-Id',
    required: false,
    description:
      'UUID opaque du navigateur, transmis par le BFF pour reconnaître ' +
      'les appareils web. Ne constitue pas une preuve d’authentification.',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOperation({
    summary: 'Connexion',
    description:
      'Email OU téléphone + mot de passe. Si un TOTP est enrôlé, ' +
      'retourne 401 `auth.mfa_required` + `challengeToken` (le client ' +
      'appelle `POST /v1/auth/mfa/challenge`). En cas de succès, pose ' +
      'un cookie httpOnly.',
  })
  @ApiBody({ type: LoginRequest })
  @ApiResponse({
    status: 200,
    type: LoginResponse,
    description: 'Connexion réussie — cookie httpOnly posé.',
  })
  @ApiResponse({
    status: 401,
    type: MfaRequiredResponse,
    description:
      'Identifiants invalides, mot de passe local indisponible pour un ' +
      'compte OAuth-only (`auth.password_login_unavailable`) OU second ' +
      'facteur requis (`requiresMfa: true` + `challengeToken`).',
  })
  @ApiResponse({
    status: 403,
    description:
      'Compte verrouillé (`auth.user_locked`) ou désactivé (`auth.user_disabled`).',
  })
  @ApiResponse({
    status: 403,
    type: PendingVerificationResponse,
    description:
      'Compte en attente de vérification (`auth.pending_verification`) — ' +
      'rediriger vers `/verify` avec les champs `email` / ' +
      '`phoneE164` / `resendAvailableAt`; `deliveryQueued` indique ' +
      'si le code attend encore son envoi et `deliveryFailed` si les ' +
      'tentatives automatiques ont échoué.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Limite de 10 appareils atteinte (`auth.device_limit_reached`). ' +
      'Connectez-vous depuis un appareil déjà connu pour en révoquer un.',
  })
  async loginEndpoint(
    @Body(new ZodValidationPipe(LoginSchema)) body: LoginBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    const result = await this.login.execute(ctx, {
      email: body.email,
      phoneE164: body.phoneE164,
      password: body.password,
      ipAddress: req.ip ?? null,
      userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
      deviceId: getDeviceIdHeader(req),
      ttlSeconds: this.sessionTtlSeconds,
    });

    res.cookie(this.cookieName, result.token, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax',
      maxAge: (this.sessionTtlSeconds + SESSION_REFRESH_GRACE_SECONDS) * 1000,
      path: '/',
    });

    return {
      user: result.user,
      session: result.session,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/register
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Inscription — crée un compte `pending_verification`.
   *
   * Enregistre les consentements (2 obligatoires) et met en file la
   * livraison du code par email/SMS. **Ne pose PAS de cookie** — le client doit
   * `verify` puis `login`.
   */
  @Public()
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Inscription',
    description:
      'Crée un compte en `pending_verification`, enregistre les 2 ' +
      'consentements obligatoires et met en file la livraison du code de vérification.',
  })
  @ApiBody({ type: RegisterRequest })
  @ApiResponse({
    status: 201,
    type: RegisterResponse,
    description:
      'Compte créé et demande de livraison du code enregistrée durablement.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Validation Zod (`errors[]`) ou aucun contact fourni (`auth.contact_required`).',
    content: {
      'application/problem+json': {
        schema: { $ref: getSchemaPath(ProblemDetailsResponse) },
      },
    },
  })
  @ApiResponse({
    status: 409,
    description:
      'Email (`auth.email_taken`) ou téléphone (`auth.phone_taken`) déjà pris.',
    content: {
      'application/problem+json': {
        schema: { $ref: getSchemaPath(ProblemDetailsResponse) },
      },
    },
  })
  @ApiResponse({
    status: 422,
    description:
      'Consentement manquant (`auth.consent_required`) ou mot de passe faible (`auth.password_weak`).',
    content: {
      'application/problem+json': {
        schema: { $ref: getSchemaPath(ProblemDetailsResponse) },
      },
    },
  })
  async registerEndpoint(
    @Body(new ZodValidationPipe(RegisterSchema)) body: RegisterBody,
  ): Promise<RegisterResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    const result = await this.register.execute(ctx, {
      fullName: body.fullName,
      email: body.email,
      phoneE164: body.phoneE164,
      password: body.password,
      locale: body.locale,
      acceptedConsents: body.acceptedConsents,
    });

    // RegisterUseCase a durablement enregistré les livraisons demandées.
    // Le worker envoie les codes hors du chemin HTTP; ils ne sont jamais
    // inclus dans la réponse.
    return {
      user: result.user,
      linkWatchIds: result.linkWatchIds,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/login/:slug
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Connexion contextualisée par slug d'organisation.
   *
   * Le client arrive depuis `<slug>.guc.cm/login` (sous-domaine résolu
   * par le proxy Next.js) ou `/fr/login/<slug>` (path-based). Ce
   * contrôleur appelle `LoginByOrgUseCase` qui :
   *   - résout l'org (public RLS) ;
   *   - login normal (email/téléphone + mdp) ;
   *   - **si TOTP enrôlé → 401 `auth.mfa_required` + `challengeToken`**
   *     (pas de session à cette étape) ;
   *   - sinon retourne `needsOnboarding` si ni staff ni client.
   *
   * ⚠️ **Limitation MFA + org context** — si MFA requis, la session
   *    créée par `/mfa/challenge` ne porte PAS `organizationId`
   *    actuellement (le challenge token ne le transporte pas). Fix V2
   *    recommandé.
   */
  @Public()
  @Post('login/:slug')
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'X-Device-Id',
    required: false,
    description:
      'UUID opaque du navigateur, transmis par le BFF pour reconnaître ' +
      'les appareils web. Ne constitue pas une preuve d’authentification.',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOperation({
    summary: 'Connexion depuis le landing d’une organisation',
    description:
      'Équivalent de `POST /v1/auth/login`, contextualisé par le slug. ' +
      'Si TOTP enrôlé → 401 `auth.mfa_required` + `challengeToken`. ' +
      'Retourne `needsOnboarding = true` si ni staff ni client.',
  })
  @ApiParam({ name: 'slug', example: 'acme-cm' })
  @ApiBody({ type: LoginRequest })
  @ApiResponse({
    status: 200,
    type: LoginWithOrganizationResponse,
    description: 'Connexion réussie — cookie httpOnly posé avec contexte org.',
  })
  @ApiResponse({
    status: 401,
    type: MfaRequiredResponse,
    description:
      'Identifiants invalides OU second facteur requis ' +
      '(`requiresMfa: true` + `challengeToken`).',
  })
  @ApiResponse({
    status: 404,
    description: 'Slug inconnu ou organisation non publiée.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Limite de 10 appareils atteinte (`auth.device_limit_reached`).',
  })
  async loginByOrgEndpoint(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(LoginSchema)) body: LoginBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginWithOrganizationResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };

    const result = await this.loginByOrg.execute(
      ctx,
      slug,
      body,
      {
        ipAddress: req.ip ?? null,
        userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
        deviceId: getDeviceIdHeader(req),
      },
      this.sessionTtlSeconds,
    );

    res.cookie(this.cookieName, result.token, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax',
      maxAge: (this.sessionTtlSeconds + SESSION_REFRESH_GRACE_SECONDS) * 1000,
      path: '/',
    });

    return result.response;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/register/:slug
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Inscription depuis le landing d'une organisation.
   *
   * Le client consent explicitement à devenir client de l'org. La
   * `business_party` est créée automatiquement. **Pas de cookie** —
   * le compte reste `pending_verification`.
   */
  @Public()
  @Post('register/:slug')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Inscription depuis le landing d’une organisation',
    description:
      'Crée un compte `pending_verification` et une `business_party` liée ' +
      'à l’organisation. Ne pose pas de cookie.',
  })
  @ApiParam({ name: 'slug', example: 'acme-cm' })
  @ApiBody({ type: RegisterRequest })
  @ApiResponse({
    status: 201,
    type: RegisterForOrgResponse,
    description:
      'Compte et business_party créés — demande de livraison du code enregistrée.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Validation Zod (`errors[]`) ou aucun contact fourni (`auth.contact_required`).',
    content: {
      'application/problem+json': {
        schema: { $ref: getSchemaPath(ProblemDetailsResponse) },
      },
    },
  })
  @ApiResponse({
    status: 404,
    description: 'Slug inconnu ou organisation non publiée.',
    content: {
      'application/problem+json': {
        schema: { $ref: getSchemaPath(ProblemDetailsResponse) },
      },
    },
  })
  @ApiResponse({
    status: 409,
    description: 'Email/téléphone déjà utilisé, ou party déjà existante.',
    content: {
      'application/problem+json': {
        schema: { $ref: getSchemaPath(ProblemDetailsResponse) },
      },
    },
  })
  @ApiResponse({
    status: 422,
    description:
      'Consentement manquant (`auth.consent_required`) ou mot de passe faible (`auth.password_weak`).',
    content: {
      'application/problem+json': {
        schema: { $ref: getSchemaPath(ProblemDetailsResponse) },
      },
    },
  })
  async registerForOrgEndpoint(
    @Param('slug') slug: string,
    @Body(new ZodValidationPipe(RegisterSchema)) body: RegisterBody,
  ): Promise<RegisterForOrgResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    return this.registerForOrg.execute(ctx, slug, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/logout
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Déconnexion — révoque la session courante et supprime le cookie.
   *
   * **Session requise** (pas de `@Public()`) — `SessionGuard` a déjà
   * posé `ctx.userId` et `ctx.sessionId`. **Idempotent** :
   * `revoked: false` si la session était déjà révoquée. Toujours 200.
   */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('sessionCookie')
  @ApiOperation({
    summary: 'Déconnexion',
    description:
      'Révoque la session courante et supprime le cookie. Idempotent — ' +
      'toujours 200, même si la session était déjà révoquée.',
  })
  @ApiBody({ type: LogoutRequest, required: false })
  @ApiResponse({
    status: 200,
    type: LogoutResponse,
    description: 'Session révoquée (ou déjà révoquée).',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  async logoutEndpoint(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(LogoutSchema)) body: LogoutBody,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LogoutResponse> {
    const result = await this.logout.execute(ctx, {
      sessionId: ctx.sessionId ?? '',
      reason: body.reason,
    });
    res.clearCookie(this.cookieName, { path: '/' });
    return result;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/verify
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Vérification de contact (email OU téléphone) après inscription.
   *
   * Consomme le challenge `signup` et active le compte si
   * `pending_verification`. **Ne crée PAS de session** — le client doit
   * `login` après. **Anti-énumération** : un email/téléphone inconnu
   * renvoie la même erreur `auth.challenge_invalid` qu'un code faux.
   */
  @Public()
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Vérifier un code de contact',
    description:
      'Consomme le challenge `signup` (ou `contact_change`) et active ' +
      'le compte si `pending_verification`. Ne crée pas de session.',
  })
  @ApiBody({ type: VerifyRequest })
  @ApiResponse({
    status: 200,
    type: VerifyResponse,
    description: 'Contact vérifié — compte activé si nécessaire.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Code invalide/expiré (`auth.challenge_invalid`), trop de ' +
      'tentatives (`auth.challenge_attempts_exceeded`) ou mauvais purpose ' +
      '(`auth.challenge_wrong_purpose`).',
  })
  async VerifyEndpoint(
    @Body(new ZodValidationPipe(VerifySchema)) body: VerifyBody,
  ): Promise<VerifyResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    return this.Verify.execute(ctx, {
      email: body.email,
      phoneE164: body.phoneE164,
      code: body.code,
    });
  }

  @Public()
  @Post('verify/link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Vérifier un compte avec un lien signé',
    description:
      'Consomme un jeton HMAC lié au challenge signup actif. Le code OTP ne figure pas dans l’URL.',
  })
  @ApiBody({ type: AuthVerificationLinkRequest })
  @ApiResponse({ status: 200, type: VerifyResponse })
  @ApiResponse({
    status: 400,
    description: 'Lien invalide, expiré ou déjà utilisé.',
  })
  async VerifyLinkEndpoint(
    @Body(new ZodValidationPipe(AuthVerificationLinkSchema))
    body: AuthVerificationLinkBody,
  ): Promise<VerifyResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    return this.Verify.executeLink(ctx, body.token);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/verify/resend
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Renvoie un nouveau code OTP `signup` (ou `contact_change`) sans
   * refaire l'inscription complète.
   *
   * **Anti-énumération PARTIELLE** — retourne 404
   * `auth.no_active_challenge` si aucun challenge actif n'existe pour
   * ce contact. Intentionnel : le user est déjà en train de vérifier
   * SON contact (il vient de s'inscrire), donc l'existence du compte
   * est déjà connue par lui. Un attaquant apprend la même chose via
   * `POST /register` (409 `auth.email_taken`).
   *
   * ⚠️ **Cooldown 60 s** — 429 `auth.resend_too_early` si trop tôt.
   *    Le frontend affiche le compteur avant d'appeler.
   *
   * ⚠️ **Ancien challenge invalidé** — le nouveau code mis en file pour
   *    email/SMS remplace l'ancien. Si l'utilisateur avait tapé le
   *    bon code mais n'avait pas encore validé, il doit utiliser le
   *    nouveau.
   */
  @Public()
  @Post('verify/resend')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renvoyer un code de vérification de contact',
    description:
      'Redemande un nouveau code OTP `signup` / `contact_change` pour ' +
      'un contact déjà en attente de vérification. Utilise le même ' +
      'endpoint que `POST /v1/auth/verify` mais SANS le code. ' +
      'Rate-limited : 429 `auth.resend_too_early` si trop tôt. ' +
      'Ancien challenge invalidé — seul le nouveau code est valide.',
  })
  @ApiBody({ type: VerifyResendRequest })
  @ApiResponse({
    status: 200,
    type: VerifyResendResponse,
    description:
      'Demande de livraison du nouveau code enregistrée — ' +
      '`resendAvailableAt` (ISO 8601) pour ' +
      'piloter le countdown du bouton « Renvoyer ».',
  })
  @ApiResponse({
    status: 400,
    description: 'XOR `email` / `phoneE164` non respecté (validation Zod).',
  })
  @ApiResponse({
    status: 404,
    description:
      'Compte inconnu OU aucun challenge actif `signup`/`contact_change` ' +
      'pour ce contact (`auth.no_active_challenge`). Le user doit ' +
      'refaire `/register`.',
  })
  @ApiResponse({
    status: 429,
    description:
      'Un renvoi a eu lieu il y a moins de 60 s (`auth.resend_too_early`).',
  })
  async VerifyResendEndpoint(
    @Body(new ZodValidationPipe(VerifyResendSchema))
    body: VerifyResendBody,
  ): Promise<VerifyResendResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    return this.Verify.executeResend(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/password-reset/request
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Demande de reset — met en file un code à 6 chiffres si le compte existe.
   *
   * **Anti-énumération stricte** : retourne la même réponse `{ ok: true }`
   * (200) pour les contacts inconnus et éligibles. Après cinq demandes
   * par contact en dix minutes, le rate-limit répond 429 pendant dix minutes.
   */
  @Public()
  @Post('password-reset/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Demander un reset de mot de passe',
    description:
      'Met en file un code si le compte peut réinitialiser son mot de passe. ' +
      'Un compte en attente reçoit d’abord un code de vérification de contact. ' +
      'Le champ nextStep guide la suite du parcours. Les comptes sans mot de passe ' +
      'retournent 401 auth.password_login_unavailable.',
  })
  @ApiBody({ type: PasswordResetRequest })
  @ApiResponse({
    status: 200,
    type: PasswordResetRequestResponse,
    description:
      'Réponse uniforme avec dates indicatives et étape suivante. Un compte en attente reçoit un code de vérification de contact avant le reset.',
  })
  @ApiResponse({
    status: 401,
    description:
      'Le compte e-mail ne prend pas en charge la connexion par mot de passe (`auth.password_login_unavailable`).',
  })
  @ApiResponse({
    status: 429,
    description:
      'Cinq demandes de code atteintes ; réessayez après le délai indiqué.',
  })
  async passwordResetRequestEndpoint(
    @Body(new ZodValidationPipe(PasswordResetRequestSchema))
    body: PasswordResetRequestBody,
  ): Promise<PasswordResetRequestResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    await this.passwordResetRateLimiter.assertAllowed(body);
    return this.passwordReset.executeRequest(ctx, {
      email: body.email,
      phoneE164: body.phoneE164,
    });
  }

  /**
   * État de validation d'un lien demandé sur un autre appareil.
   *
   * L'identifiant est aléatoire et limité à un booléen; les identifiants
   * inconnus et connus non vérifiés ont exactement la même réponse.
   */
  @Public()
  @Post('verification-link/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consulter la validation d’un lien sur un autre appareil',
    description:
      'Retourne uniquement un booléen pour le watchId opaque émis avec la demande de code. Ne révèle aucun détail de compte.',
  })
  @ApiBody({ type: AuthVerificationLinkStatusRequest })
  @ApiResponse({ status: 200, type: AuthVerificationLinkStatusResponse })
  async verificationLinkStatusEndpoint(
    @Body(new ZodValidationPipe(AuthVerificationLinkStatusSchema))
    body: AuthVerificationLinkStatusBody,
  ): Promise<AuthVerificationLinkStatusResponse> {
    return { verified: await this.linkWatch.isVerified(body.watchId) };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/password-reset/resend-code
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Renvoie un nouveau code OTP sans refaire l'étape 1
   * (`/password-reset/request`). Le code sert à vérifier le contact
   * pour un compte en attente, ou à réinitialiser le mot de passe si
   * le compte est actif et le contact vérifié.
   *
   * **Anti-énumération STRICTE** — retourne TOUJOURS
   * `{ ok: true, challengeExpiresAt, resendAvailableAt }` (200), que le compte existe ou
   * non ET qu'un challenge actif existe ou non. Après cinq demandes par
   * contact en dix minutes, répond 429 pendant dix minutes. Cohérent avec
   * `POST /password-reset/request` (même philosophie).
   *
   * ⚠️ **Le client NE DOIT PAS afficher « Code envoyé »** —
   *    sous-entendrait que le compte existe. Afficher « Si un compte
   *    existe… » (même message que l'étape 1).
   *
   * ⚠️ **Cooldown 60 s silencieux** — si le délai n'est pas écoulé,
   *    aucune nouvelle émission n'a lieu, mais la réponse reste
   *    identique afin de ne pas révéler l'existence du compte.
   *
   * ⚠️ **Ancien challenge invalidé** — le nouveau code mis en file pour
   *    email/SMS remplace l'ancien.
   */
  @Public()
  @Post('password-reset/resend-code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Renvoyer un code de reset de mot de passe',
    description:
      'Étape 1bis du flow password-reset. Redemande un nouveau code ' +
      'OTP pour vérifier un compte en attente ou réinitialiser le mot de passe d’un compte actif. ' +
      '**Anti-énumération stricte** : 200 même si le compte est ' +
      'inconnu ou qu’aucun challenge actif n’existe. Le cooldown de ' +
      '60 s est silencieux. Ancien challenge ' +
      'invalidé — seul le nouveau code est valide.',
  })
  @ApiBody({ type: PasswordResetResendRequest })
  @ApiResponse({
    status: 200,
    type: PasswordResetResendResponse,
    description:
      'Réponse uniforme avec les échéances indicatives du code et du cooldown. Une demande de livraison est enregistrée uniquement si le ' +
      'compte est éligible et le cooldown écoulé. `resendAvailableAt` ' +
      '(ISO 8601) pilote le countdown ' +
      'du bouton « Renvoyer ».',
  })
  @ApiResponse({
    status: 400,
    description: 'XOR `email` / `phoneE164` non respecté (validation Zod).',
  })
  @ApiResponse({
    status: 429,
    description:
      'Cinq demandes de code atteintes ; réessayez après le délai indiqué.',
  })
  async passwordResetResendEndpoint(
    @Body(new ZodValidationPipe(PasswordResetResendSchema))
    body: PasswordResetResendBody,
  ): Promise<PasswordResetResendResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    await this.passwordResetRateLimiter.assertAllowed(body);
    return this.passwordReset.executeResend(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/password-reset/confirm
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Confirmation de reset — vérifie le `resetToken` (étape 2) et
   * applique le nouveau mot de passe. Révoque TOUTES les sessions.
   *
   * ⚠️ **Plus de `code` ici** — le code a été consommé à l'étape 2
   *    (`/password-reset/verify-code`). Le `resetToken` (HMAC, TTL
   *    10 min) est le seul billet d'entrée.
   */
  @Public()
  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirmer un reset de mot de passe',
    description:
      'Étape 3 du flow password-reset (3 étapes). Vérifie le ' +
      '`resetToken` retourné par `/password-reset/verify-code`, ' +
      'applique la politique sur le nouveau mot de passe, hashe, ' +
      'et révoque toutes les sessions de l’utilisateur.',
  })
  @ApiBody({ type: PasswordResetConfirmRequest })
  @ApiResponse({
    status: 200,
    type: PasswordResetConfirmResponse,
    description: 'Mot de passe mis à jour, sessions révoquées.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Reset token invalide/expiré (`auth.reset_token_invalid`) ou ' +
      'mot de passe faible (`auth.password_weak`).',
  })
  async passwordResetConfirmEndpoint(
    @Body(new ZodValidationPipe(PasswordResetConfirmSchema))
    body: PasswordResetConfirmBody,
  ): Promise<PasswordResetConfirmResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    await this.passwordReset.executeConfirm(ctx, body); // ← passe `body` direct
    return { ok: true };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/password-reset/verify-code  ← NOUVEAU
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * **Étape 2 du flow password-reset** — vérifie le code à 6 chiffres
   * reçu à l'étape 1 et retourne un `resetToken` à utiliser à l'étape 3
   * (`POST /v1/auth/password-reset/confirm`).
   *
   * **Ne touche PAS au mot de passe** — la modification est l'affaire
   * de l'étape 3. Cette séparation permet à l'utilisateur de découvrir
   * une erreur de code AVANT de saisir un nouveau mot de passe.
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un 2ᵉ appel avec le même code
   *    échoue (`auth.challenge_invalid`). Le client DOIT conserver le
   *    `resetToken` retourné et le transmettre à l'étape 3.
   *
   * ⚠️ **Anti-énumération stricte** — compte inconnu, code faux,
   *    challenge expiré, challenge consommé → tous
   *    `400 auth.challenge_invalid`. Ne PAS révéler l'existence du
   *    compte.
   */
  @Public()
  @Post('password-reset/verify-code')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Vérifier un code de reset de mot de passe',
    description:
      'Étape 2 du flow password-reset (3 étapes). Vérifie le code à ' +
      '6 chiffres et retourne un `resetToken` (HMAC signé, TTL 10 min) ' +
      'à utiliser dans `POST /v1/auth/password-reset/confirm`. ' +
      '**Ne modifie PAS le mot de passe.** Anti-énumération stricte : ' +
      'compte inconnu et code faux renvoient la même erreur.',
  })
  @ApiBody({ type: PasswordResetVerifyCodeRequest })
  @ApiResponse({
    status: 200,
    type: PasswordResetVerifyCodeResponse,
    description: 'Code valide — `resetToken` émis (à transmettre à l’étape 3).',
  })
  @ApiResponse({
    status: 400,
    description:
      'Code invalide/expiré/compte inconnu (`auth.challenge_invalid`) ' +
      'ou trop de tentatives (`auth.challenge_attempts_exceeded`).',
  })
  async passwordResetVerifyCodeEndpoint(
    @Body(new ZodValidationPipe(PasswordResetVerifyCodeSchema))
    body: PasswordResetVerifyCodeBody,
  ): Promise<PasswordResetVerifyCodeResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    return this.passwordReset.executeVerifyCode(ctx, body);
  }

  @Public()
  @Post('password-reset/verify-link')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Valider un lien de réinitialisation signé',
    description:
      'Consomme le challenge password_reset lié au jeton et retourne le resetToken de l’étape finale.',
  })
  @ApiBody({ type: AuthVerificationLinkRequest })
  @ApiResponse({ status: 200, type: PasswordResetVerifyCodeResponse })
  @ApiResponse({
    status: 400,
    description: 'Lien invalide, expiré ou déjà utilisé.',
  })
  async passwordResetVerifyLinkEndpoint(
    @Body(new ZodValidationPipe(AuthVerificationLinkSchema))
    body: AuthVerificationLinkBody,
  ): Promise<PasswordResetVerifyCodeResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    return this.passwordReset.executeVerifyLink(ctx, body.token);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CONTACT CHANGE — flow public (clic depuis le mail)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * **Étape 2 (Mode B)** — vérifie le `changeToken` cliqué depuis le
   * mail de vérification. **`@Public()` — pas de session requise.**
   *
   * **Cas d'usage** — l'utilisateur reçoit un mail de vérification
   * sur son NOUVEAU contact (`email-change-verify` si email, SMS si
   * téléphone). Il clique le lien `{{verifyUrl}}` du mail, qui pointe
   * sur une page frontend `/{locale}/me/security/{email|phone}/verify?token=…`.
   * La page frontend appelle CET endpoint avec le token.
   *
   * **Séquence backend** :
   *   1. Vérifie le `changeToken` HMAC (TTL 15 min — aligné sur le
   *      challenge).
   *   2. Consomme le challenge de manière atomique
   *      (`challenges.consumeIfActive()` — race-safe).
   *   3. Charge `channel` + `target` du challenge consommé.
   *   4. UPDATE `users.email` / `users.phone_e164`.
   *   5. Révoque **TOUTES** les sessions (`revokeAllForUser`) — le
   *      device qui clique n'est PAS authentifié, toutes les sessions
   *      sont suspectes. Le user devra re-login.
   *   6. Envoie un mail de confirmation à l'ancien contact (best-effort).
   *   7. Retourne `{ ok, channel, newValue, changedAt }`.
   *
   * ⚠️ **Pourquoi `@Public()` ?** — le user peut cliquer depuis un
   *    téléphone où il n'est pas connecté (lecteur mail mobile), un
   *    ordinateur partagé, ou l'appareil d'un proche. Le token HMAC
   *    signé (TTL 15 min, `purpose='contact_change_verify'`) est la
   *    preuve d'identité. Aucune session requise.
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un rejeu du même token échoue
   *    avec `auth.challenge_invalid` (le challenge est `consumed_at
   *    IS NOT NULL`). Le user doit refaire une demande
   *    (`/me/contact-change/request`).
   *
   * ⚠️ **Révocation TOTALE des sessions** (contrairement au Mode A
   *    qui préserve la session courante) — cohérent : en Mode B le
   *    user n'est pas authentifié sur ce device, donc la "session
   *    courante" à préserver n'existe pas. Toutes les sessions sont
   *    suspectes (compromission potentielle).
   *
   * ⚠️ **Anti-énumération** — toutes les erreurs de token (invalide,
   *    expiré, purpose incorrect) renvoient `auth.change_token_invalid`.
   *    Toutes les erreurs de challenge (consommé, expiré, mismatch
   *    channel) renvoient `auth.challenge_invalid`. Pas de fuite.
   */
  @Post('contact-change/verify')
  @Public()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Vérifier le token de changement de contact (mode public)',
    description:
      'Étape 2 du flow de changement de contact — mode token (clic ' +
      'depuis le mail). Vérifie le `changeToken` HMAC reçu dans le ' +
      'lien `{{verifyUrl}}`, consomme le challenge, applique le ' +
      'changement ET révoque TOUTES les sessions de l’utilisateur. ' +
      'Endpoint `@Public()` — aucune session requise (le token est la ' +
      'preuve d’identité). Pour le mode saisie manuelle du code, voir ' +
      '`POST /v1/me/contact-change/verify`.',
  })
  @ApiBody({ type: VerifyContactChangeRequest })
  @ApiResponse({
    status: 200,
    type: VerifyContactChangeResponse,
    description:
      'Changement appliqué, toutes les sessions révoquées, mail de ' +
      'confirmation envoyé à l’ancien contact (best-effort).',
  })
  @ApiResponse({
    status: 400,
    description:
      '`auth.change_token_invalid` (token invalide / expiré / purpose ' +
      'incorrect) · `auth.challenge_invalid` (challenge consommé / ' +
      'expiré / mismatch channel) · `auth.contact_value_missing` ' +
      '(body incohérent — `code` et `changeToken` envoyés ensemble).',
  })
  async contactChangeVerifyByTokenEndpoint(
    @Body(new ZodValidationPipe(VerifyContactChangeSchema))
    body: VerifyContactChangeBody,
  ): Promise<VerifyContactChangeResponse> {
    return this.verifyContactChange.verifyWithToken(body);
  }

  /**
   * **Annulation** d'un changement de contact en attente — clic sur
   * le lien `{{cancelUrl}}` du mail de notification à l'ANCIEN
   * contact. **`@Public()` — pas de session requise.**
   *
   * **Cas d'usage** — l'utilisateur légitime reçoit un mail
   * (`email-change-notify` / `phone-change-notify`) sur son ANCIEN
   * email, disant « un changement est en cours ». Il clique « Annuler
   * le changement » pour bloquer une tentative d'attaque (session
   * volée, malware, XSS).
   *
   * **Séquence backend** :
   *   1. Vérifie le `cancelToken` HMAC (TTL 24 h — plus long que le
   *      change token car le user peut ouvrir le mail tard).
   *   2. Consomme le challenge de manière atomique
   *      (`challenges.consumeIfActive()` — race-safe).
   *   3. Si challenge déjà consommé/expiré/inexistant →
   *      `{ cancelled: false }` (idempotent, pas d'erreur).
   *   4. Sinon → `{ cancelled: true }`.
   *
   * ⚠️ **Idempotence stricte** — rejeu du même token OU clic après
   *    expiration renvoie `cancelled: false` (200 OK). L'utilisateur
   *    ne doit PAS voir d'erreur pour une annulation déjà effective
   *    ou une fenêtre expirée.
   *
   * ⚠️ **Race-safe** — UPDATE atomique
   *    (`WHERE consumed_at IS NULL AND expires_at > now()`). Un
   *    concurrent `cancel` + `verify` → un seul réussit. Si `verify`
   *    gagne, l'utilisateur voit `cancelled: false` (change effectué
   *    — qu'il peut contester via support). Si `cancel` gagne, le
   *    `verify` ultérieur échouera avec `auth.challenge_invalid`.
   *
   * ⚠️ **GET vs POST** — le lien dans l'email est un `GET` (page de
   *    confirmation frontend `/{locale}/contact-change/cancel?token=…`).
   *    L'annulation RÉELLE est ce `POST` — pour éviter que les
   *    prefetchers email (Gmail, Outlook) ne déclenchent
   *    l'annulation sur simple ouverture du mail. Le frontend :
   *      1. `GET` → page de confirmation avec bouton.
   *      2. Clic → `POST` (cet endpoint).
   *      3. Succès → page « Changement annulé ».
   *
   * ⚠️ **Pas de notification post-annulation** — le user qui vient
   *    d'annuler SAIT qu'il a annulé (page de confirmation). Un mail
   *    supplémentaire serait du bruit. V2 possible : notifier le
   *    DEMANDEUR (attaquant présumé) — non implémenté V1.
   */
  @Post('contact-change/cancel')
  @Public()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Annuler un changement de contact en attente (mode public)',
    description:
      'Annule un changement de contact en attente identifié par le ' +
      '`cancelToken` HMAC reçu dans le lien `{{cancelUrl}}` du mail de ' +
      'notification à l’ancien contact. **Idempotent** — un rejeu ou ' +
      'un clic après expiration renvoie `cancelled: false` (pas ' +
      'd’erreur). Endpoint `@Public()` — aucune session requise ' +
      '(le token signé, TTL 24 h, est la preuve).',
  })
  @ApiBody({ type: CancelContactChangeRequest })
  @ApiResponse({
    status: 200,
    type: CancelContactChangeResponse,
    description:
      '`cancelled: true` si un changement en attente a été annulé, ' +
      '`cancelled: false` si aucun changement n’était en attente ' +
      '(déjà confirmé, déjà annulé, ou expiré — idempotent).',
  })
  @ApiResponse({
    status: 400,
    description:
      '`auth.cancel_token_invalid` (token invalide / expiré / purpose ' +
      'incorrect). **Seul cas d’erreur** — tous les autres cas ' +
      'renvoient 200 (idempotent).',
  })
  async contactChangeCancelEndpoint(
    @Body(new ZodValidationPipe(CancelContactChangeSchema))
    body: CancelContactChangeBody,
  ): Promise<CancelContactChangeResponse> {
    return this.cancelContactChange.execute(body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/mfa/challenge
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Second facteur (TOTP OU recovery code) — étape 2 du flow MFA.
   *
   * Consomme le **`challengeToken`** reçu dans le 401 `auth.mfa_required`
   * (émis par `LoginUseCase`), vérifie le code TOTP/recovery, et crée la
   * session. **Aucune re-validation du mot de passe** — le challenge
   * token prouve que l'étape 1 a réussi.
   *
   * Un seul de `totpCode` / `recoveryCode` — refus 400 sinon (Zod
   * `refine`).
   */
  @Public()
  @Post('mfa/challenge')
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'X-Device-Id',
    required: false,
    description:
      'UUID opaque du navigateur, transmis par le BFF pour reconnaître ' +
      'les appareils web. Ne constitue pas une preuve d’authentification.',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiOperation({
    summary: 'Second facteur (TOTP ou recovery code)',
    description:
      'Consomme le `challengeToken` du 401 `auth.mfa_required`, vérifie ' +
      'le code TOTP/recovery, pose le cookie de session.',
  })
  @ApiBody({ type: MfaChallengeRequest })
  @ApiResponse({
    status: 200,
    type: MfaChallengeResponse,
    description: 'Second facteur validé — cookie httpOnly posé.',
  })
  @ApiResponse({
    status: 400,
    description: 'Ni `totpCode` ni `recoveryCode` fourni.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Limite de 10 appareils atteinte (`auth.device_limit_reached`). ' +
      'Connectez-vous depuis un appareil déjà connu pour en révoquer un.',
  })
  @ApiResponse({
    status: 401,
    description:
      'Challenge token invalide/expiré (`auth.mfa_challenge_invalid`, ' +
      '`auth.mfa_challenge_expired`) OU code MFA invalide ' +
      '(`auth.mfa_invalid`).',
  })
  async mfaChallengeEndpoint(
    @Body(new ZodValidationPipe(MfaChallengeSchema)) body: MfaChallengeBody,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<MfaChallengeResponse> {
    const ctx: TenantContext = { userId: null, organizationIds: [] };
    const result = await this.mfaChallenge.execute(ctx, {
      challengeToken: body.challengeToken,
      totpCode: body.totpCode,
      recoveryCode: body.recoveryCode,
      ipAddress: req.ip ?? null,
      userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
      deviceId: getDeviceIdHeader(req),
      ttlSeconds: this.sessionTtlSeconds,
    });

    res.cookie(this.cookieName, result.token, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax',
      maxAge: (this.sessionTtlSeconds + SESSION_REFRESH_GRACE_SECONDS) * 1000,
      path: '/',
    });

    return { session: result.session };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/auth/refresh
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Rafraîchit la session courante — rotation du token + extension
   * du TTL.
   *
   * **Session requise** (pas de `@Public()`) — `SessionGuard` valide le
   * cookie, y compris pendant la fenêtre de grâce de 7 jours, et pose
   * `ctx.userId` + `ctx.sessionId`. Les sessions révoquées restent refusées.
   *
   * ⚠️ **Rotation du token** — l'ancien `guc_session` devient invalide.
   *    Le client DOIT utiliser le nouveau cookie (retourné dans
   *    `Set-Cookie`). Côté navigateur c'est transparent (le navigateur
   *    applique le `Set-Cookie` automatiquement).
   *
   * ⚠️ **Multi-onglets** — orchestrer côté client via
   *    `use-refresh.ts` (leader-election via `localStorage` +
   *    `BroadcastChannel`) pour éviter que plusieurs onglets tentent
   *    de refresh en parallèle (le second échouerait avec l'ancien
   *    token déjà invalidé).
   *
   * ⚠️ **Idempotence NON garantie** — 2 refresh consécutifs avec le
   *    MÊME cookie : le 2ᵉ échoue (token déjà tourné). Le client doit
   *    n'appeler `refresh` qu'UNE fois par cycle.
   */
  @Post('refresh')
  @SetMetadata(ALLOW_EXPIRED_SESSION_REFRESH_KEY, true)
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('sessionCookie')
  @ApiOperation({
    summary: 'Rafraîchir la session',
    description:
      'Prolonge la durée de vie de la session en ROTANT le token. ' +
      'L’ancien cookie `guc_session` devient invalide. Une session ' +
      'expirée peut être récupérée pendant 7 jours si elle n’a pas été révoquée.',
  })
  @ApiResponse({
    status: 200,
    type: RefreshSessionResponse,
    description: 'Session rafraîchie — nouveau cookie httpOnly posé.',
  })
  @ApiResponse({
    status: 401,
    description:
      'Session absente, révoquée, expirée au-delà de la grâce de 7 jours, ' +
      'ou compte inactif (`auth.session_required`).',
  })
  async refreshEndpoint(
    @CurrentContext() ctx: RequestContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RefreshSessionResponse> {
    const result = await this.refresh.execute(ctx, {
      sessionId: ctx.sessionId ?? '',
    });

    // Rotation du cookie — même nom, nouveau token, même config.
    res.cookie(this.cookieName, result.token, {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: 'lax',
      maxAge: (this.sessionTtlSeconds + SESSION_REFRESH_GRACE_SECONDS) * 1000,
      path: '/',
    });

    return { session: result.session };
  }
}
