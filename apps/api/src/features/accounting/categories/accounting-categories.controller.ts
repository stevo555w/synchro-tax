/**
 * Rôle : Contrôleur HTTP du catalogue de catégories comptables — sous
 * `/v1/accounting/categories`. Le préfixe `v1` est posé par `main.ts`.
 *
 * ⚠️ **Route org-scoped sans `:organizationId` dans le path** — le
 *    contexte org est posé par `SessionGuard` (depuis la session —
 *    `user_sessions.organization_id` + `organization_memberships.id`).
 *    Toutes les requêtes sont donc filtrées par la RLS sur
 *    `organization_id = ANY(app_organization_ids())`. Le client qui
 *    veut consulter une autre org doit switcher de session (login sur
 *    le slug correspondant).
 *
 * ⚠️ **Guards** :
 *    - `SessionGuard` (global) — `ctx.userId` + `ctx.user` +
 *      `ctx.organizationId` + `ctx.membershipId` + `ctx.sessionId`
 *      posés depuis la session. Sans cookie → 401.
 *    - `OrganizationGuard` (global) — **no-op** (pas de
 *      `:organizationId` dans le path).
 *    - `PermissionsGuard` (global) — lit `@RequirePermission(...)` et
 *      vérifie que le membre possède la permission via
 *      `v_user_effective_permissions`. Si `ctx.organizationId` est
 *      null (session sans org) → 403 (fail-closed).
 *
 * ⚠️ **`@RequirePermission` sur TOUTES les routes** :
 *    - `GET` → `ACCOUNTING_PERMISSIONS.ACCOUNTING_READ`
 *    - `POST` / `PATCH` / `DELETE` → `ACCOUNTING_PERMISSIONS.ACCOUNTING_WRITE`
 *
 * ⚠️ **Pas de use-case pour ce module** — les catégories sont de la
 *    configuration CRUD pure. Le contrôleur appelle le service
 *    directement, qui délègue au repo. Aucune orchestration
 *    multi-table, aucun audit obligatoire (une catégorie est une ligne
 *    de config, pas une opération financière).
 *
 * ⚠️ **`DELETE` — hard DELETE** — la FK
 *    `accounting_entries_category_id_organization_id_fkey` (NO ACTION)
 *    bloque la suppression si la catégorie est référencée → SQLSTATE
 *    23503 → **409** via le filtre global. Pour « retirer » la
 *    catégorie d'usage sans la supprimer : `PATCH { isActive: false }`.
 *
 * ⚠️ **Ordre CRITIQUE** : aucune route statique ici (pas de
 *    `/catalog`, `/enabled`, etc.) — `:id` est la seule route
 *    dynamique. L'ordre de déclaration n'a donc pas d'impact (mais
 *    reste cohérent : statiques avant dynamiques si un jour une route
 *    statique est ajoutée).
 *
 * Dépend de :
 *   - `./accounting-categories.service.ts`
 *   - `./accounting-categories.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../accounting.permissions.ts` (constantes `ACCOUNTING_PERMISSIONS`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `accounting_categories` (via service → repo).
 *
 * Migrations d'origine :
 *   - `0004_accounting`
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
import { ACCOUNTING_PERMISSIONS } from '../accounting.permissions';
import {
  AccountingCategoryResponse,
  CreateAccountingCategoryRequest,
  CreateAccountingCategorySchema,
  ListAccountingCategoriesQueryDto,
  ListAccountingCategoriesQuerySchema,
  ListAccountingCategoriesResponseDto,
  UpdateAccountingCategoryRequest,
  UpdateAccountingCategorySchema,
  type CreateAccountingCategoryDto,
  type ListAccountingCategoriesQuery,
  type UpdateAccountingCategoryDto,
} from './accounting-categories.dto';
import { AccountingCategoriesService } from './accounting-categories.service';

/**
 * Contrôleur HTTP du catalogue de catégories comptables.
 *
 * Routes :
 *   - GET    /v1/accounting/categories            — liste paginée
 *   - GET    /v1/accounting/categories/:id        — détail
 *   - POST   /v1/accounting/categories            — création
 *   - PATCH  /v1/accounting/categories/:id        — mise à jour partielle
 *   - DELETE /v1/accounting/categories/:id        — suppression (204)
 */
