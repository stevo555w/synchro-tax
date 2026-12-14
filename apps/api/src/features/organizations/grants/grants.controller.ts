/**
 * Rôle : Contrôleur HTTP d'administration des access grants d'une
 * organisation — attribution et révocation de rôles staff, avec
 * périmètre de période comptable et durée de validité.
 *
 * Routes effectives (préfixe `v1` posé par `main.ts`) :
 *   - `GET    /v1/organizations/:organizationId/grants`                                    → liste paginée
 *   - `GET    /v1/organizations/:organizationId/grants/:grantId`
 *   - `POST   /v1/organizations/:organizationId/memberships/:membershipId/grants`           → attribution
 *   - `DELETE /v1/organizations/:organizationId/grants/:grantId`                            → révocation
 *
 * ⚠️ **Base path atypique** — `@Controller('organizations/:organizationId')`
 *    et non `organizations/:organizationId/grants`, car le
 *    `POST` create est **imbriqué sous le membership**
 *    (`/memberships/:membershipId/grants`). Le `membershipId`
 *    est extrait du **path**, jamais du body :
 *    `CreateAccessGrantSchema` ne le contient pas (`.strict()` →
 *    400 si présent). Chaque méthode préfixe son path complet
 *    (`grants` ou `memberships/:membershipId/grants`).
 *
 * ⚠️ **Contrôleur org-scoped** — les 3 guards globaux s'appliquent :
 *    - `SessionGuard` → pose `ctx.userId` + `ctx.user`
 *    - `OrganizationGuard` → résout `:organizationId`, pose
 *      `ctx.organizationId` + `ctx.organizationIds` + `ctx.membershipId`
 *    - `PermissionsGuard` → vérifie `@RequirePermission(...)` via
 *      `v_user_effective_permissions`
 *    Aucun `@UseGuards` local — les 3 guards sont `APP_GUARD`.
 *    **Attention** : `ctx.membershipId` correspond au membership du
 *    **appelant** (déduit du JWT), PAS au `:membershipId` cible du
 *    `POST create`. Ne pas confondre — la RLS de `access_grants`
 *    s'appuie sur l'appelant pour autoriser, et la FK
 *    `membership_id → organization_memberships` valide la cible.
 *
 * ⚠️ **Permissions** :
 *    - `GET /grants` → `MEMBERS_READ` (lecture des rôles)
 *    - `POST .../grants` → `MEMBERS_MANAGE` (attribuer un rôle)
 *    - `DELETE /grants/:id` → `MEMBERS_MANAGE` (révoquer)
 *
 * ⚠️ **Create — 3 validations en cascade** (côté `AccessGrantsService`) :
 *    1. **Rôle org-scoped** (`repo.findActiveRoleInOrg`) — 404 si
 *       introuvable ou custom d'une autre org, 400 si `scope=platform`.
 *    2. **Période cohérente** (`periodFrom ≤ periodTo`) — 400 sinon
 *       (défense en profondeur après le refine Zod).
 *    3. **Idempotence DB** — index unique partiel
 *       `access_grants_active_key` interdit un doublon actif identique
 *       → SQLSTATE 23505 → **409** via `ProblemDetailsFilter`.
 *
 * ⚠️ **Revoke — via `RevokeAccessUseCase`, PAS `svc.revoke`** :
 *    Le use-case journalise `reason` dans `audit_events.metadata` via
 *    `AuditInterceptor` (le service ignore `_dto.reason` — pas de
 *    colonne `revocation_reason` sur `access_grants`).
 *    **Garde-fou dernier `org_owner`** : le trigger DB
 *    `access_grants_keep_owner` refuse la révocation du dernier grant
 *    `org_owner` actif (SQLSTATE 23514 → **409**).
 *
 * ⚠️ **DELETE avec body** — non standard HTTP mais fonctionnel
 *    (axios/fetch/OpenAPI le supportent). `reason` obligatoire
 *    (3–200 chars, `.strict()`). Le `grantId` vient du path.
 *
 * Dépend de :
 *   - `./access-grants.service.ts` (`list`, `create`)
 *   - `../use-cases/revoke-access.use-case.ts` (`execute` — DELETE)
 *   - `./access-grants.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../organizations.permissions.ts` (constantes)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées :
 *   - `access_grants` (via service + use-case)
 *   - `organization_memberships` (via RLS policy de `access_grants`)
 *   - `roles` (via `findActiveRoleInOrg` — create uniquement)
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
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
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { ORGANIZATIONS_PERMISSIONS } from '../organizations.permissions';
import { RevokeAccessUseCase } from '../use-cases/revoke-access.use-case';
import {
  AccessGrantResponse,
  CreateAccessGrantRequest,
  CreateAccessGrantSchema,
  ListAccessGrantsQueryDto,
  ListAccessGrantsQuerySchema,
  ListAccessGrantsResponseDto,
  RevokeAccessGrantRequest,
  RevokeAccessGrantSchema,
  type CreateAccessGrantDto,
  type ListAccessGrantsQuery,
  type RevokeAccessGrantDto,
} from './grants.dto';
import { AccessGrantsService } from './grants.service';

/**
 * Contrôleur HTTP des access grants.
 *
 * Toutes les routes exigent une session valide + appartenance à
 * l'organisation (`OrganizationGuard`) + une permission (`PermissionsGuard`).
 *
 * ⚠️ Base path = `organizations/:organizationId` — le `:organizationId`
 *    est résolu par `OrganizationGuard` pour **chaque** méthode, y
 *    compris `POST`/`DELETE`. Les paths complets sont portés par les
 *    décorateurs `@Get`/`@Post`/`@Delete`.
 */
