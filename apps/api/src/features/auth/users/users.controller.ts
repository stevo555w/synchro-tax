/**
 * Rôle : Contrôleur HTTP d'administration des utilisateurs, sous
 * `/v1/platform/users`. Toutes les routes exigent un rôle plateforme
 * (`PlatformRoleGuard`) ; la vérification fine (`platform_admin` vs
 * `support_agent`) est faite par le service via le motif du changement
 * de statut.
 *
 * ⚠️ Ce contrôleur n'expose PAS les routes self-service (`GET /v1/me`,
 *    `PATCH /v1/me`). Celles-ci vivent dans un contrôleur dédié
 *    (`me.controller.ts`, à générer en Étape 2-bis) qui n'exige qu'une
 *    session (`SessionGuard`).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/users/users.service.ts`
 *   - `apps/api/src/features/auth/users/users.dto.ts`
 *   - `apps/api/src/common/guards/session.guard.ts` (global, via APP_GUARD)
 *   - `apps/api/src/common/guards/platform-role.guard.ts` (local)
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/public.decorator.ts`
 *
 * Ressources DB touchées : `users` (délégué au service).
 *
 * À implémenter :
 *   - `GET    /v1/platform/users`              → liste filtrée + paginée
 *   - `GET    /v1/platform/users/:id`          → détail
 *   - `PATCH  /v1/platform/users/:id`          → mise à jour partielle
 *   - `POST   /v1/platform/users/:id/status`   → changement de statut
 *   - `POST   /v1/platform/users/:id/anonymize`→ anonymisation RGPD
 *
 * À respecter :
 *   - `PlatformRoleGuard` appliqué LOCALEMENT (`@UseGuards`) — jamais
 *     via `APP_GUARD` (fuiterait sur les routes user).
 *   - `SessionGuard` (global via `APP_GUARD`) s'exécute avant et pose
 *     `ctx.userId` requis par `PlatformRoleGuard`.
 *   - Ne JAMAIS accepter `organizationId` dans le body — `users` est
 *     plateforme, aucune notion d'org.
 *   - Le path `:id` DOIT être un UUID (Zod côté pipe, avec
 *     `z.uuid()` — mais le pipe n'est pas appliqué au path ;
 *     on s'appuie sur la validation PostgreSQL `$1::uuid`).
 *   - OpenAPI : `@ApiCookieAuth('sessionCookie')` sur chaque méthode,
 *     `@ApiOperation`, `@ApiResponse`, `@ApiParam`.
 *   - `@RequirePermission('platform.manage_users')` documente la
 *     permission attendue — `PermissionsGuard` étant no-op sur les
 *     routes sans `:organizationId`, c'est `PlatformRoleGuard` qui
 *     filtre réellement. Le `code='platform.manage_users'` reste utile
 *     pour OpenAPI et pour une future extension de `PermissionsGuard`.
 *   - Pas de `@Public()` — toutes les routes exigent une session.
 *
 * Migrations d'origine : 0002_identity, 0003_organizations_access
 */

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentContext } from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import {
  AnonymizeUserRequest,
  AnonymizeUserSchema,
  ChangeUserStatusRequest,
  ChangeUserStatusSchema,
  ListUsersQuerySchema,
  PlatformUserDetailResponse,
  PlatformUserListItemResponse,
  PlatformUserPermissionsResponse,
  UpdateUserRequest,
  UpdateUserSchema,
  UserResponse as UserResponseClass,
  type AnonymizeUserDto,
  type ChangeUserStatusDto,
  type ListUsersQuery,
  type UpdateUserDto,
} from './users.dto';
import { UsersService } from './users.service';
import {
  ListSessionsQueryDto,
  ListSessionsQuerySchema,
  SessionResponseDto,
  type ListSessionsQuery,
} from '../sessions/sessions.dto';
import { SessionsService } from '../sessions/sessions.service';
import { ListConsentsResponseDto } from '../consents/consents.dto';
import { UserConsentsService } from '../consents/consents.service';
// ── AJOUTS ──────────────────────────────────────────────────────────────
import { DevicesService } from '../devices/devices.service';
import {
  ListDevicesQueryDto,
  ListDevicesQuerySchema,
  DeviceResponseDto,
  type ListDevicesQuery,
} from '../devices/devices.dto';
import { MfaFactorsService } from '../mfa-factors/mfa-factors.service';
import {
  ListMfaFactorsQueryDto,
  ListMfaFactorsQuerySchema,
  MfaFactorResponseDto,
  type ListMfaFactorsQuery,
} from '../mfa-factors/mfa-factors.dto';
import { ListOAuthIdentitiesResponseDto } from '../oauth/oauth.dto';
import { OAuthListIdentitiesUseCase } from '../use-cases/oauth-list-identities.use-case';
// ── FIN AJOUTS ──────────────────────────────────────────────────────────

