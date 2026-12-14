/**
 * Rôle : Contrôleur HTTP du **catalogue des produits et services**
 * (marketplace). **Consolidé — 7 endpoints** (fusion des routes admin
 * org-scoped + publics anonymes dans un seul contrôleur) :
 *
 *    | Verbe  | Route                                                    | Méthode service              | Auth            |
 *    |---|---|---|---|
 *    | `GET`    | `/v1/marketplace/:slug/catalog-items`                    | `listPublicBySlug`          | `@Public()`     |
 *    | `GET`    | `/v1/marketplace/:slug/catalog-items/:itemSlug`          | `findPublicBySlugAndId`     | `@Public()`     |
 *    | `GET`    | `/v1/marketplace/catalog-items`                          | `list`                      | 3 guards        |
 *    | `GET`    | `/v1/marketplace/catalog-items/:id`                      | `findById`                  | 3 guards        |
 *    | `POST`   | `/v1/marketplace/catalog-items`                          | `create`                    | 3 guards        |
 *    | `PATCH`  | `/v1/marketplace/catalog-items/:id`                      | `update`                    | 3 guards        |
 *    | `DELETE` | `/v1/marketplace/catalog-items/:id`                      | `softDisable`               | 3 guards        |
 *
 * ⚠️ **`@Controller('marketplace')` — PAS `marketplace/catalog-items`** —
 *    les deux périmètres coexistent sous le même préfixe :
 *      - **Routes ADMIN** — segment `catalog-items` : `/v1/marketplace/catalog-items/*`
 *      - **Routes PUBLIC** — segment `:slug/catalog-items` : `/v1/marketplace/:slug/catalog-items/*`
 *    Un seul contrôleur est possible car les patterns ne rentrent pas en
 *    collision (voir §Ordre critique ci-dessous).
 *
 * ⚠️ **Ordre critique des routes** — NestJS matche la première route
 *    déclarée :
 *      1. Les 2 routes **PUBLIC** sont déclarées EN PREMIER. Sinon
 *         `GET /v1/marketplace/catalog-items/catalog-items` serait
 *         interprété comme `GET /catalog-items/:id` (admin) avec
 *         `:id = "catalog-items"` → 400 UUID invalide, au lieu de
 *         matcher `GET /:slug/catalog-items` (public) avec
 *         `:slug = "catalog-items"` → 404 org introuvable (le bon
 *         comportement — aucune org ne porte ce slug).
 *      2. Les 5 routes **ADMIN** suivent (`catalog-items`, `:id`, etc.).
 *
 *    Récapitulatif des patterns (longueur en segments après `/v1`) :
 *      - `marketplace/catalog-items`                     → 2 seg → admin
 *      - `marketplace/catalog-items/:id`                 → 3 seg → admin
 *      - `marketplace/:slug/catalog-items`               → 3 seg → PUBLIC
 *      - `marketplace/:slug/catalog-items/:itemSlug`     → 4 seg → PUBLIC
 *
 * ⚠️ **`@Public()` sur les 2 routes publiques** — le `PublicGuard`
 *    global skippe les 3 guards d'auth. Le `@CurrentContext()` injecte
 *    un `RequestContext` avec `userId: null` + `organizationIds: []`.
 *    RLS `catalog_items_public_read` + vue `v_public_catalog_items`
 *    filtrent `is_marketplace_public = TRUE AND closed_at IS NULL AND
 *    is_active = TRUE` au niveau SQL.
 *
 * ⚠️ **Guards globaux (admin uniquement)** — les 5 routes admin sont
 *    protégées par :
 *      - `SessionGuard` (global) — pose `ctx.userId` + `ctx.user`.
 *      - `OrganizationGuard` (global) — pose `ctx.organizationId` +
 *        `ctx.organizationIds` + `ctx.membershipId` (depuis
 *        `user_sessions.organization_id` — le client qui veut switcher
 *        d'org se reconnecte sur un autre slug).
 *      - `PermissionsGuard` (global) — lit `@RequirePermission(...)`
 *        et vérifie via `v_user_effective_permissions`.
 *
 *    ⚠️ **Aucun `@UseGuards(...)` local** — les guards sont `APP_GUARD`
 *    dans `AppModule`. Ré-application locale = duplication + risque de
 *    double exécution.
 *
 * ⚠️ **Permissions — `MARKETPLACE_READ` / `MARKETPLACE_WRITE`** — dette
 *    V0 corrigée. Avant le déplacement `accounting/catalog-items` →
 *    `marketplace/catalog-items`, les contrôleurs utilisaient
 *    `accounting.read` / `accounting.write` (fallback documenté). Les
 *    rôles qui avaient accès (`accountant`, `preparer`, `viewer`,
 *    `org_owner`, `org_admin`) ont reçu les permissions marketplace
 *    correspondantes dans la seed.
 *
 * ⚠️ **`DELETE /:id` = SOFT-DISABLE (204)** — verbe HTTP `DELETE` par
 *    convention REST, mais l'action est `softDisable()` (UPDATE
 *    `is_active = false`). Aucune ligne supprimée (FK
 *    `invoice_lines_catalog_item_id_organization_id_fkey` NO ACTION +
 *    préservation historique factures). `@HttpCode(HttpStatus.NO_CONTENT)`
 *    explicite (204 = pas de body, contrairement au DELETE 200 des
 *    autres contrôleurs du module).
 *
 * ⚠️ **`kind` et `currency` IMMUABLES** — exclus des DTOs `Update*` par
 *    `.strict()`. Une tentative d'override → 400 Zod
 *    (`Unrecognized key(s) in object`).
 *
 * ⚠️ **Pas d'injection d'`OrganizationsRepository`** — le service
 *    `listPublicBySlug` / `findPublicBySlugAndId` résolvent le slug →
 *    organization_id **en interne** (via
 *    `repo.findPublicByOrgSlug` / `repo.findPublicItemBySlugs` qui
 *    JOIN `organizations` + `v_public_catalog_items`). Le contrôleur
 *    n'a aucune dépendance directe vers `organizations/`.
 *
 * ⚠️ **OpenAPI exhaustif** — chaque route a `@ApiOperation` (summary
 *    + description), `@ApiQuery` / `@ApiParam` / `@ApiBody`,
 *    `@ApiResponse` par code HTTP (200/201/204/400/401/403/404/409),
 *    `@ApiCookieAuth('sessionCookie')` au niveau classe (les routes
 *    publiques sont anonymes mais l'annotation ne casse rien — Swagger
 *    affiche juste le cookie d'auth optionnel).
 *
 * Dépend de :
 *   - `./catalog-items.service.ts` (`CatalogItemsService`, 7 méthodes)
 *   - `./catalog-items.dto.ts` (schémas Zod + classes OpenAPI + types)
 *   - `../marketplace.permissions.ts` (`MARKETPLACE_PERMISSIONS`)
 *   - `../../../common/decorators/public.decorator.ts` (`Public`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`CurrentContext`, `RequestContext`)
 *   - `../../../common/decorators/require-permission.decorator.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `catalog_items`, `v_public_catalog_items`,
 *   `organizations` (via service → repo).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create)
 *   - `0021_rls_supabase_hardening` (RLS admin)
 *   - `0024_organization_marketplace` (vue publique + trigger
 *     `catalog_item_images_sync`)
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
import { Public } from '../../../common/decorators/public.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { MARKETPLACE_PERMISSIONS } from '../marketplace.permissions';
import {
  CatalogItemResponse,
  CreateCatalogItemRequest,
  CreateCatalogItemSchema,
  ListCatalogItemsQueryDto,
  ListCatalogItemsQuerySchema,
  ListCatalogItemsResponseDto,
  ListPublicCatalogItemsQueryDto,
  ListPublicCatalogItemsQuerySchema,
  ListPublicCatalogItemsResponseDto,
  PublicCatalogItemDetails,
  UpdateCatalogItemRequest,
  UpdateCatalogItemSchema,
  type CreateCatalogItemDto,
  type ListCatalogItemsQuery,
  type ListPublicCatalogItemsQuery,
  type UpdateCatalogItemDto,
} from './catalog-items.dto';
import { CatalogItemsService } from './catalog-items.service';

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP du catalogue des produits et services (marketplace).
 *
 * ⚠️ **Base `@Controller('marketplace')`** — les 7 routes héritent du
 *    préfixe `/v1/marketplace/*`. Deux périmètres fonctionnels :
 *      - **admin** — segment `catalog-items` (org-scoped via session) ;
 *      - **public** — segment `:slug/catalog-items` (org-scoped via slug,
 *        anonyme).
 *
 * ⚠️ **Ordre des méthodes ci-dessous** : public → admin.
 */
