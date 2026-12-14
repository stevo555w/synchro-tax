/**
 * Routes HTTP des catégories globales et de leurs sélections organisationnelles.
 * Les opérations du référentiel partagé utilisent `/v1/marketplace/global-categories`;
 * les opérations propres à une organisation restent sous
 * `/v1/marketplace/categories`.
 *
 * Les routes `tree` doivent rester déclarées avant les routes `:id`. Le retrait
 * d'une définition est un soft-disable; le retrait d'une sélection est distinct
 * (`DELETE /marketplace/categories/:id/selection`).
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
import { MARKETPLACE_PERMISSIONS } from '../marketplace.permissions';
import {
  CategoryResponse,
  CategoryTreeResponseDto,
  CreateCategoryRequest,
  CreateCategorySchema,
  GetCategoryTreeQueryDto,
  GetCategoryTreeQuerySchema,
  ListCategoriesQueryDto,
  ListCategoriesQuerySchema,
  ListCategoriesResponseDto,
  UpdateCategoryRequest,
  UpdateCategorySchema,
  type CreateCategoryDto,
  type GetCategoryTreeQuery,
  type ListCategoriesQuery,
  type UpdateCategoryDto,
} from './categories.dto';
import { CategoriesService } from './categories.service';

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP des catégories hiérarchiques de la marketplace.
 *
 * ⚠️ **Ordre des méthodes critique** — les routes `tree` avant les
 *    routes `:id`, pour les chemins organisationnels et globaux.
 *
 * **Accès** :
 *   - lecture plateforme et CRUD global : rôle plateforme et permission
 *     `platform.manage_references`;
 *   - lecture des catégories sélectionnées/disponibles : permission
 *     `marketplace.read` dans l'organisation courante;
 *   - sélection/désélection : permission `marketplace.write` dans
 *     l'organisation courante.
 *
 */
@ApiCookieAuth('sessionCookie')
@ApiTags('marketplace/categories')
@Controller()
export class CategoriesController {
  constructor(private readonly svc: CategoriesService) {}