/**
 * Contrôleur d'administration des utilisateurs (platform-level).
 *
 * Toutes les routes exigent une session valide (SessionGuard global)
 * ET un rôle plateforme actif (PlatformRoleGuard local).
 */
@ApiTags('platform/users')
@ApiCookieAuth('sessionCookie')
@Controller('platform/users')
@UseGuards(PlatformRoleGuard)
@RequirePermission('platform.manage_users')
export class PlatformUsersController {
  constructor(
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly consents: UserConsentsService,
    private readonly devices: DevicesService,
    private readonly mfaFactors: MfaFactorsService,
    private readonly oauthListIdentities: OAuthListIdentitiesUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LISTE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des utilisateurs avec filtres.
   *
   * Pagination : curseur opaque (`nextCursor` dans la réponse). Pas
   * d'OFFSET — stable même en cas de mutations concurrentes.
   *
   * Filtres disponibles :
   *   - `status` (user_status)
   *   - `roleCode` (code de rôle effectif, dans tous les scopes, ou `none`)
   *   - `roleScopeKind` (assignation plateforme, grant d'organisation ou
   *     absence de rôle effectif); combiné à `roleCode`, limite la recherche
   *     de code à cette portée
   *   - `search` (ILIKE sur nom/email/téléphone)
   *   - `hasEmail` / `hasPhone` (booléens)
   *   - `locale`
   *   - `createdAfter` / `createdBefore` (ISO 8601)
   *   - `cursor` / `limit` (max 200, défaut 50)
   */
  @Get()
  @ApiOperation({
    summary: 'Liste paginée des utilisateurs',
    description:
      'Retourne les utilisateurs de la plateforme avec filtres et pagination ' +
      'par curseur. Les utilisateurs ne sont pas scopés par organisation : ' +
      '`users` est une table plateforme.',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: [
      'pending_verification',
      'active',
      'locked',
      'disabled',
      'anonymized',
    ],
  })
  @ApiQuery({
    name: 'roleCode',
    required: false,
    type: String,
    description:
      'Filtre par code de rôle actif; combiné à `roleScopeKind`, ne recherche que dans cette portée. `none` sélectionne les comptes sans rôle effectif.',
  })
  @ApiQuery({
    name: 'roleScopeKind',
    required: false,
    enum: ['platform', 'organization', 'none'],
    description:
      'Filtre par scope du rôle effectif; `none` sélectionne les comptes sans attribution active.',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    type: String,
    description: 'Recherche ILIKE sur nom/email/téléphone',
  })
  @ApiQuery({ name: 'hasEmail', required: false, type: Boolean })
  @ApiQuery({ name: 'hasPhone', required: false, type: Boolean })
  @ApiQuery({
    name: 'emailVerified',
    required: false,
    type: Boolean,
    description:
      'Filtre les comptes avec une adresse e-mail par état de vérification; false = présente mais non vérifiée.',
  })
  @ApiQuery({
    name: 'phoneVerified',
    required: false,
    type: Boolean,
    description:
      'Filtre les comptes avec un numéro de téléphone par état de vérification; false = présent mais non vérifié.',
  })
  @ApiQuery({ name: 'locale', required: false, type: String })
  @ApiQuery({
    name: 'createdAfter',
    required: false,
    type: String,
    description: 'ISO 8601',
  })
  @ApiQuery({
    name: 'createdBefore',
    required: false,
    type: String,
    description: 'ISO 8601',
  })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    description: '1–200, défaut 50',
  })
  @ApiExtraModels(UserResponseClass, PlatformUserListItemResponse)
  @ApiResponse({
    status: 200,
    description: 'Liste paginée',
    schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: { $ref: '#/components/schemas/PlatformUserListItemResponse' },
        },
        nextCursor: { type: 'string', nullable: true },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Rôle plateforme requis' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListUsersQuerySchema))
    query: ListUsersQuery,
  ): Promise<{
    items: PlatformUserListItemResponse[];
    nextCursor: string | null;
  }> {
    return this.users.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DÉTAIL
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Détail d'un utilisateur par ID.
   *
   * @param ctx Contexte tenant (utilisé pour l'audit)
   * @param id  UUID de `users.id`
   */
  @Get(':id')
  @ApiOperation({
    summary: "Détail d'un utilisateur",
    description:
      "Retourne la fiche complète d'un utilisateur (sans champ sensible).",
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PlatformUserDetailResponse })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlatformUserDetailResponse> {
    return this.users.findById(ctx, id);
  }

  /**
   * Liste les rôles effectifs d'un compte et les permissions qu'ils accordent.
   *
   * Les attributions plateforme et les grants organisationnels sont résolus
   * depuis leurs tables respectives. La réponse inclut les métadonnées du
   * grant, son membership et les descriptions du catalogue de permissions.
   *
   * @param ctx Contexte authentifié de l'administrateur plateforme.
   * @param id UUID du compte dont les droits sont consultés.
   * @returns Attributions actuellement valides avec leurs permissions.
   */
  @Get(':id/permissions')
  @ApiOperation({
    summary: "Permissions effectives d'un utilisateur",
    description:
      'Retourne les attributions de rôles plateforme et organisation ' +
      'actuellement effectives, les métadonnées de leur attribution et ' +
      'les descriptions des permissions accordées.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte utilisateur.',
  })
  @ApiResponse({ status: 200, type: PlatformUserPermissionsResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission plateforme requise' })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async listUserPermissions(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PlatformUserPermissionsResponse> {
    return this.users.listUserPermissions(ctx, id);
  }

  /**
   * Liste les sessions d'un compte dans son périmètre utilisateur.
   *
   * La vue admin est en lecture seule. Les sessions actives sont affichées
   * par défaut; l'historique complet est demandé explicitement par filtre.
   *
   * @param ctx Contexte authentifié de l'administrateur.
   * @param id UUID du compte propriétaire.
   * @param query Filtre d'inclusion des sessions révoquées/expirées.
   * @returns Les sessions du compte sans identifiant de jeton secret.
   */
  @Get(':id/sessions')
  @ApiOperation({
    summary: "Liste des sessions d'un utilisateur",
    description:
      'Lecture administrative en lecture seule des sessions du compte ' +
      'indiqué. Les sessions actives sont retournées par défaut.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte utilisateur.',
  })
  @ApiQuery({ type: ListSessionsQueryDto })
  @ApiResponse({ status: 200, type: SessionResponseDto, isArray: true })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Rôle plateforme requis' })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async listUserSessions(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(ListSessionsQuerySchema))
    query: ListSessionsQuery,
  ): Promise<SessionResponseDto[]> {
    await this.users.findById(ctx, id);
    return this.sessions.listForUser(ctx, id, query, ctx.sessionId);
  }

  /**
   * Lit une session seulement si elle appartient au compte du chemin.
   *
   * @param ctx Contexte authentifié de l'administrateur.
   * @param id UUID du compte propriétaire.
   * @param sessionId UUID de la session.
   * @returns Session publique, sans `token_hash`.
   */
  @Get(':id/sessions/:sessionId')
  @ApiOperation({
    summary: "Détail d'une session utilisateur",
    description:
      "Retourne une session uniquement si elle appartient à l'utilisateur du chemin.",
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte utilisateur.',
  })
  @ApiParam({
    name: 'sessionId',
    format: 'uuid',
    description: 'UUID de la session.',
  })
  @ApiResponse({ status: 200, type: SessionResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Rôle plateforme requis' })
  @ApiResponse({ status: 404, description: 'Session introuvable' })
  async getUserSession(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
  ): Promise<SessionResponseDto> {
    await this.users.findById(ctx, id);
    return this.sessions.findSessionForUser(ctx, id, sessionId);
  }

  /**
   * Affiche l'état et l'historique des consentements du compte ciblé.
   *
   * @param ctx Contexte authentifié de l'administrateur.
   * @param id UUID du compte utilisateur.
   * @returns Statut calculé et historique append-only des consentements.
   */
  @Get(':id/consents')
  @ApiOperation({
    summary: "Consentements d'un utilisateur",
    description:
      "Retourne l'état et l'historique append-only des consentements du compte indiqué.",
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte utilisateur.',
  })
  @ApiResponse({ status: 200, type: ListConsentsResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Rôle plateforme requis' })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async listUserConsents(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ListConsentsResponseDto> {
    await this.users.findById(ctx, id);
    return { items: await this.consents.listConsents(ctx, id) };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DEVICES (scoped user)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les appareils enregistrés pour un compte utilisateur.
   *
   * Vue admin en **lecture seule**. Le `deviceId` n'est pas un secret mais
   * un identifiant applicatif opaque. `pushTokenReference` n'est JAMAIS
   * sérialisé — il est exposé sous forme `pushEnabled: boolean`. Le
   * User-Agent affiché est celui de la session la plus récemment active
   * associée à l'appareil; il est informatif et fourni par le client.
   *
   * ⚠️ **`isCurrent` toujours `false`** — l'admin consulte les devices
   *    d'un AUTRE compte, aucun n'est "sa" session courante. On passe
   *    `null` à `listForUser(ctx, userId, query, null)` — le repo
   *    retourne `null` pour `findCurrentDeviceId`, donc `isCurrent`
   *    reste `false` pour toutes les lignes.
   *
   * ⚠️ **Pagination absente** — `devices` est plafonné à
   *    `DEVICE_LIMIT_PER_USER` (≤ 10 par user). Pas de curseur, la
   *    liste complète tient sur une réponse.
   *
   * ⚠️ **`includeRevoked` défaut `false`** — l'admin voit les appareils
   *    actifs. Passer `includeRevoked=true` expose l'historique
   *    (audit sécurité, révocations passées).
   *
   * @param ctx   Contexte authentifié de l'administrateur.
   * @param id    UUID du compte propriétaire des appareils.
   * @param query Filtres (`includeRevoked`, `platform`).
   * @returns Appareils enrichis (`isCurrent`, `activeSessionsCount`,
   *          `ageInDays`) sans `pushTokenReference`.
   *
   * @throws NotFoundException (404) si le compte n'existe pas.
   */
  @Get(':id/devices')
  @ApiOperation({
    summary: "Liste des appareils d'un utilisateur",
    description:
      'Lecture administrative en lecture seule des appareils du compte ' +
      'indiqué. La réponse inclut le User-Agent de la session associée la ' +
      'plus récente à titre indicatif. `pushTokenReference` n’est jamais ' +
      'exposé (masqué par `pushEnabled`). Les appareils révoqués ne sont ' +
      'retournés que si `includeRevoked=true`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte utilisateur.',
  })
  @ApiQuery({ type: ListDevicesQueryDto })
  @ApiResponse({ status: 200, type: DeviceResponseDto, isArray: true })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Rôle plateforme requis' })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async listUserDevices(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(ListDevicesQuerySchema))
    query: ListDevicesQuery,
  ): Promise<DeviceResponseDto[]> {
    await this.users.findById(ctx, id);
    return this.devices.listForUser(ctx, id, query, null);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MFA FACTORS (scoped user)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les facteurs MFA d'un compte utilisateur.
   *
   * Vue admin en **lecture seule**. `secret_reference` et `credential_id`
   * ne sont JAMAIS sérialisés — le DTO expose `kind`, `label`,
   * `confirmedAt`, `lastUsedAt`, `createdAt`, `revokedAt`.
   *
   * ⚠️ **Pas de pagination** — un utilisateur a en pratique 1-2 facteurs
   *    (TOTP + éventuellement WebAuthn). Liste complète par construction.
   *
   * ⚠️ **`includeRevoked` défaut `false`** — l'admin voit les facteurs
   *    actifs. Passer `includeRevoked=true` expose l'historique
   *    (audit sécurité, facteurs révoqués).
   *
   * ⚠️ **Aucun endpoint d'écriture admin** — l'admin NE PEUT PAS créer,
   *    confirmer, ou révoquer un facteur à la place de l'utilisateur.
   *    Ces opérations exigent le secret/challenge que seul l'utilisateur
   *    possède (TOTP code, recovery code). L'admin peut seulement
   *    consulter l'état.
   *
   * @param ctx   Contexte authentifié de l'administrateur.
   * @param id    UUID du compte propriétaire.
   * @param query Filtre `includeRevoked`.
   * @returns Facteurs MFA sans champ sensible.
   *
   * @throws NotFoundException (404) si le compte n'existe pas.
   */
  @Get(':id/mfa-factors')
  @ApiOperation({
    summary: "Liste des facteurs MFA d'un utilisateur",
    description:
      'Lecture administrative en lecture seule des facteurs ' +
      "d'authentification renforcée du compte. Aucun secret n'est " +
      'retourné. Les facteurs révoqués ne sont exposés que si ' +
      '`includeRevoked=true`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte utilisateur.',
  })
  @ApiQuery({ type: ListMfaFactorsQueryDto })
  @ApiResponse({ status: 200, type: MfaFactorResponseDto, isArray: true })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Rôle plateforme requis' })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async listUserMfaFactors(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(ListMfaFactorsQuerySchema))
    query: ListMfaFactorsQuery,
  ): Promise<MfaFactorResponseDto[]> {
    await this.users.findById(ctx, id);
    return this.mfaFactors.listForUser(ctx, id, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // OAUTH IDENTITIES (scoped user)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste les identités OAuth 2.0 liées au compte utilisateur.
   *
   * Vue admin en **lecture seule**. Retourne le `provider`, `subject`
   * (identifiant immuable chez le provider — non-secret), `email`,
   * `displayName`, `avatarUrl`, `linkedAt`, `lastUsedAt`.
   *
   * ⚠️ **Aucun token OAuth exposé** — `access_token` et `refresh_token`
   *    ne sont pas stockés dans `user_identity_providers` (OAuth dance
   *    déléguée au provider à chaque login). Rien à exposer côté admin.
   *
   * ⚠️ **Aucun endpoint d'écriture admin** — l'admin NE PEUT PAS lier
   *    ou délier un provider à la place de l'utilisateur. Ces
   *    opérations passent par `/v1/me/oauth/:provider/authorize` et
   *    `/v1/me/oauth/:provider/unlink` qui exigent le consentement
   *    OAuth du provider (impossible à simuler).
   *
   * ⚠️ **Pas de pagination** — un utilisateur a en pratique 1-3
   *    providers liés (Google + Facebook + Apple max). Liste complète.
   *
   * @param ctx Contexte authentifié de l'administrateur.
   * @param id  UUID du compte propriétaire.
   * @returns Identités OAuth liées, sans secret.
   *
   * @throws NotFoundException (404) si le compte n'existe pas.
   */
  @Get(':id/oauth-identities')
  @ApiOperation({
    summary: "Liste des identités OAuth d'un utilisateur",
    description:
      'Lecture administrative en lecture seule des providers OAuth ' +
      "liés au compte. Aucun token n'est exposé. L'admin ne peut pas " +
      'lier ou délier un provider (opération self-service exclusive).',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte utilisateur.',
  })
  @ApiResponse({ status: 200, type: ListOAuthIdentitiesResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Rôle plateforme requis' })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async listUserOAuthIdentities(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ListOAuthIdentitiesResponseDto> {
    await this.users.findById(ctx, id);
    return this.oauthListIdentities.executeForUser(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MISE À JOUR
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement un utilisateur.
   *
   * Champs modifiables : `fullName`, `email`, `phoneE164`, `locale`.
   * Le `status` a son propre endpoint (`POST /:id/status`) pour
   * journaliser un motif.
   *
   * ⚠️ Modifier `email` ou `phoneE164` **efface** la vérification
   * associée (`email_verified_at`/`phone_verified_at` → NULL) : la
   * nouvelle valeur doit être re-vérifiée via `verify.use-case`.
   */
  @Patch(':id')
  @ApiOperation({
    summary: "Mise à jour d'un utilisateur",
    description:
      'Met à jour `fullName`, `email`, `phoneE164` ou `locale`. ' +
      "Modifier l'email ou le téléphone efface leur vérification.",
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateUserRequest })
  @ApiResponse({ status: 200, type: UserResponseClass })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  @ApiResponse({ status: 409, description: 'Email ou téléphone déjà utilisé' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateUserSchema)) body: UpdateUserDto,
  ): Promise<UserResponseClass> {
    return this.users.update(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // CHANGEMENT DE STATUT
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Change le statut d'un utilisateur (`active` / `locked` / `disabled`).
   *
   * Les transitions sont validées par le service :
   *   - `pending_verification` → `active` | `locked` | `disabled`
   *   - `active` → `locked` | `disabled`
   *   - `locked` → `active` | `disabled`
   *   - `disabled` → `active`
   *   - `anonymized` → aucune (terminal)
   */
  @Post(':id/status')
  @HttpCode(200)
  @ApiOperation({
    summary: "Changement de statut d'un utilisateur",
    description:
      'Transitions autorisées : pending_verification→active/locked/disabled, ' +
      'active→locked/disabled, locked→active/disabled, disabled→active, ' +
      'anonymized→(aucune). Motif journalisé dans `audit_events`.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ChangeUserStatusRequest })
  @ApiResponse({ status: 200, type: UserResponseClass })
  @ApiResponse({ status: 400, description: 'Transition invalide' })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async changeStatus(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ChangeUserStatusSchema))
    body: ChangeUserStatusDto,
  ): Promise<UserResponseClass> {
    return this.users.changeStatus(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ANONYMISATION RGPD
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Anonymise définitivement un utilisateur (RGPD).
   *
   * Efface `email`, `phone_e164`, `password_hash`, `identity_provider`,
   * `identity_subject` et passe le statut à `anonymized`.
   * **Irréversible** — le motif est journalisé.
   */
  @Post(':id/anonymize')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Anonymisation RGPD (irréversible)',
    description:
      'Efface toutes les données personnelles et passe le statut à ' +
      '`anonymized`. Opération idempotente si déjà anonymisé.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnonymizeUserRequest })
  @ApiResponse({ status: 200, type: UserResponseClass })
  @ApiResponse({ status: 404, description: 'Utilisateur introuvable' })
  async anonymize(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AnonymizeUserSchema)) body: AnonymizeUserDto,
  ): Promise<UserResponseClass> {
    return this.users.anonymize(ctx, id, body);
  }
}
