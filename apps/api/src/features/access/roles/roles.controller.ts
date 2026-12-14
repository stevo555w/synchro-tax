/**
 * Rôle : Contrôleur HTTP du catalogue de rôles — sous
 * `/v1/access/roles/*`. Le préfixe `v1` est posé par `main.ts`.
 *
 * ⚠️ **Catalogue global système uniquement** :
 *    - **Lecture** (`GET`) : `SessionGuard`-only — tout utilisateur
 *      authentifié peut lire les rôles système globaux.
 *    - **Écriture** (`POST`/`PATCH`/`DELETE`/`PUT`) :
 *      `PlatformRoleGuard` (local `@UseGuards`) — admin plateforme
 *      uniquement.
 *
 * ⚠️ **Écriture plateforme** — `PlatformRoleGuard` exige un rôle plateforme
 *    actif et le `@RequirePermission('platform.manage_users')` est vérifié
 *    par le `PermissionsGuard` global depuis les assignations plateforme.
 *
 * ⚠️ **Rôles système** — le libellé et les permissions peuvent être
 *    administrés par un administrateur plateforme. Le code, la portée,
 *    l'organisation et le statut système restent immuables; la suppression
 *    est toujours refusée.
 *
 * ⚠️ **Ordre CRITIQUE des routes** :
 *    - `GET /system` et `GET /:roleId/permissions` DOIVENT être
 *      déclarés AVANT `GET /:id`.
 *    - Sinon NestJS matcherait `system` comme un `:id` → 404 silencieux.
 *
 * ⚠️ **Rôles personnalisés** — leurs lectures et mutations passent
 *    exclusivement par `/v1/organizations/:organizationId/roles`;
 *    l'administration plateforme y est limitée à la lecture.
 *
 * Dépend de :
 *   - `./roles.service.ts`
 *   - `./roles.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/decorators/require-permission.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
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
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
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
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  CreateRoleRequest,
  CreateRoleSchema,
  ListRolesQueryDto,
  ListRolesQuerySchema,
  ListRolesResponseDto,
  RolePermissionsResponseDto,
  RoleResponse,
  SetRolePermissionsRequest,
  SetRolePermissionsSchema,
  UpdateRoleRequest,
  UpdateRoleSchema,
  type CreateRoleDto,
  type ListRolesQuery,
  type SetRolePermissionsDto,
  type UpdateRoleDto,
} from './roles.dto';
import { RolesService } from './roles.service';

/**
 * Contrôleur HTTP du catalogue de rôles.
 *
 * Routes :
 *   - GET    /v1/access/roles                          — liste paginée
 *   - GET    /v1/access/roles/system                   — rôles système
 *   - GET    /v1/access/roles/:roleId/permissions     — codes associés
 *   - GET    /v1/access/roles/:id                      — détail
 *   - POST   /v1/access/roles                          — création d'un rôle système
 *   - PATCH  /v1/access/roles/:id                      — libellé d'un rôle système
 *   - DELETE /v1/access/roles/:id                      — suppression refusée dans le périmètre plateforme
 *   - PUT    /v1/access/roles/:id/permissions          — permissions d'un rôle système
 */
