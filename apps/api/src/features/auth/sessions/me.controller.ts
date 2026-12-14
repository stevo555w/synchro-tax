/**
 * Rôle : Contrôleur self-service `/v1/me` — endpoints que l'utilisateur
 * courant appelle sur son propre compte :
 *   - `GET    /v1/me`                          → profil
 *   - `PATCH  /v1/me`                          → mise à jour du profil
 *   - `PATCH  /v1/me/password`                 → changer/définir password
 *   - `GET    /v1/me/sessions`                 → liste des sessions
 *   - `DELETE /v1/me/sessions`                 → révoquer les AUTRES sessions
 *   - `DELETE /v1/me/sessions/:id`             → révoquer une session précise
 *   - `GET    /v1/me/oauth/identities`         → liste des liens OAuth
 *   - `POST   /v1/me/oauth/:provider/authorize` → génère URL authorize (link)
 *
 * ⚠️ **Toutes les routes exigent une session** — SessionGuard global
 *    (APP_GUARD) pose `ctx.userId`, `ctx.sessionId`, `ctx.user`. Aucun
 *    `@Public()` ici.
 *
 * ⚠️ **OAuth `/me/*` ici, OAuth `/auth/*` dans `OAuthController`** —
 *    séparation par préfixe : `/v1/me/oauth/*` (self-service, identités
 *    liées, authorize link) dans ce contrôleur ; `/v1/auth/oauth/*`
 *    (flow login public, link, unlink) dans `OAuthController`. Cohérence
 *    avec la logique de routage REST.
 *
 * ⚠️ **`PATCH /v1/me/password` — endpoint critique sécurité** —
 *    SET (OAuth-only) / CHANGE (password existant), révoque les AUTRES
 *    sessions. Débloque l'unlink du dernier provider OAuth
 *    (`oauth.last_auth_method`).
 *
 * Dépend de :
 *   - `./sessions.service.ts`, `./sessions.dto.ts`
 *   - `../users/users.service.ts`, `../users/users.dto.ts`
 *   - `../use-cases/change-password.use-case.ts`
 *   - `../oauth/oauth.service.ts` (listIdentities)
 *   - `../oauth/use-cases/oauth-authorize.use-case.ts`
 *     (`OAuthAuthorizeUseCase` — flow link popup)
 *   - `../oauth/oauth.dto.ts` (`OAuthProvider`, `OAuthProviderParamSchema`,
 *     `OAuthProviderParam`, `ListOAuthIdentitiesQuery`,
 *     `ListOAuthIdentitiesQuerySchema`, `ListOAuthIdentitiesResponseDto`,
 *     `OAuthAuthorizationResponse`)
 *   - `../auth.dto.ts` (`ChangePasswordRequest`, `ChangePasswordResponse`,
 *     `ChangePasswordSchema`, `ChangePasswordBody`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `users`, `user_sessions`,
 *   `user_identity_providers` (via les services et use-cases).
 *
 * Migrations d'origine : 0002_identity, 0019_channels_security
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  InternalServerErrorException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  RequestContactChangeRequest,
  RequestContactChangeResponse,
  RequestContactChangeSchema,
  VerifyContactChangeRequest,
  VerifyContactChangeResponse,
  VerifyContactChangeSchema,
  JoinOrganizationResponse,
  ChangePasswordRequest,
  ChangePasswordResponse,
  ChangePasswordSchema,
  type ChangePasswordBody,
  type RequestContactChangeBody,
  type VerifyContactChangeBody,
} from '../auth.dto';
import {
  ListOAuthIdentitiesQueryDto,
  ListOAuthIdentitiesQuerySchema,
  ListOAuthIdentitiesResponseDto,
  OAuthAuthorizationResponse,
  OAuthProviderParamSchema,
  type ListOAuthIdentitiesQuery,
  type OAuthProviderParam,
} from '../oauth/oauth.dto';

import {
  UpdateUserRequest,
  UpdateUserSchema,
  UserResponse,
  type UpdateUserDto,
} from '../users/users.dto';

import { OAuthAuthorizeUseCase } from '../use-cases/oauth-authorize.use-case';
import { ChangePasswordUseCase } from '../use-cases/change-password.use-case';
import { ResolvePermissionsUseCase } from '../../access/use-cases/resolve-permissions.use-case';
import { OAuthListIdentitiesUseCase } from '../use-cases/oauth-list-identities.use-case';
import { RequestContactChangeUseCase } from '../use-cases/request-contact-change.use-case';
import { VerifyContactChangeUseCase } from '../use-cases/verify-contact-change.use-case';
import { JoinOrganizationUseCase } from '../use-cases/join-organization.use-case';

import { UsersService } from '../users/users.service';
import {
  ListSessionsQueryDto,
  ListSessionsQuerySchema,
  RevokeSessionRequest,
  RevokeSessionSchema,
  SetCurrentOrganizationRequest,
  SetCurrentOrganizationSchema,
  SessionResponseDto,
  type ListSessionsQuery,
  type RevokeSessionDto,
  type SetCurrentOrganizationDto,
} from './sessions.dto';
import { SessionsService } from './sessions.service';
import {
  type MyPermissionsQuery,
  MyPermissionsQueryDto,
  MyPermissionsQuerySchema,
  MyPermissionsResponseDto,
} from '../../access/permissions/permissions.dto';

@ApiTags('me')
@ApiCookieAuth('sessionCookie')
@Controller('me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly changePassword: ChangePasswordUseCase,
    private readonly oauthListIdentities: OAuthListIdentitiesUseCase,
    private readonly oauthAuthorize: OAuthAuthorizeUseCase,
    private readonly resolvePermissions: ResolvePermissionsUseCase,
    private readonly requestContactChange: RequestContactChangeUseCase,
    private readonly verifyContactChange: VerifyContactChangeUseCase,
    private readonly joinOrganization: JoinOrganizationUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // PROFIL
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le profil de l'utilisateur authentifié.
   *
   * ⚠️ Aucun champ sensible (`passwordHash`, `failedLoginCount`,
   *    `lockedUntil`, `identityProvider`, `identitySubject`).
   */
  @Get()
  @ApiOperation({
    summary: "Profil de l'utilisateur courant",
    description:
      'Retourne la fiche complète (sans champ sensible) de ' +
      "l'utilisateur authentifié.",
  })
  @ApiResponse({ status: 200, type: UserResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async profile(@CurrentContext() ctx: RequestContext): Promise<UserResponse> {
    return this.users.findById(ctx, ctx.userId!);
  }

  /**
   * Met à jour le profil de l'utilisateur authentifié.
   *
   */
  @Patch()
  @ApiOperation({
    summary: 'Mise à jour du profil',
    description: 'Met à jour `fullName` ou `locale`. ',
  })
  @ApiBody({ type: UpdateUserRequest })
  @ApiResponse({ status: 200, type: UserResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 409, description: 'Email ou téléphone déjà utilisé' })
  async updateProfile(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(UpdateUserSchema)) body: UpdateUserDto,
  ): Promise<UserResponse> {
    return this.users.update(ctx, ctx.userId!, body);
  }

  /**
   * Rattache explicitement le compte courant comme client du portail
   * utilisé pour se connecter. L'organisation provient de la session,
   * jamais d'un identifiant fourni par le navigateur.
   */
  @Post('business-parties/join')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Rejoindre le portail client de l’organisation courante',
    description:
      'Crée une fiche client pour le compte authentifié dans l’organisation ' +
      'portée par la session org-scoped. Répéter la demande est sans effet.',
  })
  @ApiResponse({ status: 200, type: JoinOrganizationResponse })
  @ApiResponse({
    status: 400,
    description:
      'La session ne provient pas d’un portail public d’organisation.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable, fermée ou non publiée.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Le compte possède déjà un accès collaborateur à cette organisation.',
  })
  async joinOrganizationPortal(
    @CurrentContext() ctx: RequestContext,
  ): Promise<JoinOrganizationResponse> {
    return this.joinOrganization.execute(ctx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PASSWORD
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Change (ou définit) le mot de passe de l'utilisateur courant.
   *
   * 2 modes automatiques (SET / CHANGE) — voir `ChangePasswordUseCase`.
   * Révoque les AUTRES sessions (garde la courante).
   */
  @Patch('password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Changer ou définir son mot de passe',
    description:
      'Change (ou définit) le mot de passe de l’utilisateur courant. ' +
      'Révoque toutes les AUTRES sessions actives. Utilisé notamment ' +
      'pour débloquer l’unlink du dernier provider OAuth ' +
      '(`oauth.last_auth_method`).',
  })
  @ApiBody({ type: ChangePasswordRequest })
  @ApiResponse({
    status: 200,
    type: ChangePasswordResponse,
    description: 'Mot de passe changé (ou défini), autres sessions révoquées.',
  })
  @ApiResponse({ status: 400, description: 'Politique ou currentPassword KO' })
  @ApiResponse({ status: 401, description: 'Mot de passe actuel incorrect' })
  async changePasswordEndpoint(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(ChangePasswordSchema)) body: ChangePasswordBody,
  ): Promise<ChangePasswordResponse> {
    const result = await this.changePassword.execute(
      ctx,
      { currentPassword: body.currentPassword, newPassword: body.newPassword },
      ctx.sessionId,
    );
    return {
      ok: true,
      wasFirstPassword: result.wasFirstPassword,
      sessionsRevoked: result.sessionsRevoked,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CONTACT CHANGE (email / phone)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * **Étape 1** — demande de changement d'email OU de téléphone.
   *
   * **Séquence backend** :
   *   1. Vérifie `currentPassword` (argon2id) — requis si le compte a
   *      un password, interdit sinon (OAuth-only).
   *   2. Vérifie l'unicité de `newEmail` / `newPhoneE164` (409 si
   *      pris par un autre compte).
   *   3. Invalide tout challenge `contact_change` actif du même
   *      canal (une nouvelle demande remplace l'ancienne).
   *   4. Crée un challenge (TTL 15 min, 5 tentatives, code 6
   *      chiffres).
   *   5. Envoie le **code au NOUVEAU contact** (mail
   *      `email-change-verify` ou SMS inline).
   *   6. Envoie une **notification à l'ANCIEN email** (mail
   *      `email-change-notify` / `phone-change-notify` avec lien
   *      `{{cancelUrl}}` — 24 h de validité).
   *   7. Retourne `{ ok, channel, expiresAt, resendAvailableAt }`.
   *
   * ⚠️ **Endpoint de sécurité critique** — la protection XSS
   *    repose sur `currentPassword` (si password existe) + code
   *    reçu au NOUVEAU contact + notification à l'ANCIEN. Un
   *    session token volé ne suffit PAS à changer le contact.
   *
   * ⚠️ **XOR email/phone** — le body est une discriminated union
   *    sur `channel`. `newEmail` requis si `channel='email'`,
   *    `newPhoneE164` requis si `channel='phone'`.
   *
   * ⚠️ **`currentPassword`** — requis si `user.passwordHash !== null`
   *    (mode CHANGE), interdit sinon (mode SET — compte OAuth-only).
   *    Un `currentPassword` incorrect renvoie 401
   *    `auth.invalid_credentials` (message générique — pas de leak).
   *
   * ⚠️ **`req.ip` + `req.headers['user-agent']`** — utilisés
   *    UNIQUEMENT pour la notification « Appareil / IP » dans le
   *    mail à l'ancien contact. Pas de stockage DB.
   */
  @Post('contact-change/request')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Demander un changement d’email ou de téléphone',
    description:
      'Étape 1 du flow de changement de contact sécurisé. Met en file ' +
      'un code de vérification au NOUVEAU contact (mail si email, SMS si ' +
      'téléphone) et envoie une notification à l’ANCIEN email avec un lien ' +
      'd’annulation valide 24 h. Le code expirera en 15 min. Le ' +
      'changement effectif n’a lieu qu’après `POST /me/contact-change/verify` ' +
      '(mode session) OU `POST /auth/contact-change/verify` (mode token).',
  })
  @ApiBody({ type: RequestContactChangeRequest })
  @ApiResponse({
    status: 200,
    type: RequestContactChangeResponse,
    description:
      'Demande de livraison du code enregistrée pour le nouveau contact. ' +
      'Une notification de sécurité est envoyée à l’ancien contact (si applicable).',
  })
  @ApiResponse({
    status: 400,
    description:
      '`auth.password_required` (mot de passe requis mais absent) · ' +
      '`auth.password_unexpected` (fourni sur compte OAuth-only) · ' +
      '`auth.contact_unchanged` (nouvelle valeur = actuelle) · ' +
      '`auth.contact_value_missing` (champ incohérent avec `channel`).',
  })
  @ApiResponse({
    status: 401,
    description:
      'Session absente OU `auth.invalid_credentials` (mot de passe actuel incorrect).',
  })
  @ApiResponse({
    status: 409,
    description:
      '`auth.email_taken` (email déjà utilisé) · `auth.phone_taken` ' +
      '(téléphone déjà utilisé) par un AUTRE compte.',
  })
  async requestContactChangeEndpoint(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(RequestContactChangeSchema))
    body: RequestContactChangeBody,
    @Req() req: Request,
  ): Promise<RequestContactChangeResponse> {
    return this.requestContactChange.execute(ctx, body, {
      ipAddress: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  /**
   * **Étape 2 (Mode A)** — vérifie le code reçu au nouveau contact
   * (session requise).
   *
   * **Séquence backend** :
   *   1. Charge le challenge actif `contact_change` de l'utilisateur.
   *   2. Vérifie + consomme le code (via
   *      `challenges.verify(ctx, userId, code, ['contact_change'])`).
   *   3. Charge `channel` + `target` (nouvelle valeur) du challenge
   *      consommé.
   *   4. UPDATE `users.email` OU `users.phone_e164` + SET
   *      `*_verified_at = now()`.
   *   5. Révoque les AUTRES sessions (`revokeAllExceptCurrent`) —
   *      la session courante est préservée.
   *   6. Envoie un mail de confirmation à l'ancien contact (best-effort).
   *   7. Retourne `{ ok, channel, newValue, changedAt }`.
   *
   * ⚠️ **Mode A vs Mode B** — cet endpoint (Mode A) est
   *    **session-required** : le user est déjà connecté sur son
   *    device de confiance, saisit le code reçu. Le Mode B
   *    (`POST /auth/contact-change/verify`) est `@Public()` : le
   *    user clique le lien `{{verifyUrl}}` du mail, potentiellement
   *    depuis un device où il n'est pas connecté — le token HMAC
   *    signé est la preuve d'identité.
   *
   * ⚠️ **Le challenge est CONSOMMÉ** — un rejeu du même code échoue
   *    avec `auth.challenge_invalid`. Le user doit refaire une
   *    demande (`/me/contact-change/request`).
   *
   * ⚠️ **Anti-énumération** — `challenge_invalid`, `challenge_expired`
   *    et `challenge_wrong_purpose` sont tous traduits en
   *    `auth.challenge_invalid` (même forme, même code) — un
   *    attaquant ne peut pas sonder l'état du compte.
   *
   * ⚠️ **`changeToken` refusé** — si le client envoie `changeToken`
   *    sur cet endpoint, le use-case rejette 400
   *    `auth.contact_value_missing` (le mode A exige `code`).
   */
  @Post('contact-change/verify')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Vérifier le code de changement de contact (mode session)',
    description:
      'Étape 2 du flow de changement de contact — mode session. Vérifie ' +
      'le code à 6 chiffres reçu au NOUVEAU contact ET applique ' +
      'effectivement le changement. Révoque les AUTRES sessions (la ' +
      'session courante est préservée). Pour le mode « clic sur lien ' +
      'email », voir `POST /v1/auth/contact-change/verify`.',
  })
  @ApiBody({ type: VerifyContactChangeRequest })
  @ApiResponse({
    status: 200,
    type: VerifyContactChangeResponse,
    description: 'Changement appliqué, sessions autres révoquées.',
  })
  @ApiResponse({
    status: 400,
    description:
      '`auth.session_required` (bug de câblage SessionGuard) · ' +
      '`auth.challenge_invalid` (code faux, challenge expiré ou déjà consommé) · ' +
      '`auth.challenge_attempts_exceeded` (> 5 tentatives) · ' +
      '`auth.contact_value_missing` (body incohérent).',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async verifyContactChangeEndpoint(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(VerifyContactChangeSchema))
    body: VerifyContactChangeBody,
  ): Promise<VerifyContactChangeResponse> {
    return this.verifyContactChange.verifyWithCode(ctx, body, ctx.sessionId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // Permissions
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne les permissions effectives de l'utilisateur authentifié
   * dans l'organisation ciblée.
   *
   * Le endpoint agrège :
   *   - les permissions **org-scoped** (via `access_grants` actifs,
   *     filtrées par la vue `v_user_effective_permissions`) ;
   *   - en **fallback** les permissions **plateforme** (`platform.*`)
   *     si le set org est vide — voir JSDoc de
   *     `ResolvePermissionsUseCase` pour la justification.
   *
   * ⚠️ **Un utilisateur peut avoir 0 permission** dans l'org ciblée
   *    (membre `suspended`, `revoked`, ou jamais eu de grant). Le
   *    résultat `{ permissions: [] }` est **valide** — pas 404.
   *
   * ⚠️ **`periodFrom` / `periodTo` optionnels** — permettent de
   *    filtrer les permissions à une période de données (utile pour
   *    les comptables avec un grant restreint).
   *
   * @param ctx   Contexte tenant — `userId` posé par `SessionGuard`
   * @param query Query validé (`organizationId` requis)
   * @returns `{ permissions: string[] }` (triés alphabétiquement)
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` absent
   *         (SessionGuard manquant — bug de câblage)
   * @throws BadRequestException (400) si `organizationId` absent ou
   *         invalide (validation Zod)
   */
  @Get('permissions')
  @ApiOperation({
    summary: 'Mes permissions effectives',
    description:
      'Retourne les codes de permission effectifs de l’utilisateur ' +
      'authentifié dans l’organisation ciblée (filtre par période ' +
      'optionnel). Source de vérité : vue `v_user_effective_permissions`. ' +
      'Renvoie `{ permissions: [] }` si aucune permission (membre ' +
      'suspendu, org inconnue, etc.) — fail-closed, pas de 404.',
  })
  @ApiQuery({ type: MyPermissionsQueryDto })
  @ApiResponse({
    status: 200,
    type: MyPermissionsResponseDto,
    description: 'Codes de permission effectifs (triés alphabétiquement)',
  })
  @ApiResponse({
    status: 400,
    description: 'Query invalide (`organizationId` requis, UUID attendu)',
  })
  @ApiResponse({
    status: 401,
    description: 'Session absente ou expirée',
  })
  async myPermissions(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(MyPermissionsQuerySchema))
    query: MyPermissionsQuery,
  ): Promise<MyPermissionsResponseDto> {
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'MePermissionsController : userId manquant (SessionGuard ?)',
      );
    }

    const set = await this.resolvePermissions.executeForCurrentUserRead(ctx, {
      userId: ctx.userId,
      organizationId: query.organizationId,
      periodFrom: query.periodFrom,
      periodTo: query.periodTo,
    });

    return { permissions: [...set].sort() };
  }

  /**
   * Retourne uniquement les permissions plateforme accordées par les rôles
   * actifs de l'utilisateur courant.
   */
  @Get('platform-permissions')
  @ApiOperation({
    summary: 'Mes permissions plateforme',
    description:
      'Retourne les permissions `platform.*` issues des assignations ' +
      'de rôle plateforme actives. Ces droits sont distincts des grants ' +
      'organisationnels et ne donnent aucun accès à une organisation.',
  })
  @ApiResponse({
    status: 200,
    type: MyPermissionsResponseDto,
    description: 'Codes de permission plateforme (triés alphabétiquement)',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async myPlatformPermissions(
    @CurrentContext() ctx: RequestContext,
  ): Promise<MyPermissionsResponseDto> {
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'MeController : userId manquant (SessionGuard ?)',
      );
    }

    const set = await this.resolvePermissions.executePlatformForCurrentUserRead(
      ctx,
      ctx.userId,
    );
    return { permissions: [...set].sort() };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SESSIONS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les sessions de l'utilisateur courant.
   *
   * Chaque session marquée `isCurrent=true` si c'est la session
   * courante. `includeRevoked=false` par défaut.
   */
  @Get('sessions')
  @ApiOperation({
    summary: "Liste des sessions de l'utilisateur",
    description:
      'Retourne les sessions actives (ou toutes avec ' +
      '`includeRevoked=true`). La session courante porte ' +
      '`isCurrent=true`.',
  })
  @ApiQuery({ type: ListSessionsQueryDto })
  @ApiResponse({
    status: 200,
    type: SessionResponseDto,
    isArray: true,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async listSessions(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListSessionsQuerySchema))
    query: ListSessionsQuery,
  ): Promise<SessionResponseDto[]> {
    return this.sessions.listForUser(ctx, ctx.userId!, query, ctx.sessionId);
  }

  @Patch('sessions/current/organization')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Choisir l’organisation active sur cet appareil',
    description:
      'Associe une organisation accessible à la session courante ou passe ' +
      'organizationId à null pour la désassocier. La sélection est validée ' +
      'côté serveur et conservée avec cette session.',
  })
  @ApiBody({ type: SetCurrentOrganizationRequest })
  @ApiResponse({ status: 200, type: SessionResponseDto })
  @ApiResponse({
    status: 404,
    description: 'Organisation inaccessible ou session introuvable',
  })
  async setCurrentSessionOrganization(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(SetCurrentOrganizationSchema))
    body: SetCurrentOrganizationDto,
  ): Promise<SessionResponseDto> {
    return this.sessions.setCurrentOrganization(
      ctx,
      ctx.userId!,
      ctx.sessionId,
      body,
    );
  }

  /**
   * Révoque toutes les sessions sauf la courante.
   *
   * ⚠️ Idempotent — `{ revoked: 0 }` si aucune autre session.
   */
  @Delete('sessions')
  @ApiOperation({
    summary: 'Déconnecter tous les autres appareils',
    description:
      "Révoque toutes les sessions actives de l'utilisateur sauf la " +
      'session courante. Utile après détection d’une compromission.',
  })
  @ApiBody({ type: RevokeSessionRequest, required: false })
  @ApiResponse({
    status: 200,
    description: 'Nombre de sessions révoquées',
    schema: {
      type: 'object',
      properties: { revoked: { type: 'number', example: 3 } },
    },
  })
  @ApiResponse({ status: 400, description: 'Session courante manquante' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async revokeAllOtherSessions(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(RevokeSessionSchema)) body: RevokeSessionDto,
  ): Promise<{ revoked: number }> {
    return this.sessions.revokeAllExceptCurrent(
      ctx,
      ctx.userId!,
      ctx.sessionId,
      body,
    );
  }

  /**
   * Révoque une session précise.
   *
   * ⚠️ Révoquer sa session courante → invalidée au prochain appel
   *    (logout). 404 si la session n'appartient pas à l'utilisateur.
   */
  @Delete('sessions/:id')
  @ApiOperation({
    summary: 'Révoquer une session',
    description:
      'Révoque la session identifiée par `id`. Retourne 404 si la ' +
      "session n'existe pas ou n'appartient pas à l'utilisateur.",
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RevokeSessionRequest, required: false })
  @ApiResponse({ status: 200, type: SessionResponseDto })
  @ApiResponse({ status: 404, description: 'Session introuvable' })
  async revokeSession(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(RevokeSessionSchema)) body: RevokeSessionDto,
  ): Promise<SessionResponseDto> {
    return this.sessions.revokeSession(
      ctx,
      ctx.userId!,
      id,
      body,
      ctx.sessionId,
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // OAUTH — IDENTITÉS LIÉES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les liens OAuth actifs de l'utilisateur courant.
   *
   * ⚠️ `subject` jamais exposé (anti-fingerprinting cross-service).
   * ⚠️ `includeRevoked` — placeholder V2, accepté mais ignoré en V1.
   */
  @Get('oauth/identities')
  @ApiOperation({
    summary: 'Lister les liens OAuth de l’utilisateur',
    description:
      'Retourne les liens OAuth actifs de l’utilisateur (3 max — un ' +
      'par provider whitelisté). Le champ `subject` n’est jamais ' +
      'exposé (anti-fingerprinting).',
  })
  @ApiQuery({ type: ListOAuthIdentitiesQueryDto })
  @ApiResponse({
    status: 200,
    type: ListOAuthIdentitiesResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async listOAuthIdentities(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListOAuthIdentitiesQuerySchema))
    _query: ListOAuthIdentitiesQuery,
  ): Promise<ListOAuthIdentitiesResponseDto> {
    return this.oauthListIdentities.execute(ctx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // OAUTH — AUTHORIZE JSON (flow link popup)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Génère l'URL d'autorisation OAuth + state pour le flow **link**.
   *
   * ⚠️ **POST, pas GET** — la génération de state crée un nonce Redis
   *    (side effect), donc non-idempotent.
   *
   * ⚠️ **Différent de `GET /v1/auth/oauth/:provider`** — ce dernier
   *    (login) est `@Public()` et redirige ou retourne JSON pour le
   *    **login**. Ici on est session-required et on retourne du JSON
   *    pour le **link** (state `flow: 'link'` + `userId`).
   */
  @Post('oauth/:provider/authorize')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Obtenir l’URL d’autorisation OAuth (link popup)',
    description:
      'Génère `{ authorizationUrl, state }` pour lier un provider OAuth ' +
      'à un compte existant (flow popup). Consomme un nonce Redis ; ' +
      'state à renvoyer au `POST /v1/auth/oauth/:provider/link`.',
  })
  @ApiParam({
    name: 'provider',
    enum: ['google', 'facebook', 'apple'],
    example: 'google',
  })
  @ApiResponse({
    status: 200,
    type: OAuthAuthorizationResponse,
    description: 'URL d’autorisation + state générés',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 404,
    description: 'Provider inconnu ou désactivé',
  })
  async oauthAuthorizeJson(
    @CurrentContext() ctx: RequestContext,
    @Param(new ZodValidationPipe(OAuthProviderParamSchema))
    params: OAuthProviderParam,
  ): Promise<OAuthAuthorizationResponse> {
    return this.oauthAuthorize.execute(ctx, params.provider);
  }
}
