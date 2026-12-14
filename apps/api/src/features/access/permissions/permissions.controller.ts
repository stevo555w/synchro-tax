/**
 * Rôle : Contrôleur HTTP d'administration du catalogue de permissions
 * (`/v1/access/permissions/*`). Le préfixe `v1` est posé par `main.ts`.
 *
 * ⚠️ **Table globale plateforme-managed** :
 *    - **Lecture** (`GET`) : `SessionGuard`-only, **aucun**
 *      `@RequirePermission` — tout utilisateur authentifié peut lire
 *      le catalogue pour construire l'UI de gestion des rôles (le
 *      catalogue ne contient aucune donnée sensible : juste des
 *      codes et des descriptions publiques).
 *    - **Écriture** (`POST`/`PATCH`/`DELETE`) : `PlatformRoleGuard`
 *      (local `@UseGuards`) + `@RequirePermission('platform.manage_references')`
 *      **documentaire**.
 *
 * ⚠️ **`@RequirePermission` sur ce module = documentation-only** :
 *    `PermissionsGuard` (global) lit `@RequirePermission(...)` puis
 *    vérifie `ctx.membershipId !== null`. Or, sur ce contrôleur, il
 *    n'y a **pas de `:organizationId`** dans le path → `OrganizationGuard`
 *    est no-op → `ctx.membershipId = null` → `PermissionsGuard`
 *    **court-circuite la vérification**. C'est **volontaire** : les
 *    routes plateforme utilisent `PlatformRoleGuard` (guard local,
 *    vérifie `platform_role_assignments` en base) au lieu d'un
 *    `@RequirePermission` org-scoped.
 *
 *    Le `@RequirePermission('platform.manage_references')` est posé
 *    **pour la documentation Swagger** (référence lisible côté
 *    frontend) et **pour un futur refactor** (si `PermissionsGuard`
 *    venait à gérer les permissions plateforme, le code serait déjà
 *    en place). Retirer ce décorateur ne change pas le comportement
 *    runtime.
 *
 * ⚠️ **Ordre CRITIQUE** : `catalog` (statique) DOIT être déclaré
 *    AVANT `:code` (dynamique) — sinon NestJS matcherait `catalog`
 *    comme un code, ce qui échouerait silencieusement (aucune
 *    permission nommée `catalog`).
 *
 * ⚠️ **Pas de `:id` (UUID)** — la PK de `permissions` est `code`
 *    (string). Le path param est `:code`.
 *
 * Dépend de :
 *   - `./permissions.service.ts`
 *   - `./permissions.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/decorators/require-permission.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `permissions` (via service → repo).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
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
  CreatePermissionRequest,
  CreatePermissionSchema,
  ListPermissionsQueryDto,
  ListPermissionsQuerySchema,
  ListPermissionsResponseDto,
  PermissionResponse,
  UpdatePermissionRequest,
  UpdatePermissionSchema,
  type CreatePermissionDto,
  type ListPermissionsQuery,
  type UpdatePermissionDto,
} from './permissions.dto';
import { PermissionsService } from './permissions.service';

/**
 * Contrôleur HTTP d'administration du catalogue de permissions.
 *
 * Routes :
 *   - GET    /v1/access/permissions           — liste paginée
 *   - GET    /v1/access/permissions/catalog   — catalogue complet
 *   - GET    /v1/access/permissions/:code     — détail
 *   - POST   /v1/access/permissions           — création (PlatformRoleGuard)
 *   - PATCH  /v1/access/permissions/:code     — mise à jour (PlatformRoleGuard)
 *   - DELETE /v1/access/permissions/:code     — suppression (PlatformRoleGuard, 204)
 */