  /**
   * Retourne l'arbre complet du référentiel global pour l'administration.
   *
   * @param ctx Contexte authentifié; le guard exige un rôle plateforme et
   *            `platform.manage_references`.
   * @param query Limite de profondeur et choix d'inclure les catégories
   *              désactivées, validés par `GetCategoryTreeQuerySchema`.
   * @returns Arbre global (`items`) avec les enfants récursifs.
   * @throws BadRequestException si un filtre de query est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si le rôle ou la permission plateforme manque.
   */
  @Get('marketplace/global-categories/tree')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Arbre du référentiel global de catégories',
    description:
      'Retourne les racines et descendants du référentiel global. ' +
      '`includeInactive` vaut `false` par défaut; `maxDepth` est borné ' +
      'de 1 à 10. Réservé au rôle plateforme avec ' +
      '`platform.manage_references`.',
  })
  @ApiQuery({ type: GetCategoryTreeQueryDto })
  @ApiResponse({
    status: 200,
    type: CategoryTreeResponseDto,
    description: 'Arbre global des catégories.',
  })
  @ApiResponse({ status: 400, description: 'Filtres de query invalides.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme ou permission `platform.manage_references` absent.',
  })
  findGlobalTree(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(GetCategoryTreeQuerySchema))
    query: GetCategoryTreeQuery,
  ): Promise<CategoryTreeResponseDto> {
    return this.svc.findTreeForPlatform(ctx, query);
  }

  /**
   * Retourne une page du référentiel global, sans filtre de sélection
   * organisationnelle.
   *
   * @param ctx Contexte authentifié; le guard exige un rôle plateforme et
   *            `platform.manage_references`.
   * @param query Filtres et curseur de pagination keyset validés par
   *              `ListCategoriesQuerySchema`; `isActive` absent inclut
   *              les catégories actives et désactivées.
   * @returns Page plate `{ items, nextCursor }`; `nextCursor` est `null`
   *          lorsqu'il n'y a pas de page suivante.
   * @throws BadRequestException si un filtre ou le curseur est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si le rôle ou la permission plateforme manque.
   */
  @Get('marketplace/global-categories')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Lister les catégories globales',
    description:
      'Liste paginée du référentiel complet, indépendant des sélections ' +
      'd’organisation. `parentId`, `isActive`, `search`, `cursor` et `limit` ' +
      'sont optionnels. Sans `isActive`, les catégories inactives sont aussi ' +
      'retournées. Permission requise : `platform.manage_references`.',
  })
  @ApiQuery({ type: ListCategoriesQueryDto })
  @ApiResponse({
    status: 200,
    type: ListCategoriesResponseDto,
    description: 'Page du référentiel global et curseur suivant éventuel.',
  })
  @ApiResponse({ status: 400, description: 'Filtres de query invalides.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme ou permission `platform.manage_references` absent.',
  })
  listGlobal(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListCategoriesQuerySchema))
    query: ListCategoriesQuery,
  ): Promise<ListCategoriesResponseDto> {
    return this.svc.listForPlatform(ctx, query);
  }

  /**
   * Retourne une catégorie globale par UUID, qu'elle soit active ou non.
   *
   * @param ctx Contexte authentifié; le guard exige un rôle plateforme et
   *            `platform.manage_references`.
   * @param id UUID de la définition globale; validé par `ParseUUIDPipe`.
   * @returns DTO complet de la catégorie (11 champs, sans portée
   *          organisationnelle).
   * @throws BadRequestException si `id` n'est pas un UUID.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si le rôle ou la permission plateforme manque.
   * @throws NotFoundException si la catégorie n'existe pas.
   */
  @Get('marketplace/global-categories/:id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Détail d’une catégorie globale',
    description:
      'Retourne une définition globale par UUID, y compris si elle est ' +
      'désactivée. Réservé au rôle plateforme avec ' +
      '`platform.manage_references`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de la définition globale.',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiResponse({
    status: 200,
    type: CategoryResponse,
    description: 'Définition globale retournée.',
  })
  @ApiResponse({ status: 400, description: '`id` n’est pas un UUID valide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme ou permission `platform.manage_references` absent.',
  })
  @ApiResponse({
    status: 404,
    description: 'Catégorie globale introuvable — `categories.not_found`.',
  })
  findGlobalById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CategoryResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/marketplace/categories/tree — arbre complet
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge l'arbre complet des catégories (racines + descendants
   * récursifs jusqu'à `maxDepth`).
   *
   * ⚠️ **ORDRE CRITIQUE — DÉCLARÉ AVANT `findById`** — `tree` est un
   *    segment statique qui serait matché par `GET /:id` si `findById`
   *    était déclaré en premier. Résultat : `:id = 'tree'` →
   *    `ParseUUIDPipe` → 400. En déclarant `findTree` AVANT, la route
   *    `/tree` gagne et n'est jamais interprétée comme UUID.
   *
   * ⚠️ **Pas de pagination** — l'arbre est borné par `maxDepth` ≤ 10
   *    (protection anti-DoS). Le client explore les branches
   *    naturellement. Payload borné à ~500 catégories × ~400 octets =
   *    ~200 Ko max (sous la limite NestJS 10 Mo).
   *
   * ⚠️ **Construction 2 passes côté service** — le repo retourne une
   *    liste plate triée `(depth, sort_order, name, id)`. Le service
   *    construit l'arbre en O(n) (Map + attachement).
   *
   * ⚠️ **`includeInactive`** — par défaut `false` (arbre actif
   *    uniquement). `true` inclut les catégories désactivées. Utile
   *    pour l'admin qui veut voir l'historique complet.
   *
   * @param ctx   Contexte requête (org-scoped)
   * @param query Filtres validés par `GetCategoryTreeQuerySchema`
   * @returns     `{ items }` — arbre complet (racines en tête, chaque
   *              nœud avec `children[]` récursifs)
   *
   * @throws ForbiddenException (403, `marketplace.read`) si permission
   *         absente
   */
  @Get('marketplace/categories/tree')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Arbre complet des catégories (racines + descendants)',
    description:
      'Retourne la hiérarchie des catégories en une seule requête ' +
      '(`WITH RECURSIVE`). Filtres : `includeInactive` (défaut `false`), ' +
      '`maxDepth` (1–10, défaut 5). Pas de pagination — arbre borné.',
  })
  @ApiQuery({ type: GetCategoryTreeQueryDto })
  @ApiResponse({
    status: 200,
    type: CategoryTreeResponseDto,
    description: 'Arbre complet des catégories',
  })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente',
  })
  async findTree(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(GetCategoryTreeQuerySchema))
    query: GetCategoryTreeQuery,
  ): Promise<CategoryTreeResponseDto> {
    return this.svc.findTree(ctx, query);
  }

  /**
   * Liste les catégories globales que l'organisation courante n'a pas encore
   * sélectionnées et dont le parent est déjà sélectionné (sauf pour une
   * catégorie racine).
   *
   * @param ctx Contexte de l'organisation courante; requiert
   *            `marketplace.read`.
   * @param query Filtres et pagination. Si `isActive` est absent, seules les
   *              catégories actives sont proposées.
   * @returns Page plate `{ items, nextCursor }` des catégories sélectionnables.
   * @throws BadRequestException si un filtre ou le curseur est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si `marketplace.read` est absent.
   */
  @Get('marketplace/categories/available')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Lister les catégories globales disponibles à la sélection',
    description:
      'Retourne les définitions globales non sélectionnées par ' +
      'l’organisation courante. Une sous-catégorie n’est disponible que si ' +
      'son parent est sélectionné. `isActive` absent signifie actives ' +
      'seulement. Requiert `marketplace.read`.',
  })
  @ApiQuery({ type: ListCategoriesQueryDto })
  @ApiResponse({
    status: 200,
    type: ListCategoriesResponseDto,
    description: 'Page de catégories disponibles et curseur suivant éventuel.',
  })
  @ApiResponse({ status: 400, description: 'Filtres de query invalides.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente.',
  })
  async listAvailable(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListCategoriesQuerySchema))
    query: ListCategoriesQuery,
  ): Promise<ListCategoriesResponseDto> {
    return this.svc.listAvailable(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/marketplace/categories/:id — détail
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Détail d'une catégorie par UUID.
   *
   * ⚠️ **DÉCLARÉ APRÈS `findTree`** — évite que `GET /tree` soit
   *    capté comme `:id = 'tree'` (voir §Ordre critique du header).
   *
   * ⚠️ **Inclut les catégories désactivées** — la route ne filtre pas
   *    sur `isActive`. Utile pour l'audit / la réactivation.
   *
   * @param ctx Contexte requête
   * @param id  UUID de la catégorie (validé par `ParseUUIDPipe` — 400
   *            si mal formé, émis AVANT le handler)
   * @returns   Le DTO catégorie complet (11 champs)
   *
   * @throws NotFoundException (404, `categories.not_found`) si
   *         introuvable ou hors périmètre RLS
   */
  @Get('marketplace/categories/:id')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Détail d’une catégorie',
    description:
      'Retourne la catégorie identifiée par `:id`. Inclut les ' +
      'catégories désactivées (audit / réactivation).',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de la catégorie',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiResponse({
    status: 200,
    type: CategoryResponse,
    description: 'Catégorie retournée',
  })
  @ApiResponse({ status: 400, description: '`id` n’est pas un UUID valide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Catégorie introuvable — code `categories.not_found`',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CategoryResponse> {
    return this.svc.findSelectedById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/marketplace/categories — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des catégories sélectionnées par l'organisation courante.
   *
   * ⚠️ **Tri keyset `(sortOrder ASC, name ASC, id ASC)`** — ordre
   *    éditorial, puis alphabétique, puis tie-breaker stable. Curseur
   *    opaque base64url (module-local `categories`).
   *
   * ⚠️ **`parentId` — 3 états** :
   *      - absent → toutes les catégories (racines + enfants)
   *      - `?parentId=null` ou `?parentId=` (vide) → racines uniquement
   *      - `?parentId=<uuid>` → enfants directs
   *
   * ⚠️ **`isActive` absent = TOUTES** — l'admin veut voir les
   *    catégories désactivées pour les réactiver. Un client
   *    `catalog-items` (formulaire de création) passera
   *    `isActive: true` pour ne proposer que les sélectionnables.
   *
   * ⚠️ **`search`** — ILIKE sur `name` et `code`. Pas d'index trigram
   *    côté DB (catégories < 100 par org typique), scan séquentiel
   *    acceptable.
   *
   * @param ctx   Contexte requête
   * @param query Filtres validés par `ListCategoriesQuerySchema`
   * @returns     `{ items, nextCursor }` — projection plate
   *              `CategoryResponse` (pas d'arbre — utiliser `/tree`
   *              pour la hiérarchie)
   *
   * @throws ForbiddenException (403, `marketplace.read`) si permission
   *         absente
   */
  @Get('marketplace/categories')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Liste paginée des catégories (plates)',
    description:
      'Retourne les catégories de l’organisation courante avec filtres ' +
      '(`parentId` — 3 états, `isActive`, `search`) et pagination keyset ' +
      '(sortOrder ASC, name ASC, id ASC). `isActive` absent retourne ' +
      'TOUTES les catégories (actives + désactivées). Pour l’arbre ' +
      'hiérarchique, utiliser `/tree`.',
  })
  @ApiQuery({ type: ListCategoriesQueryDto })
  @ApiResponse({
    status: 200,
    type: ListCategoriesResponseDto,
    description: 'Liste paginée des catégories',
  })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListCategoriesQuerySchema))
    query: ListCategoriesQuery,
  ): Promise<ListCategoriesResponseDto> {
    return this.svc.list(ctx, query);
  }

  /**
   * Ajoute une catégorie globale à la sélection de l'organisation courante.
   * Une sélection déjà présente ne crée pas de doublon et renvoie malgré tout
   * le DTO de catégorie avec le statut HTTP `201`.
   *
   * @param ctx Contexte de l'organisation courante; requiert
   *            `marketplace.write`.
   * @param id UUID de la définition globale; validé par `ParseUUIDPipe`.
   * @returns Catégorie globale sélectionnée (11 champs).
   * @throws BadRequestException si `id` n'est pas un UUID.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si `marketplace.write` est absent.
   * @throws NotFoundException si la catégorie globale est introuvable.
   * @throws HTTP 409 (SQLSTATE 23505) si l'organisation a déjà sélectionné
   *         une catégorie portant le même code.
   * @throws HTTP 422 (SQLSTATE 23514) si la catégorie est inactive ou si son
   *         parent n'est pas sélectionné.
   */
  @Post('marketplace/categories/:id/selection')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Sélectionner une catégorie globale pour l’organisation',
    description:
      'Ajoute la catégorie globale à la sélection de l’organisation ' +
      'courante. L’opération est idempotente sur l’état : si la catégorie ' +
      'est déjà sélectionnée, la réponse reste `201` avec la catégorie. ' +
      'Une sous-catégorie exige que son parent soit sélectionné. Requiert ' +
      '`marketplace.write`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de la catégorie globale à sélectionner.',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiResponse({
    status: 201,
    type: CategoryResponse,
    description: 'Catégorie globale sélectionnée (ou déjà sélectionnée).',
  })
  @ApiResponse({ status: 400, description: '`id` n’est pas un UUID valide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente.',
  })
  @ApiResponse({
    status: 404,
    description: 'Catégorie globale introuvable — `categories.not_found`.',
  })
  @ApiResponse({
    status: 422,
    description:
      'Catégorie inactive ou parent non sélectionné (SQLSTATE 23514).',
  })
  @ApiResponse({
    status: 409,
    description: 'Une catégorie de même code est déjà sélectionnée',
  })
  async select(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CategoryResponse> {
    return this.svc.selectForOrganization(ctx, id);
  }

  /**
   * Retire une sélection de l'organisation courante; ne supprime pas la
   * définition globale.
   *
   * @param ctx Contexte de l'organisation courante; requiert
   *            `marketplace.write`.
   * @param id UUID de la définition globale; validé par `ParseUUIDPipe`.
   * @returns `void`; `@HttpCode(204)` produit une réponse sans corps.
   * @throws BadRequestException si `id` n'est pas un UUID.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si `marketplace.write` est absent.
   * @throws NotFoundException si cette organisation n'a pas sélectionné
   *         la catégorie (`categories.not_found`).
   * @throws HTTP 422 (SQLSTATE 23514/23503) si des enfants sélectionnés
   *         dépendent de cette sélection ou si un article l'utilise.
   */
  @Delete('marketplace/categories/:id/selection')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Retirer une catégorie de la sélection de l’organisation',
    description:
      'Supprime l’association entre la catégorie globale et l’organisation ' +
      'courante. La réponse est `204` sans corps. L’opération n’est pas ' +
      'idempotente au niveau HTTP : une sélection absente renvoie `404`. ' +
      'Le retrait est refusé si des enfants restent sélectionnés ou si un ' +
      'article référence encore la catégorie. Requiert `marketplace.write`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de la catégorie globale à retirer.',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiResponse({
    status: 204,
    description: 'Sélection retirée; aucun corps de réponse.',
  })
  @ApiResponse({ status: 400, description: '`id` n’est pas un UUID valide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente.',
  })
  @ApiResponse({
    status: 404,
    description:
      'Catégorie non sélectionnée par l’organisation — `categories.not_found`.',
  })
  @ApiResponse({
    status: 422,
    description:
      'Le parent a encore des enfants sélectionnés ou un article utilise ' +
      'encore cette catégorie (SQLSTATE 23514 ou 23503).',
  })
  async deselect(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.svc.deselectForOrganization(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/marketplace/global-categories — création
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une définition globale du référentiel partagé.
   *
   * @param ctx Contexte authentifié; le guard exige un rôle plateforme et
   *            `platform.manage_references`.
   * @param body Champs de la définition globale, validés par
   *             `CreateCategorySchema`; `code` est stable et `parentId`
   *             peut désigner une autre définition globale.
   * @returns DTO créé (11 champs), sans `organizationId`.
   *
   * @throws BadRequestException si le corps ne respecte pas le schéma.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si le rôle ou `platform.manage_references`
   *         manque.
   * @throws HTTP 422 (SQLSTATE 23514) si le parent est invalide.
   */
  @Post('marketplace/global-categories')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer une catégorie globale',
    description:
      'Ajoute une définition globale, sans organisation propriétaire. ' +
      'Le rôle plateforme et la permission `platform.manage_references` ' +
      'sont requis. ' +
      '`code` immuable après création. ' +
      '`parentId` optionnel (racine si absent). Une organisation ne peut ' +
      'sélectionner deux catégories de même code.',
  })
  @ApiBody({ type: CreateCategoryRequest })
  @ApiResponse({
    status: 201,
    type: CategoryResponse,
    description: 'Catégorie créée',
  })
  @ApiResponse({
    status: 400,
    description:
      'Body invalide — code mal formé, name trop long, imageUrl non-HTTPS',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme ou permission `platform.manage_references` absent.',
  })
  @ApiResponse({
    status: 422,
    description: 'Le parent indiqué est absent ou invalide',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateCategorySchema))
    body: CreateCategoryDto,
  ): Promise<CategoryResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/marketplace/global-categories/:id — mise à jour
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel d'une définition globale du référentiel partagé.
   *
   * ⚠️ **`code` IMMUABLE** — exclu du DTO par `.strict()`. Une
   *    tentative d'override → 400 Zod.
   *
   * ⚠️ **INVARIANT — cycle check AVANT l'UPDATE** — quand `parentId`
   *    est fourni et non-null, le service appelle `wouldCreateCycle()`
   *    AVANT l'UPDATE. Cycle détecté → **422
   *    `categories.cycle_detected`**.
   *
   *    Le check est fait pour TOUS les cas d'UPDATE `parentId` :
   *      - `parentId === undefined` (absent) → pas de check, UPDATE direct.
   *      - `parentId === null` (promotion racine) → pas de check (une
   *        racine n'a pas d'ancêtre).
   *      - `parentId === <uuid>` (reparenting) → check obligatoire.
   *
   * ⚠️ **`wouldCreateCycle` couvre aussi le self-parent**
   *    (`parentId === id`) — EXISTS retourne true. Le CHECK DB
   *    `product_categories_no_self_parent` offre une double protection
   *    (mais le service catch en premier pour un message UX propre).
   *
   * ⚠️ **Parent d'une catégorie sélectionnée** — un parent proposé doit être
   *    sélectionné par chaque organisation utilisant cette catégorie; la
   *    garde SQL refuse le changement sinon.
   *
   * ⚠️ **Body vide accepté** — PATCH idempotent (retourne la row
   *    courante sans UPDATE).
   *
   * @param ctx Contexte authentifié et autorisé pour la plateforme.
   * @param id UUID de la définition globale; validé par `ParseUUIDPipe`.
   * @param body Patch validé par `UpdateCategorySchema`; `code` est exclu.
   * @returns DTO global mis à jour (11 champs), sans `organizationId`.
   *
   * @throws BadRequestException si `id` ou le corps est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si le rôle ou `platform.manage_references`
   *         manque.
   * @throws NotFoundException (404, `categories.not_found`) si la catégorie
   *         globale est introuvable.
   * @throws UnprocessableEntityException (422, `categories.cycle_detected`)
   *         si le parent proposé créerait un cycle.
   * @throws HTTP 422 (SQLSTATE 23514) si le nouveau parent est incompatible
   *         avec les sélections existantes.
   */
  @Patch('marketplace/global-categories/:id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour une catégorie',
    description:
      'Modifie une définition globale. Patch partiel : `name`, `parentId`, ' +
      '`description`, `imageUrl`, ' +
      '`iconName`, `sortOrder`, `isActive`. `code` est IMMUABLE. ' +
      '`parentId` est validé contre les cycles (`wouldCreateCycle`) — ' +
      'cycle → 422 `categories.cycle_detected`. Body vide accepté ' +
      '(idempotent).',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de la définition globale.',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiBody({ type: UpdateCategoryRequest })
  @ApiResponse({
    status: 200,
    type: CategoryResponse,
    description: 'Catégorie mise à jour',
  })
  @ApiResponse({
    status: 400,
    description:
      '`id` n’est pas un UUID ou le corps ne respecte pas le schéma.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme ou permission `platform.manage_references` absent.',
  })
  @ApiResponse({
    status: 404,
    description: 'Catégorie introuvable — code `categories.not_found`',
  })
  @ApiResponse({
    status: 422,
    description:
      'Le parent créerait un cycle (`categories.cycle_detected`) ou est ' +
      'incompatible avec les sélections existantes (SQLSTATE 23514).',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateCategorySchema))
    body: UpdateCategoryDto,
  ): Promise<CategoryResponse> {
    return this.svc.update(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/marketplace/global-categories/:id — soft-disable
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Désactive une définition globale (`is_active = false`).
   *
   * ⚠️ **SOFT-DISABLE, pas hard DELETE** — la ligne reste en base (FK
   *    `catalog_items_category_fk` NO ACTION bloque + préservation
   *    historique). Seul `is_active` est basculé. Les sous-catégories
   *    actives restent attachées à leur parent désactivé (pas de
   *    cascade) — décision V1.
   *
   * ⚠️ **Réversible** — réactivation via `PATCH { isActive: true }`.
   *
   * ⚠️ **INVARIANT — 404 vs 409** — le repo retourne `null` en cas
   *    d'introuvable OU déjà désactivé (indistinguable). Le service
   *    fetch pour distinguer :
   *      - row absente → **404 `categories.not_found`**
   *      - row présente + `is_active=false` → **409
   *        `categories.already_disabled`**
   *
   * ⚠️ **200 OK avec body** (pas 204) — le service renvoie la row
   *    désactivée (`CategoryResponse`). **Contrairement à
   *    `CatalogItemsController.softDisable`** qui renvoie `void` →
   *    204. Ici le client bénéficie du retour (état final confirmé :
   *    `isActive: false`) sans re-fetch. NestJS retourne 200 par
   *    défaut sur DELETE avec body — pas de `@HttpCode(204)`.
   *
   * ⚠️ **Code non libéré** — une désactivation ne supprime pas les
   *    sélections organisationnelles; le code reste réservé tant que la
   *    sélection demeure.
   *
   * @param ctx Contexte authentifié et autorisé pour la plateforme.
   * @param id UUID de la définition globale; validé par `ParseUUIDPipe`.
   * @returns DTO global désactivé (`isActive: false`, 11 champs).
   *
   * @throws BadRequestException si `id` n'est pas un UUID.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si le rôle ou `platform.manage_references`
   *         manque.
   * @throws NotFoundException (404, `categories.not_found`) si introuvable.
   * @throws ConflictException (409, `categories.already_disabled`) si déjà
   *         désactivée.
   */
  @Delete('marketplace/global-categories/:id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Désactiver une catégorie (soft-disable)',
    description:
      'Désactive la définition globale (`is_active = false`). Cette route ' +
      'est réservée au rôle plateforme avec la permission ' +
      '`platform.manage_references`. Les articles et ' +
      'sous-catégories référencés restent en base (historique préservé). ' +
      'Pas de cascade. Réversible via `PATCH { isActive: true }`. ' +
      'Retourne la catégorie désactivée (200 OK avec body).',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de la catégorie',
  })
  @ApiResponse({
    status: 200,
    type: CategoryResponse,
    description: 'Catégorie désactivée (avec body)',
  })
  @ApiResponse({ status: 400, description: '`id` n’est pas un UUID valide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme ou permission `platform.manage_references` absent.',
  })
  @ApiResponse({
    status: 404,
    description: 'Catégorie introuvable — code `categories.not_found`',
  })
  @ApiResponse({
    status: 409,
    description:
      'Catégorie déjà désactivée — code `categories.already_disabled`',
  })
  async softDisable(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CategoryResponse> {
    return this.svc.softDisable(ctx, id);
  }
}