@ApiTags('organizations/grants')
@ApiCookieAuth('sessionCookie')
@Controller('organizations/:organizationId')
export class AccessGrantsController {
  constructor(
    private readonly svc: AccessGrantsService,
    private readonly revokeAccess: RevokeAccessUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/organizations/:organizationId/grants — liste
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des access grants de l'organisation courante.
   *
   * Filtres (`ListAccessGrantsQuerySchema`) :
   *   - `membershipId` — restreindre aux grants d'un membre précis
   *   - `roleId` — restreindre à un rôle précis
   *   - `status` (`active` | `revoked`) — absent = tous
   *   - `cursor` / `limit` (pagination keyset, tri `granted_at DESC, id DESC`)
   *
   * La RLS de `access_grants` filtre via
   * `membership_id IN (SELECT id FROM organization_memberships WHERE
   * organization_id = ANY(app_organization_ids()))` — un membre ne
   * voit que les grants des membreships de son org.
   *
   * @param ctx   Contexte org-scoped posé par `OrganizationGuard`
   * @param query Filtres validés par `ZodValidationPipe`
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws BadRequestException (400) si la query est invalide
   * @throws NotFoundException (404) si l'org est hors périmètre RLS
   */
  @Get('grants')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_READ)
  @ApiOperation({
    summary: 'Liste paginée des access grants',
    description:
      'Retourne les grants de l’organisation avec filtres (' +
      '`membershipId`, `roleId`, `status`) et pagination par curseur. ' +
      'Tri : `granted_at DESC, id DESC`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: ListAccessGrantsQueryDto })
  @ApiResponse({ status: 200, type: ListAccessGrantsResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.read` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou hors périmètre',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAccessGrantsQuerySchema))
    query: ListAccessGrantsQuery,
  ): Promise<ListAccessGrantsResponseDto> {
    return this.svc.list(ctx, query);
  }

  /**
   * Détail d'un **grant d'accès** de l'organisation courante.
   *
   * ⚠️ **Contrôle cross-tenant via JOIN** — le grant n'a pas
   *    `organizationId` direct (il référence `membershipId` qui
   *    référence `organizationId`). La vérification d'appartenance
   *    passe par un JOIN SQL (`repo.grantBelongsToOrganization`).
   *
   * @throws `NotFoundException` (404, `grants.not_found`).
   */
  @Get(':grantId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_READ)
  @ApiOperation({
    summary: 'Détail d’un grant d’accès',
    description:
      'Retourne un grant avec son membership, son rôle, sa période et ' +
      'son statut. Réservé à `members.read`.',
  })
  @ApiParam({ name: 'grantId', format: 'uuid' })
  @ApiResponse({ status: 200, type: AccessGrantResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission members.read requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Grant introuvable ou hors organisation',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('grantId', ParseUUIDPipe) grantId: string,
  ): Promise<AccessGrantResponse> {
    return this.svc.findById(ctx, grantId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/organizations/:organizationId/memberships/:membershipId/grants
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Attribue un rôle supplémentaire à un membre (create).
   *
   * Le `membershipId` vient du **path** (jamais du body).
   * `CreateAccessGrantSchema` (`.strict()`) rejette tout `membershipId`
   * dans le body → 400 — un client qui essaie d'imposer une cible
   * différente de celle du path est rejeté en amont.
   *
   * **Séquence côté service** :
   *   1. `repo.findActiveRoleInOrg(roleId, organizationId)` — 404 si
   *      rôle introuvable ou custom d'une autre org, 400 si
   *      `scope=platform`.
   *   2. Refine période — 400 si `periodTo < periodFrom`.
   *   3. INSERT `access_grants` — 409 si doublon actif identique
   *      (SQLSTATE 23505).
   *
   * **Champs optionnels** :
   *   - `periodFrom` / `periodTo` — bornes de la **période comptable**
   *     accessible (audit externe limité à l'exercice en cours).
   *     `null` des deux = pas de limite.
   *   - `validUntil` — date d'expiration de l'accès (indépendante de la
   *     période). `null` = jusqu'à révocation.
   *
   * **`grantedBy`** : posé par le service à `ctx.userId` (jamais dans
   * le body).
   *
   * @param ctx          Contexte org-scoped posé par `OrganizationGuard`
   * @param membershipId UUID du membership cible (path param)
   * @param body         Rôle + bornes de période (validés par Zod)
   * @returns Le DTO du grant créé (`status='active'`)
   *
   * @throws BadRequestException (400) si rôle plateforme, période
   *         incohérente, ou body invalide
   * @throws NotFoundException (404) si rôle introuvable/d'une autre org
   * @throws ConflictException (409) si un grant actif identique existe
   *         déjà (même `membership_id`, `role_id`, et bornes de
   *         période)
   * @throws InternalServerErrorException (500) si `ctx.userId` null
   *         (SessionGuard manquant — bug de câblage)
   */
  @Post('memberships/:membershipId/grants')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_MANAGE)
  @ApiOperation({
    summary: 'Attribuer un rôle à un membre',
    description:
      'Crée un access grant sur le membership ciblé. Le rôle doit être ' +
      'org-scoped (custom de cette org OU système). Les bornes de ' +
      'période limitent l’accès comptable, `validUntil` limite l’accès ' +
      'dans le temps. Doublon actif identique → 409.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({
    name: 'membershipId',
    format: 'uuid',
    description: 'UUID du membership auquel attribuer le rôle',
  })
  @ApiBody({ type: CreateAccessGrantRequest })
  @ApiResponse({
    status: 201,
    type: AccessGrantResponse,
    description: 'Grant créé (status=active)',
  })
  @ApiResponse({
    status: 400,
    description:
      'Rôle plateforme interdit, période incohérente, ou body invalide',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rôle introuvable, ou organisation hors périmètre',
  })
  @ApiResponse({
    status: 409,
    description: 'Grant actif identique déjà existant',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Param('membershipId') membershipId: string,
    @Body(new ZodValidationPipe(CreateAccessGrantSchema))
    body: CreateAccessGrantDto,
  ): Promise<AccessGrantResponse> {
    return this.svc.create(ctx, membershipId, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/organizations/:organizationId/grants/:grantId
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Révoque un access grant actif (statut `active → revoked`).
   *
   * ⚠️ **Via `RevokeAccessUseCase`, PAS `svc.revoke`** — le use-case
   *    produit l'audit trail via `AuditInterceptor` (le `reason` est
   *    journalisé dans `audit_events.metadata`, non persisté en base).
   *    Le service `AccessGrantsService.revoke(ctx, id, _dto)` ignore le
   *    motif (`_dto` préfixé d'un underscore) — utiliser le use-case
   *    garantit un audit cohérent.
   *
   * ⚠️ **Garde-fou dernier `org_owner`** : le trigger DB
   *    `access_grants_keep_owner` refuse la révocation du dernier grant
   *    `org_owner` actif → SQLSTATE 23514 → **409** via
   *    `ProblemDetailsFilter`.
   *
   * ⚠️ **Idempotent côté repo** : `WHERE status='active'` filtre les
   *    grants déjà révoqués — un second DELETE retourne **404**.
   *
   * ⚠️ **DELETE avec body** — non standard HTTP mais fonctionnel
   *    (axios/fetch/OpenAPI le supportent). `reason` obligatoire
   *    (3–200 chars, `.strict()`).
   *
   * @param ctx     Contexte org-scoped posé par `OrganizationGuard`
   * @param grantId UUID du grant à révoquer (path param)
   * @param body    `reason` — journalisé, non persisté
   * @returns Le DTO du grant révoqué (`status='revoked'`,
   *          `revokedAt`/`revokedBy` non null)
   *
   * @throws BadRequestException (400) si le body est invalide
   *         (`reason` manquant, trop court, ou champ inconnu)
   * @throws NotFoundException (404) si le grant est introuvable, déjà
   *         révoqué, ou hors périmètre RLS
   * @throws ConflictException (409) si le trigger
   *         `access_grants_keep_owner` rejette (dernier `org_owner`)
   * @throws InternalServerErrorException (500) si `ctx.userId` null
   *         (SessionGuard manquant — bug de câblage)
   */
  @Delete('grants/:grantId')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.MEMBERS_MANAGE)
  @ApiOperation({
    summary: 'Révoquer un access grant',
    description:
      'Révoque définitivement un grant (terminal). Le dernier ' +
      '`org_owner` actif ne peut pas être révoqué (trigger DB → 409). ' +
      'Le motif `reason` est journalisé dans `audit_events` mais non ' +
      'persisté en base.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'grantId', format: 'uuid' })
  @ApiBody({ type: RevokeAccessGrantRequest })
  @ApiResponse({
    status: 200,
    type: AccessGrantResponse,
    description: 'Grant révoqué (status=revoked)',
  })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Grant introuvable ou déjà révoqué',
  })
  @ApiResponse({
    status: 409,
    description: 'Dernier org_owner actif (trigger DB)',
  })
  async revoke(
    @CurrentContext() ctx: RequestContext,
    @Param('grantId') grantId: string,
    @Body(new ZodValidationPipe(RevokeAccessGrantSchema))
    body: RevokeAccessGrantDto,
  ): Promise<AccessGrantResponse> {
    return this.revokeAccess.execute(ctx, grantId, body);
  }
}