@ApiTags('marketplace/catalog-items')
@ApiCookieAuth('sessionCookie')
@Controller('marketplace')
export class CatalogItemsController {
  constructor(private readonly svc: CatalogItemsService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLIC — @Public() (2 routes)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des articles **publiés** d'une organisation résolue
   * par son slug. Endpoint `@Public()` — aucun guard, aucune session.
   *
   * ⚠️ **Pattern `:slug/catalog-items`** — le `:slug` est l'identifiant
   *    public de l'organisation (`acme-cm`, `atelier-nguemo`, etc.),
   *    pas un UUID. La résolution `slug → organization_id` est faite
   *    par le repo (JOIN `organizations` + `v_public_catalog_items`).
   *
   * ⚠️ **Route STATIQUE-first dans le contrôleur** — cette méthode DOIT
   *    être déclarée AVANT `findById` (pattern `catalog-items/:id`).
   *    Sinon `GET /v1/marketplace/catalog-items/catalog-items` matcherait
   *    `catalog-items/:id` avec `:id = "catalog-items"` (400 UUID
   *    invalide) au lieu de `:slug/catalog-items` avec
   *    `:slug = "catalog-items"` (404 org introuvable — le bon
   *    comportement : aucune org ne porte ce slug).
   *
   * ⚠️ **404 uniforme (anti-leak)** — org introuvable OU non publiée
   *    OU fermée → même code `marketplace.organization_not_found`.
   *    Aucune fuite d'information sur l'existence d'une org non publiée.
   *
   * ⚠️ **Projection minimale (summary)** — 12 champs par article,
   *    ~200 octets. Les champs `description`, `metadata`, `attributes`,
   *    `images`, `stockQuantity`, `viewCount`, `isActive`,
   *    `organizationId`, `sku`, `createdAt`, `updatedAt` ne sont PAS
   *    exposés (fiche détail uniquement — endpoint suivant).
   *
   * ⚠️ **Aucun throw** — page vide valide
   *    (`{ items: [], nextCursor: null }`).
   *
   * @param ctx   Contexte tenant anonyme (posé par `@Public()` —
   *              `{ userId: null, organizationIds: [] }`)
   * @param slug  Slug URL-safe de l'organisation
   * @param query Filtres publics + pagination (validés par
   *              `ListPublicCatalogItemsQuerySchema`)
   * @returns     `{ items, nextCursor }` — projection
   *              `PublicCatalogItemSummary`
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si l'org n'est pas publiée / introuvable / fermée
   */
  @Get(':slug/catalog-items')
  @Public()
  @ApiOperation({
    summary: 'Liste publique des articles d’une organisation publiée',
    description:
      'Liste paginée des articles actifs de la vitrine d’une ' +
      'organisation publiée, résolue par son slug. Filtres : ' +
      '`categoryCode`, `productTypeCode`, `tag`, `featured`, `search`. ' +
      'Aucune authentification requise — lecture via ' +
      '`v_public_catalog_items` (filtre déjà `is_active = TRUE AND ' +
      'is_marketplace_public = TRUE AND closed_at IS NULL`).',
  })
  @ApiParam({
    name: 'slug',
    description: 'Slug URL-safe de l’organisation',
    example: 'acme-cm',
  })
  @ApiQuery({ type: ListPublicCatalogItemsQueryDto })
  @ApiResponse({
    status: 200,
    type: ListPublicCatalogItemsResponseDto,
    description: 'Liste paginée des articles publiés',
  })
  @ApiResponse({
    status: 400,
    description: 'Query invalide',
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation introuvable ou non publiée — code ' +
      '`marketplace.organization_not_found`',
  })
  async listPublicBySlug(
    @CurrentContext() ctx: RequestContext,
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(ListPublicCatalogItemsQuerySchema))
    query: ListPublicCatalogItemsQuery,
  ): Promise<ListPublicCatalogItemsResponseDto> {
    return this.svc.listPublicBySlug(ctx, slug, query);
  }