@ApiTags('accounting/categories')
@ApiCookieAuth('sessionCookie')
@Controller('accounting/categories')
export class AccountingCategoriesController {
  constructor(private readonly svc: AccountingCategoriesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/categories — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des catégories comptables de l'organisation courante.
   *
   * Filtres : `kind` (income/expense), `isActive` (true/false), `q`
   * (recherche ILIKE sur `label` + `code`). Tri : `created_at DESC,
   * id DESC`. Curseur opaque base64url.
   *
   * @throws UnauthorizedException (401) si pas de session
   * @throws ForbiddenException (403) si `accounting.read` absent
   */
  @Get()
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Liste paginée des catégories comptables',
    description:
      'Retourne les catégories de l’organisation courante avec filtres ' +
      '(`kind`, `isActive`, `q`) et pagination keyset. Tri : ' +
      '`createdAt DESC, id DESC`.',
  })
  @ApiQuery({ type: ListAccountingCategoriesQueryDto })
  @ApiResponse({ status: 200, type: ListAccountingCategoriesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAccountingCategoriesQuerySchema))
    query: ListAccountingCategoriesQuery,
  ): Promise<ListAccountingCategoriesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/categories/:id — détail
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le détail d'une catégorie par son UUID.
   *
   * @throws NotFoundException (404) si introuvable ou hors périmètre RLS
   */
  @Get(':id')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Détail d’une catégorie comptable',
    description:
      'Retourne la catégorie identifiée par `:id` (code, label, kind, ' +
      'isActive, createdAt).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AccountingCategoryResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  @ApiResponse({ status: 404, description: 'Catégorie introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountingCategoryResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/accounting/categories — création
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle catégorie dans l'organisation courante.
   *
   * @throws ConflictException (409) si `(kind, code)` existe déjà dans
   *         l'organisation (23505 mappé par le filtre global)
   */
  @Post()
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Créer une catégorie comptable',
    description:
      'Ajoute une catégorie (income ou expense) au catalogue de ' +
      'l’organisation courante. Le code est unique par couple ' +
      '`(kind, code)` — un doublon retourne 409.',
  })
  @ApiBody({ type: CreateAccountingCategoryRequest })
  @ApiResponse({ status: 201, type: AccountingCategoryResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.write` absente',
  })
  @ApiResponse({
    status: 409,
    description: 'Code déjà utilisé pour ce `kind` dans l’organisation',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateAccountingCategorySchema))
    body: CreateAccountingCategoryDto,
  ): Promise<AccountingCategoryResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/accounting/categories/:id — mise à jour partielle
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel des propriétés modifiables. `kind`, `code` et la portée
   * de la catégorie restent immuables.
   *
   * @throws NotFoundException (404) si introuvable
   */
  @Patch(':id')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Mettre à jour une catégorie comptable',
    description:
      'Patch partiel du libellé, de l’activation et des paramètres ' +
      'comptables. Le kind, le code et la portée restent immuables. ' +
      'Body vide accepté (idempotent).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateAccountingCategoryRequest })
  @ApiResponse({ status: 200, type: AccountingCategoryResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.write` absente',
  })
  @ApiResponse({ status: 404, description: 'Catégorie introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateAccountingCategorySchema))
    body: UpdateAccountingCategoryDto,
  ): Promise<AccountingCategoryResponse> {
    return this.svc.update(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/accounting/categories/:id — suppression (204)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Supprime définitivement une catégorie (hard DELETE).
   *
   * @throws NotFoundException (404) si introuvable
   * @throws ConflictException (409) si la catégorie est référencée par
   *         au moins une écriture (23503 mappé par le filtre global)
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Supprimer une catégorie comptable',
    description:
      'Supprime définitivement la catégorie. Échoue (409) si elle est ' +
      'encore référencée par au moins une écriture — préférer ' +
      '`PATCH { isActive: false }` pour la retirer d’usage.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Catégorie supprimée' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.write` absente',
  })
  @ApiResponse({ status: 404, description: 'Catégorie introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Catégorie référencée par au moins une écriture',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.svc.delete(ctx, id);
  }
}