@ApiTags('access/permissions')
@ApiCookieAuth('sessionCookie')
@Controller('access/permissions')
export class PermissionsController {
  constructor(private readonly svc: PermissionsService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/access/permissions — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée du catalogue de permissions.
   *
   * Filtres : `scopeKind`, `q`. Tri : `code ASC`. Curseur brut
   * (dernier code de la page précédente).
   *
   * ⚠️ **`SessionGuard`-only** — aucune permission requise : tout
   *    utilisateur authentifié peut lister le catalogue.
   */
  @Get()
  @ApiOperation({
    summary: 'Liste paginée des permissions',
    description:
      'Retourne le catalogue de permissions avec filtres (`scopeKind`, ' +
      '`q`) et pagination keyset. Tri : `code ASC`. Endpoint ' +
      'authentifié — toute session valide suffit.',
  })
  @ApiQuery({ type: ListPermissionsQueryDto })
  @ApiResponse({ status: 200, type: ListPermissionsResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListPermissionsQuerySchema))
    query: ListPermissionsQuery,
  ): Promise<ListPermissionsResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/access/permissions/catalog — catalogue complet (AVANT :code)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne **toutes** les permissions (sans pagination), triées par
   * `code ASC`.
   *
   * Utilisé par le frontend pour hydrater l'UI de gestion des rôles
   * (cases à cocher par rôle) — un seul appel suffit.
   *
   * ⚠️ **Statique — DOIT être déclaré AVANT `:code`** dans le fichier
   *    (NestJS matche `catalog` comme un code sinon → 404 silencieux).
   */
  @Get('catalog')
  @ApiOperation({
    summary: 'Catalogue complet des permissions',
    description:
      'Retourne les 36 permissions actuelles (ou plus après ajout de ' +
      'features) sans pagination, triées par `code ASC`. Utilisé par ' +
      'le frontend pour construire l’UI de gestion des rôles.',
  })
  @ApiResponse({
    status: 200,
    type: [PermissionResponse],
    description: 'Catalogue complet',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async catalog(
    @CurrentContext() ctx: RequestContext,
  ): Promise<PermissionResponse[]> {
    return this.svc.listAll(ctx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/access/permissions/:code — détail (DYNAMIQUE — DERNIER)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une permission par son code (`domaine.verbe`).
   *
   * @throws NotFoundException (404) si le code n'existe pas
   */
  @Get(':code')
  @ApiOperation({
    summary: 'Détail d’une permission',
    description:
      'Retourne la permission identifiée par `:code` (format ' +
      '`domaine.verbe`, ex. `organization.read`).',
  })
  @ApiParam({
    name: 'code',
    description: 'Code au format `domaine.verbe`',
    example: 'organization.read',
  })
  @ApiResponse({ status: 200, type: PermissionResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 404, description: 'Permission introuvable' })
  async findByCode(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<PermissionResponse> {
    return this.svc.findByCode(ctx, code);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/access/permissions — création (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle permission dans le catalogue.
   *
   * ⚠️ **`PlatformRoleGuard`** — l'admin plateforme DOIT avoir un rôle
   *    `platform` actif (`platform_role_assignments.revoked_at IS NULL`).
   *
   * ⚠️ **`@RequirePermission('platform.manage_references')` =
   *    documentaire** — `PermissionsGuard` est no-op sur les routes
   *    plateforme (`ctx.membershipId = null`). Le seul guard actif
   *    est `PlatformRoleGuard` (local).
   *
   * ⚠️ **Convention `platform.*` → `scopeKind='platform'`** — vérifiée
   *    par le `.refine()` de `CreatePermissionSchema`. Un code
   *    `platform.xxx` avec `scopeKind='organization'` → **400**.
   *
   * @throws ConflictException (409) si `code` existe déjà
   * @throws ForbiddenException (403) si pas de rôle plateforme actif
   */
  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer une permission (admin plateforme)',
    description:
      'Ajoute une permission au catalogue. Convention : préfixe ' +
      '`platform.` → `scopeKind=platform`, sinon `scopeKind=organization`. ' +
      'Requiert un rôle plateforme actif (`PlatformRoleGuard`).',
  })
  @ApiBody({ type: CreatePermissionRequest })
  @ApiResponse({ status: 201, type: PermissionResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 409, description: 'Code déjà existant' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreatePermissionSchema))
    body: CreatePermissionDto,
  ): Promise<PermissionResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/access/permissions/:code — mise à jour (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour la `description` d'une permission (`code` et
   * `scopeKind` sont immuables).
   *
   * @throws NotFoundException (404) si le code n'existe pas
   * @throws ForbiddenException (403) si pas de rôle plateforme actif
   */
  @Patch(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour une permission (admin plateforme)',
    description:
      'Met à jour la description d’une permission. Le `code` et le ' +
      '`scopeKind` sont immuables. Requiert un rôle plateforme actif.',
  })
  @ApiParam({ name: 'code' })
  @ApiBody({ type: UpdatePermissionRequest })
  @ApiResponse({ status: 200, type: PermissionResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Permission introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
    @Body(new ZodValidationPipe(UpdatePermissionSchema))
    body: UpdatePermissionDto,
  ): Promise<PermissionResponse> {
    return this.svc.update(ctx, code, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/access/permissions/:code — suppression (PlatformRoleGuard, 204)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Supprime définitivement une permission du catalogue.
   *
   * ⚠️ **FK bloquante** — si la permission est référencée par au moins
   *    un rôle (`role_permissions.permission_code`), la suppression
   *    échoue en SQLSTATE 23503 → **409 Conflict** via le filtre.
   *
   * @throws NotFoundException (404) si le code n'existe pas
   * @throws ConflictException (409) si la permission est référencée
   * @throws ForbiddenException (403) si pas de rôle plateforme actif
   */
  @Delete(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une permission (admin plateforme)',
    description:
      'Supprime une permission du catalogue. Échoue (409) si elle est ' +
      'encore référencée par au moins un rôle. Requiert un rôle ' +
      'plateforme actif.',
  })
  @ApiParam({ name: 'code' })
  @ApiResponse({ status: 204, description: 'Permission supprimée' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Permission introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Permission référencée par un rôle',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<void> {
    return this.svc.delete(ctx, code);
  }
}