  /**
   * Fiche publique d'un article **publié**, résolue par
   * `(orgSlug, itemSlug)`. Endpoint `@Public()` — aucun guard, aucune
   * session.
   *
   * ⚠️ **Payload enrichi (details)** — étend la projection summary
   *    avec `description`, `defaultTaxRatePercent`, `categoryName`,
   *    `categoryImageUrl`, `metadata`, `stockQuantity`, `images[]`,
   *    `attributes{}` (agrégés par la vue `v_public_catalog_items`).
   *    Une seule requête — pas de N+1 sur les images/attributs.
   *
   * ⚠️ **404 uniforme (anti-leak)** — org introuvable OU article
   *    introuvable OU article désactivé → même code
   *    `marketplace.item_not_found`. Aucune fuite sur l'existence de
   *    l'org (le client ne peut pas distinguer « org fermée » de
   *    « item inexistant »).
   *
   * ⚠️ **Toujours PAS de champs admin** — pas de `organizationId`,
   *    `sku`, `viewCount`, `isActive`, `createdAt`, `updatedAt`.
   *
   * @param ctx      Contexte tenant anonyme
   * @param slug     Slug URL-safe de l'organisation
   * @param itemSlug Slug URL-safe de l'article dans l'org
   * @returns        `PublicCatalogItemDetails` (20 champs, avec images
   *                 + attributes)
   *
   * @throws NotFoundException (404, `marketplace.item_not_found`) si
   *         org non publiée OU article introuvable/désactivé
   */
  @Get(':slug/catalog-items/:itemSlug')
  @Public()
  @ApiOperation({
    summary: 'Fiche publique d’un article (galerie + attributs)',
    description:
      'Retourne la fiche détaillée d’un article publié (galerie ' +
      'd’images, attributs structurés, description longue, stock). ' +
      'Résolu par `(orgSlug, itemSlug)`. Aucune authentification ' +
      'requise.',
  })
  @ApiParam({
    name: 'slug',
    description: 'Slug URL-safe de l’organisation',
    example: 'acme-cm',
  })
  @ApiParam({
    name: 'itemSlug',
    description: 'Slug URL-safe de l’article',
    example: 'tshirt-noir-m',
  })
  @ApiResponse({
    status: 200,
    type: PublicCatalogItemDetails,
    description: 'Fiche publique complète',
  })
  @ApiResponse({
    status: 404,
    description:
      'Organisation ou article introuvable — code ' +
      '`marketplace.item_not_found`',
  })
  async findPublicBySlugAndId(
    @CurrentContext() ctx: RequestContext,
    @Param('slug') slug: string,
    @Param('itemSlug') itemSlug: string,
  ): Promise<PublicCatalogItemDetails> {
    return this.svc.findPublicBySlugAndId(ctx, slug, itemSlug);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — LIST (GET /catalog-items)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des articles du catalogue **de l'organisation
   * courante** (admin org-scoped). `GET /v1/marketplace/catalog-items`.
   *
   * ⚠️ **Route org-scoped sans `:organizationId`** — le contexte org
   *    est posé par `SessionGuard` depuis
   *    `user_sessions.organization_id`. Le client qui veut consulter
   *    une autre org doit switcher de session (re-login sur le slug).
   *    RLS `catalog_items_org_isolation` filtre par
   *    `organization_id = ANY(app_organization_ids())`.
   *
   * ⚠️ **`isActive` absent = TOUS** — l'admin UI a besoin de voir les
   *    articles désactivés pour pouvoir les réactiver. Un client
   *    « facturation » passera `isActive: true` pour filtrer les
   *    articles sélectionnables.
   *
   * @param ctx   Contexte requête (org-scoped)
   * @param query Filtres + pagination (validés par
   *              `ListCatalogItemsQuerySchema`)
   * @returns     `{ items, nextCursor }` — projection admin complète
   *
   * @throws ForbiddenException (403, `marketplace.read`) si la
   *         permission est absente
   */
  @Get('catalog-items')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Liste paginée des articles (admin, org-scoped)',
    description:
      'Retourne les articles (produits et services) de l’organisation ' +
      'courante avec filtres (`kind`, `categoryId`, `productTypeCode`, ' +
      '`isActive`, `search`) et pagination keyset. `isActive` absent ' +
      'retourne TOUS les articles (actifs + désactivés).',
  })
  @ApiQuery({ type: ListCatalogItemsQueryDto })
  @ApiResponse({
    status: 200,
    type: ListCatalogItemsResponseDto,
    description: 'Liste paginée des articles',
  })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListCatalogItemsQuerySchema))
    query: ListCatalogItemsQuery,
  ): Promise<ListCatalogItemsResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — FIND BY ID (GET /catalog-items/:id)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Détail d'un article par UUID (admin org-scoped).
   * `GET /v1/marketplace/catalog-items/:id`.
   *
   * ⚠️ **Inclut les articles désactivés** — la route ne filtre pas sur
   *    `isActive`. Un client peut consulter un article désactivé
   *    (historique, audit, réactivation).
   *
   * @param ctx Contexte requête
   * @param id  UUID de l'article (validé par `ParseUUIDPipe` — 400 si
   *            mal formé, émis AVANT le handler)
   * @returns   Le DTO admin complet (22 champs)
   *
   * @throws NotFoundException (404) si introuvable ou hors périmètre RLS
   */
  @Get('catalog-items/:id')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Détail d’un article du catalogue (admin)',
    description:
      'Retourne l’article identifié par `:id` (tous les champs métier, ' +
      'y compris nullables). Inclut les articles désactivés (historique).',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’article',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiResponse({
    status: 200,
    type: CatalogItemResponse,
    description: 'Article retourné',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente',
  })
  @ApiResponse({ status: 404, description: 'Article introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CatalogItemResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — CREATE (POST /catalog-items)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouvel article du catalogue (admin org-scoped).
   * `POST /v1/marketplace/catalog-items`.
   *
   * ⚠️ **`requireOrgId` côté service** — la création a besoin de
   *    `ctx.organizationId` (passé explicitement au repo pour
   *    l'INSERT). Son absence = bug câblage (OrganizationGuard
   *    manquant) → 500.
   *
   * ⚠️ **`kind` requis** — `product` (bien physique) ou `service`
   *    (prestation). Pas de défaut.
   *
   * ⚠️ **`currency` requis** — pas de fallback `org.base_currency`. Le
   *    prix catalogue est dans la devise du client.
   *
   * ⚠️ **`sku` optionnel mais unique** — l'index partiel
   *    `(organization_id, sku_normalized) WHERE sku_normalized IS NOT
   *    NULL` garantit l'unicité. Un doublon → 409
   *    `catalog_items.sku_taken`.
   *
   * ⚠️ **`unitPrice` en string** — `NUMERIC(18,4)`, 4 décimales. Le
   *    client envoie `"12.5000"` ou `"0.0001"`, jamais un float
   *    (précision perdue au-delà de 2^53).
   *
   * @param ctx  Contexte requête
   * @param body Body validé par `CreateCatalogItemSchema`
   * @returns    Le DTO créé (22 champs)
   *
   * @throws ConflictException (409) si `sku`/`slug` déjà pris (23505)
   *         ou `currency`/`categoryId`/`productTypeCode` invalide (23503)
   */
  @Post('catalog-items')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Créer un article du catalogue (produit ou service)',
    description:
      'Ajoute un article au catalogue. `kind` requis (product/service). ' +
      '`currency` requis. `unitPrice` en chaîne décimale 18,4. `sku` ' +
      'optionnel mais unique quand fourni.',
  })
  @ApiBody({ type: CreateCatalogItemRequest })
  @ApiResponse({
    status: 201,
    type: CatalogItemResponse,
    description: 'Article créé',
  })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 409,
    description:
      'SKU/slug déjà utilisé dans l’organisation (23505) ou code ' +
      'devise/catégorie/type invalide (23503)',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateCatalogItemSchema))
    body: CreateCatalogItemDto,
  ): Promise<CatalogItemResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — UPDATE (PATCH /catalog-items/:id)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Patch partiel d'un article (admin org-scoped).
   * `PATCH /v1/marketplace/catalog-items/:id`.
   *
   * ⚠️ **`kind` et `currency` IMMUABLES** — exclus du DTO par
   *    `.strict()`. Une tentative d'override → 400 Zod.
   *
   * ⚠️ **Réactivation via ce PATCH** — `{ isActive: true }` réactive un
   *    article désactivé. Pas de méthode `reactivate()` dédiée.
   *
   * ⚠️ **Body vide accepté** — PATCH idempotent (retourne l'état
   *    courant sans UPDATE inutile).
   *
   * @param ctx  Contexte requête
   * @param id   UUID de l'article
   * @param body Champs validés par `UpdateCatalogItemSchema`
   * @returns    Le DTO mis à jour (22 champs)
   *
   * @throws NotFoundException (404) si introuvable / autre org
   * @throws ConflictException (409) si `sku`/`slug` déjà pris (23505)
   */
  @Patch('catalog-items/:id')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Mettre à jour un article du catalogue',
    description:
      'Patch partiel : `sku`, `name`, `slug`, `description`, `unit`, ' +
      '`unitPrice`, `imageUrl`, `defaultTaxRatePercent`, `categoryId`, ' +
      '`productTypeCode`, `metadata`, `tags`, `isFeatured`, ' +
      '`stockQuantity`, `isActive`. `kind` et `currency` sont IMMUABLES ' +
      '(tentative → 400 par Zod `.strict()`). `isActive: true` réactive ' +
      'un article désactivé. Body vide accepté (idempotent).',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’article',
  })
  @ApiBody({ type: UpdateCatalogItemRequest })
  @ApiResponse({
    status: 200,
    type: CatalogItemResponse,
    description: 'Article mis à jour',
  })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({ status: 404, description: 'Article introuvable' })
  @ApiResponse({
    status: 409,
    description: 'SKU ou slug déjà utilisé dans l’organisation (23505)',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateCatalogItemSchema))
    body: UpdateCatalogItemDto,
  ): Promise<CatalogItemResponse> {
    return this.svc.update(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — SOFT-DISABLE (DELETE /catalog-items/:id)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Désactive un article (`is_active = false`) — admin org-scoped.
   * `DELETE /v1/marketplace/catalog-items/:id`.
   *
   * ⚠️ **SOFT-DISABLE, pas hard DELETE** — la ligne reste en base
   *    (FK `invoice_lines_catalog_item_id_organization_id_fkey` NO
   *    ACTION bloque + préservation historique factures). Seul
   *    `is_active` est basculé à `false`.
   *
   * ⚠️ **Réversible** — un article désactivé peut être réactivé via
   *    `PATCH { isActive: true }`.
   *
   * ⚠️ **Idempotence → 409** — un second appel retourne 409
   *    `catalog_items.already_disabled` (le repo garde `WHERE
   *    is_active = TRUE`).
   *
   * ⚠️ **SKU non libéré** — l'index partiel
   *    `(organization_id, sku_normalized) WHERE sku_normalized IS NOT
   *    NULL` ignore `is_active`. Un SKU reste attaché à son article
   *    même désactivé. Pour réutiliser un SKU : `PATCH { sku: null }`
   *    sur l'ancien article d'abord.
   *
   * ⚠️ **204 No Content** — pas de body de réponse. `@HttpCode(204)`
   *    explicite (contrairement à `DELETE` 200 des autres contrôleurs
   *    du module — le service renvoie `void`).
   *
   * @param ctx Contexte requête
   * @param id  UUID de l'article
   *
   * @throws NotFoundException (404) si introuvable
   * @throws ConflictException (409) si déjà désactivé
   */
  @Delete('catalog-items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Désactiver un article du catalogue (soft-disable)',
    description:
      'Désactive l’article (`is_active = false`). L’article reste ' +
      'lisible en base (factures historiques préservées) mais n’est ' +
      'plus proposé dans les nouvelles lignes de facture. Réversible ' +
      'via `PATCH { isActive: true }`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’article',
  })
  @ApiResponse({ status: 204, description: 'Article désactivé' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({ status: 404, description: 'Article introuvable' })
  @ApiResponse({ status: 409, description: 'Article déjà désactivé' })
  async softDisable(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.svc.softDisable(ctx, id);
  }
}