@ApiTags('access/roles')
@ApiCookieAuth('sessionCookie')
@Controller('access/roles')
export class RolesController {
  constructor(private readonly svc: RolesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  @Get()
  @ApiOperation({
    summary: 'Liste paginée des rôles système',
    description:
      'Retourne uniquement les rôles système globaux avec filtres ' +
      '(`scopeKind`, `q`) et pagination keyset. Tri : ' +
      '`createdAt DESC, id DESC`.',
  })
  @ApiQuery({ type: ListRolesQueryDto })
  @ApiResponse({ status: 200, type: ListRolesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListRolesQuerySchema))
    query: ListRolesQuery,
  ): Promise<ListRolesResponseDto> {
    return this.svc.list(ctx, {
      ...query,
      organizationId: undefined,
      isSystem: true,
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /system — rôles système
  // ══════════════════════════════════════════════════════════════════════════

  @Get('system')
  @ApiOperation({
    summary: 'Rôles système (modèles GUC)',
    description:
      'Retourne les 9 rôles système seedés (org_owner, org_admin, ' +
      'accountant, preparer, approver, viewer, platform_admin, ' +
      'rules_validator, support_agent) triés par `code ASC`. Pas de ' +
      'pagination.',
  })
  @ApiResponse({ status: 200, type: [RoleResponse] })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async listSystem(
    @CurrentContext() ctx: RequestContext,
  ): Promise<RoleResponse[]> {
    return this.svc.listSystem(ctx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:roleId/permissions — lecture seule
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne la liste des codes de permission assignés à un rôle.
   *
   * **Contrat** :
   *   - `permissionCodes` triés alphabétiquement (par le repo,
   *     `ORDER BY permission_code ASC`).
   *   - Tableau vide `[]` si le rôle existe mais n'a aucune
   *     permission assignée (état « rôle coquille », valide).
   *   - 404 si le rôle est introuvable ou hors périmètre RLS.
   *
   * ⚠️ **La réponse du GET et celle du PUT `/roles/:id/permissions`
   *    partagent le même format `{ roleId, permissionCodes[] }`** —
   *    le frontend peut traiter les deux avec le même code (voir
   *    JSDoc du DTO `RolePermissionsResponseDto`).
   *
   * ⚠️ **Aucune pagination** — un rôle porte au plus 36 permissions
   *    (catalogue entier). La liste complète tient dans un payload
   *    trivial.
   *
   * @param ctx    Contexte tenant — `userId` posé par `SessionGuard`
   * @param roleId UUID du rôle système global
   * @returns `{ roleId, permissionCodes[] }`
   *
   * @throws NotFoundException (404, `roles.not_found`) si le rôle
   *         n'existe pas, ou s'il est hors du périmètre RLS (rôle
   *         personnalisé; les rôles personnalisés utilisent
   *         `/v1/organizations/:organizationId/roles`)
   */
  @Get(':roleId/permissions')
  @ApiOperation({
    summary: 'Permissions d’un rôle',
    description:
      'Retourne la liste des codes de permission assignés au rôle ' +
      'identifié par `:roleId`, triés alphabétiquement. Renvoie un ' +
      'tableau vide si le rôle existe sans permission. Les modifications ' +
      'de rôles système utilisent PUT /v1/access/roles/:id/permissions; ' +
      'les rôles personnalisés sont gérés sous ' +
      '/v1/organizations/:organizationId/roles.',
  })
  @ApiParam({
    name: 'roleId',
    format: 'uuid',
    description: 'UUID du rôle système global',
  })
  @ApiResponse({
    status: 200,
    type: RolePermissionsResponseDto,
    description: 'Codes de permission du rôle (triés alphabétiquement)',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 404,
    description: 'Rôle introuvable ou hors du périmètre RLS',
  })
  async listByRole(
    @CurrentContext() ctx: RequestContext,
    @Param('roleId') roleId: string,
  ): Promise<RolePermissionsResponseDto> {
    return this.svc.listSystemRolePermissions(ctx, roleId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:id — détail (DYNAMIQUE — DERNIER)
  // ══════════════════════════════════════════════════════════════════════════

  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’un rôle',
    description: 'Retourne un rôle système global par son UUID.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RoleResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 404, description: 'Rôle introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RoleResponse> {
    return this.svc.findSystemById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_users')
  @ApiOperation({
    summary: 'Créer un rôle système (admin plateforme)',
    description:
      'Crée un modèle système global (`isSystem=true`, `organizationId=null`) ' +
      'de portée plateforme uniquement. Les rôles organisationnels sont ' +
      'créés exclusivement dans leur périmètre. Requiert ' +
      '`platform.manage_users` et un rôle plateforme actif.',
  })
  @ApiBody({ type: CreateRoleRequest })
  @ApiResponse({ status: 201, type: RoleResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({
    status: 409,
    description: 'Code déjà existant pour ce scope',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateRoleSchema))
    body: CreateRoleDto,
  ): Promise<RoleResponse> {
    return this.svc.createSystem(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:id — mise à jour (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Patch(':id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_users')
  @ApiOperation({
    summary: 'Mettre à jour le libellé d’un rôle (admin plateforme)',
    description:
      'Met à jour le libellé d’un rôle système uniquement. Les rôles ' +
      'personnalisés sont gérés dans organizations/:organizationId/roles. ' +
      'Le code, la portée, ' +
      'l’organisation et le statut système restent inchangés.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateRoleRequest })
  @ApiResponse({ status: 200, type: RoleResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif requis ou rôle personnalisé géré par son organisation',
  })
  @ApiResponse({ status: 404, description: 'Rôle introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateRoleSchema))
    body: UpdateRoleDto,
  ): Promise<RoleResponse> {
    return this.svc.update(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:id — refusée dans le périmètre plateforme
  // ══════════════════════════════════════════════════════════════════════════

  @Delete(':id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_users')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Refuser la suppression d’un rôle hors organisation',
    description:
      'Les rôles système sont immuables et ne peuvent pas être supprimés. ' +
      'Les rôles personnalisés sont supprimés dans ' +
      'organizations/:organizationId/roles/:roleId; aucune ' +
      'suppression forcée n’est disponible.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Rôle introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Suppression d’un rôle système interdite',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.svc.delete(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PUT /:id/permissions — remplace les permissions (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Put(':id/permissions')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_users')
  @ApiOperation({
    summary: 'Remplacer les permissions d’un rôle système (admin plateforme)',
    description:
      'Remplace ATOMIQUEMENT la liste complète des permissions du rôle ' +
      '(DELETE + INSERT transactionnel). Cette route ne gère que les rôles ' +
      'système; les rôles personnalisés passent par ' +
      '/v1/organizations/:organizationId/roles/:roleId/permissions. ' +
      'Les permissions doivent avoir le même scope que le rôle. ' +
      'Tableau vide = dépouiller le rôle. Requiert un rôle plateforme actif ' +
      'et `platform.manage_users`.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: SetRolePermissionsRequest })
  @ApiResponse({ status: 200, type: RolePermissionsResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Body invalide OU code de permission inexistant',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Rôle introuvable' })
  async setPermissions(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(SetRolePermissionsSchema))
    body: SetRolePermissionsDto,
  ): Promise<RolePermissionsResponseDto> {
    return this.svc.setPermissions(ctx, id, body);
  }
}
