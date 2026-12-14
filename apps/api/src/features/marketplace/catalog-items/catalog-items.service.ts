/**
 * Rôle : Service **HTTP-facing** du catalogue produits/services. Mappe
 * `CatalogItemsRow → CatalogItemResponse` (admin) et
 * `PublicCatalogItemsRow → PublicCatalogItemSummary | PublicCatalogItemDetails`
 * (public), 404 uniformes, plus **un invariant métier** :
 *
 *   **`softDisable` — 404 vs 409** — le repo retourne `null` en cas
 *   d'introuvable OU déjà désactivé (indistinguable). Le service fetch
 *   la row pour distinguer **404 `catalog_items.not_found`** de **409
 *   `catalog_items.already_disabled`**. Sur happy path, 1 seul UPDATE
 *   (1 round-trip).
 *
 * ⚠️ **`requireOrgId` — uniquement sur `create`** — la création est la
 *    SEULE méthode qui a besoin de l'UUID de l'organisation cible
 *    (passé explicitement au repo pour l'INSERT). Toutes les autres
 *    méthodes (`findById`, `list`, `update`, `softDisable`,
 *    `listPublicBySlug`, `findPublicBySlugAndId`) reposent sur la RLS
 *    (`catalog_items_org_isolation` / `catalog_items_public_read`) qui
 *    filtre automatiquement par `app.organization_ids`.
 *
 *    **Contraste avec `attributes.service.ts`** — là, `upsertValue` a
 *    aussi besoin de `requireOrgId` (l'INSERT `catalog_item_attribute_values`
 *    explicite `organization_id`). Ici, aucun autre cas.
 *
 * ⚠️ **Deux périmètres distincts** :
 *
 *    **1. Admin org-scoped** (`RequestContext`) — 5 méthodes :
 *       `findById`, `list`, `create`, `update`, `softDisable`.
 *       Guards : `SessionGuard` + `OrganizationGuard` + `PermissionsGuard`
 *       (`marketplace.read` / `marketplace.write`).
 *
 *    **2. Public org-scoped** (`TenantContext`) — 2 méthodes :
 *       `listPublicBySlug`, `findPublicBySlugAndId`.
 *       Guards : `@Public()` (RLS `catalog_items_public_read`).
 *       Le controller passe `{ userId: null, organizationIds: [] }`.
 *
 * ⚠️ **Projections publiques — 8 champs EXCLUS** par rapport à la row
 *    admin (anti-leak) :
 *      - `organizationId` (implicite — le client connaît l'org par slug)
 *      - `sku` (identifiant business interne)
 *      - `viewCount` (analytics internes)
 *      - `isActive` (tous les articles publics sont actifs par définition)
 *      - `createdAt` / `updatedAt` (métadonnées internes)
 *      - `imageUrl` (remplacé par `primaryImageUrl`)
 *      - `metadata` (fiche détail uniquement — pas en liste)
 *
 *    `PublicCatalogItemDetails` réintègre partiellement (`description`,
 *    `defaultTaxRatePercent`, `categoryName`, `categoryImageUrl`,
 *    `metadata`, `stockQuantity`, `images[]`, `attributes{}`) — mais
 *    JAMAIS `organizationId`, `sku`, `viewCount`, `isActive`,
 *    `createdAt`, `updatedAt`.
 *
 * ⚠️ **Pas de use-case pour le CRUD catalogue** — l'orchestration
 *    (validation Zod, mapping, 404) est triviale. Les use-cases dédiés
 *    existent uniquement pour les workflows multi-étapes (ex. création
 *    de facture, suggestion IA). Voir README marketplace §Anti-régression.
 *
 * ⚠️ **Pas de validation `kind`/`currency`/`unitPrice` ici** — le DTO
 *    `CreateCatalogItemSchema` / `UpdateCatalogItemSchema` a déjà
 *    validé (Zod `ZodValidationPipe`). Le service fait confiance +
 *    délègue au repo (CHECK DB en dernier recours).
 *
 * ⚠️ **Pas de pré-check `sku`/`slug` unicité** — la DB tranche via ses
 *    index partiels (`catalog_items_sku_normalized_key` +
 *    `catalog_items_org_slug_key`). Un doublon → SQLSTATE 23505 →
 *    **409 `catalog_items.sku_taken`** ou `catalog_items.slug_taken`
 *    via le filtre global. Éviter le SELECT redondant.
 *
 * ⚠️ **`softDisable` — idempotence SQL** — la garde
 *    `AND is_active = TRUE` du repo garantit qu'un second appel
 *    n'écrase pas `updated_at`. Le service distingue 404 vs 409 via
 *    un fetch de diagnostic.
 *
 * ⚠️ **404 uniformes publics (anti-leak)** :
 *      - `listPublicBySlug` — org introuvable OU non publiée OU fermée →
 *        même code `marketplace.organization_not_found`.
 *      - `findPublicBySlugAndId` — org introuvable OU item introuvable
 *        OU item désactivé → même code `marketplace.item_not_found`
 *        (pas de fuite sur l'existence de l'org).
 *
 * ⚠️ **Codes d'erreur stables** (RFC 7807-like) :
 *    - `catalog_items.not_found` (404 — admin)
 *    - `catalog_items.already_disabled` (409 — admin)
 *    - `marketplace.organization_not_found` (404 — public)
 *    - `marketplace.item_not_found` (404 — public)
 *
 * ⚠️ **Pas de vérification user actif** — les contrôleurs admin sont
 *    protégés par `SessionGuard` + `OrganizationGuard` +
 *    `PermissionsGuard`. Les contrôleurs publics n'ont pas de session.
 *    Le service fait confiance aux guards.
 *
 * ⚠️ **Pas d'audit `audit_events` ici** — l'audit est géré par les
 *    contrôleurs (best-effort). Le service se contente de `Logger.log`
 *    (observabilité) sur les writes. Pas de duplication avec le trail
 *    DB.
 *
 * ⚠️ **Dette technique V1 — permissions** — la seed ne fournit PAS de
 *    `catalog.*` dédié. Le module réutilise `accounting.read` /
 *    `accounting.write` (déjà présents dans la seed ×5). Couplage
 *    intentionnel V1 (catalog = config commerciale rattachée à
 *    accounting). V2 : créer `catalog.read` / `catalog.write` dédiées
 *    + migration de seed.
 *
 * Dépend de :
 *   - `./catalog-items.repository.ts` (`CatalogItemsRepository`,
 *     `CatalogItemsRow`, `PublicCatalogItemsRow`)
 *   - `./catalog-items.dto.ts` (`CatalogItemResponse`,
 *     `CreateCatalogItemDto`, `ListCatalogItemsQuery`,
 *     `ListCatalogItemsResponseDto`, `ListPublicCatalogItemsQuery`,
 *     `ListPublicCatalogItemsResponseDto`, `PublicCatalogItemDetails`,
 *     `PublicCatalogItemSummary`, `UpdateCatalogItemDto`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées : `catalog_items`, `v_public_catalog_items`,
 *   `organizations` (via repo).
 *
 * Migrations d'origine :
 *   - `0018_catalog_payroll_advances` (create + enrichissement marketplace)
 *   - `0011_row_level_security` (RLS admin)
 *   - `0021_rls_supabase_hardening` (RLS hardening)
 *   - `0024_organization_marketplace` (vue publique + policy
 *     `catalog_items_public_read` + trigger `catalog_item_images_sync`)
 */

import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CatalogItemResponse,
  CreateCatalogItemDto,
  ListCatalogItemsQuery,
  ListCatalogItemsResponseDto,
  ListPublicCatalogItemsQuery,
  ListPublicCatalogItemsResponseDto,
  PublicCatalogItemDetails,
  PublicCatalogItemSummary,
  UpdateCatalogItemDto,
} from './catalog-items.dto';
import {
  CatalogItemsRepository,
  type CatalogItemsRow,
  type PublicCatalogItemsRow,
} from './catalog-items.repository';

@Injectable()
export class CatalogItemsService {
  private readonly logger = new Logger(CatalogItemsService.name);

  /**
   * @param repo Dépôt SQL de `catalog_items` (admin) et
   *             `v_public_catalog_items` (public). Seul collaborateur
   *             du service.
   */
  constructor(private readonly repo: CatalogItemsRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge un article par UUID (admin org-scoped).
   *
   * ⚠️ **Inclut les articles désactivés** — `is_active=false` retourné
   *    tel quel. L'admin veut voir l'état complet pour permettre la
   *    réactivation via `update({ isActive: true })`.
   *
   * ⚠️ **RLS fait foi** — un UUID d'un article appartenant à une autre
   *    org retourne `null` (RLS rejette avant la lecture).
   *
   * @param ctx Contexte requête (RLS filtre par `app.organization_ids`)
   * @param id  UUID de l'article
   * @returns Le DTO admin complet (22 champs)
   *
   * @throws NotFoundException (404, `catalog_items.not_found`) si
   *         introuvable / hors périmètre RLS
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<CatalogItemResponse> {
    const row = await this.repo.findById(toTenantCtx(ctx), id);
    if (!row) throw notFoundItem(id);
    return toResponse(row);
  }

  /**
   * Liste paginée des articles de l'organisation, avec filtres admin.
   *
   * Tri : `(created_at DESC, id DESC)` — clé composite stable pour le
   * keyset. Le curseur encode `{createdAt, id}` en base64url.
   *
   * ⚠️ **`isActive` absent = tous** — l'admin voit les actifs ET
   *    désactivés par défaut (pour pouvoir réactiver). Un client
   *    "facturation" passe `isActive: true` pour filtrer les
   *    sélectionnables.
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide (l'UI
   *    affiche « aucun article »).
   *
   * @param ctx   Contexte requête
   * @param query Filtres + pagination (validés par
   *              `ListCatalogItemsQuerySchema` côté contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière
   *          page
   */
  async list(
    ctx: RequestContext,
    query: ListCatalogItemsQuery,
  ): Promise<ListCatalogItemsResponseDto> {
    const { rows, nextCursor } = await this.repo.list(toTenantCtx(ctx), query);
    return {
      items: rows.map(toResponse),
      nextCursor,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouvel article du catalogue.
   *
   * ⚠️ **`requireOrgId` — SEULE méthode avec cette garde** — la
   *    création a besoin de l'UUID cible (passé explicitement au repo
   *    pour l'INSERT). Son absence = bug câblage (OrganizationGuard
   *    manquant) → 500.
   *
   * ⚠️ **Pas de pré-check `sku`/`slug`** — la DB tranche via ses
   *    index partiels. Un doublon → SQLSTATE 23505 → **409
   *    `catalog_items.sku_taken`** ou `catalog_items.slug_taken` via
   *    le filtre global. Éviter le SELECT redondant.
   *
   * ⚠️ **`kind` et `currency` requis** — pas de défaut serveur. Le
   *    client DOIT les fournir (immuables après création).
   *
   * ⚠️ **`unitPrice` en string** — `NUMERIC(18,4)`, 4 décimales (pas
   *    2). Le client envoie `"12.5000"` ou `"0.0001"`, jamais un
   *    float (précision perdue au-delà de 2^53).
   *
   * ⚠️ **FK `currency` / `category_id` / `product_type_code`** —
   *    vérifiées par la DB. Un code/uuid inexistant → SQLSTATE 23503
   *    → 409 via le filtre global.
   *
   * @param ctx   Contexte requête
   * @param dto   Body validé par `CreateCatalogItemSchema`
   * @returns Le DTO créé (22 champs)
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug câblage)
   * @throws ConflictException (409) si `sku`/`slug` déjà pris (23505)
   *         ou `currency`/`category_id`/`product_type_code` invalide
   *         (23503)
   */
  async create(
    ctx: RequestContext,
    dto: CreateCatalogItemDto,
  ): Promise<CatalogItemResponse> {
    const organizationId = requireOrgId(ctx);

    const row = await this.repo.create(toTenantCtx(ctx), organizationId, dto);

    this.logger.log(
      `Article catalogue créé ` +
        `(id=${row.id}, kind=${row.kind}, sku=${row.sku ?? 'null'}, ` +
        `org=${organizationId})`,
    );
    return toResponse(row);
  }

  /**
   * Met à jour partiellement un article.
   *
   * ⚠️ **Pas de `requireOrgId`** — la RLS filtre automatiquement par
   *    org. Un id d'une autre org → 404 (comme introuvable).
   *
   * ⚠️ **`kind` et `currency` IMMUABLES** — exclus du
   *    `UpdateCatalogItemDto` par construction (Zod `.strict()`). Une
   *    tentative d'override → 400 par le `ZodValidationPipe`.
   *
   * ⚠️ **Body vide accepté** — le repo retourne l'état courant sans
   *    UPDATE inutile (PATCH idempotent).
   *
   * ⚠️ **Réactivation via ce PATCH** — `{ isActive: true }` réactive
   *    un article désactivé. Pas de méthode `reactivate()` dédiée
   *    (YAGNI).
   *
   * @param ctx Contexte requête
   * @param id  UUID de l'article
   * @param dto Champs validés par `UpdateCatalogItemSchema`
   * @returns Le DTO mis à jour (22 champs)
   *
   * @throws NotFoundException (404) si introuvable / autre org
   * @throws ConflictException (409) si `sku`/`slug` déjà pris (23505)
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateCatalogItemDto,
  ): Promise<CatalogItemResponse> {
    const tenantCtx = toTenantCtx(ctx);

    const row = await this.repo.update(tenantCtx, id, dto);
    if (!row) throw notFoundItem(id);

    this.logger.log(
      `Article catalogue mis à jour ` +
        `(id=${row.id}, org=${row.organizationId})`,
    );
    return toResponse(row);
  }

  /**
   * Désactive un article (`is_active = false`). **Invariant métier —
   * 404 vs 409**.
   *
   * ⚠️ **Distinction 404 vs 409** — le repo retourne `null` en cas
   *    d'introuvable OU déjà désactivé (indistinguable). On fetch la
   *    row pour distinguer :
   *      - row absente → **404 `catalog_items.not_found`**
   *      - row présente + `is_active=false` → **409
   *        `catalog_items.already_disabled`**
   *
   * ⚠️ **Idempotence SQL** — la garde `AND is_active = TRUE` du repo
   *    garantit qu'un second appel n'écrase pas `updated_at`. Le
   *    service distingue quand même 404 vs 409 pour un message UX
   *    clair (le 409 invite à PATCH `isActive=true` pour réactiver).
   *
   * ⚠️ **Réversible** — un article désactivé peut être réactivé via
   *    `update({ isActive: true })`. Opération symétrique
   *    non-terminale (contrairement à `business_parties.archive` qui
   *    est terminal V1).
   *
   * ⚠️ **Pas de hard DELETE** — la FK
   *    `invoice_lines_catalog_item_id_organization_id_fkey` (NO
   *    ACTION) bloque la suppression si l'article est référencé par
   *    au moins une ligne de facture. Le soft-disable préserve
   *    l'historique.
   *
   * @param ctx Contexte requête
   * @param id  UUID de l'article
   * @returns Le DTO désactivé (`isActive=false`)
   *
   * @throws NotFoundException (404) si introuvable / autre org
   * @throws ConflictException (409) si déjà désactivé
   *         (`catalog_items.already_disabled`)
   */
  async softDisable(
    ctx: RequestContext,
    id: string,
  ): Promise<CatalogItemResponse> {
    const tenantCtx = toTenantCtx(ctx);

    const row = await this.repo.softDisable(tenantCtx, id);
    if (row) {
      this.logger.log(
        `Article catalogue désactivé ` +
          `(id=${row.id}, sku=${row.sku ?? 'null'}, org=${row.organizationId})`,
      );
      return toResponse(row);
    }

    // Distinction 404 vs 409 : fetch pour vérifier l'existence.
    const existing = await this.repo.findById(tenantCtx, id);
    if (!existing) throw notFoundItem(id);

    // Row existe mais softDisable n'a rien fait → déjà is_active=false.
    throw new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Article déjà désactivé',
      status: 409,
      detail:
        `L'article "${existing.name}" est déjà désactivé. ` +
        `Utilisez PATCH isActive=true pour réactiver.`,
      code: 'catalog_items.already_disabled',
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLIC — @Public() (RLS public_read)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des articles d'une organisation **publiée**, résolue
   * par son slug.
   *
   * ⚠️ **`TenantContext` (pas `RequestContext`)** — endpoint
   *    `@Public()`, pas de session. Le controller passe
   *    `{ userId: null, organizationIds: [] }`. RLS
   *    `catalog_items_public_read` autorise la lecture anonyme des
   *    articles actifs des orgs publiées.
   *
   * ⚠️ **404 uniforme** — org introuvable OU non publiée OU fermée →
   *    même code `marketplace.organization_not_found` (pas de fuite
   *    d'information sur l'existence de l'org).
   *
   * ⚠️ **Projection minimale (summary)** — 12 champs, ~200 octets par
   *    article. Champs EXCLUS vs `CatalogItemResponse` :
   *    `organizationId`, `sku`, `viewCount`, `isActive`, `createdAt`,
   *    `updatedAt`, `imageUrl` (remplacé par `primaryImageUrl`),
   *    `metadata`, `description`, `defaultTaxRatePercent`,
   *    `attributes`, `images` (fiche détail).
   *
   * @param ctx      Contexte tenant anonyme (RLS public)
   * @param orgSlug  Slug de l'organisation publiée
   * @param query    Filtres publics + pagination
   * @returns `{ items, nextCursor }` — projection
   *          `PublicCatalogItemSummary`
   *
   * @throws NotFoundException (404, `marketplace.organization_not_found`)
   *         si l'org n'est pas publiée / introuvable / fermée
   */
  async listPublicBySlug(
    ctx: TenantContext,
    orgSlug: string,
    query: ListPublicCatalogItemsQuery,
  ): Promise<ListPublicCatalogItemsResponseDto> {
    const result = await this.repo.findPublicByOrgSlug(ctx, orgSlug, query);
    if (!result) throw notFoundPublicOrg(orgSlug);

    return {
      items: result.rows.map(toPublicSummary),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Détail d'un article **publié**, résolu par `(orgSlug, itemSlug)`.
   *
   * ⚠️ **404 uniforme (anti-leak)** — org introuvable OU article
   *    introuvable OU article désactivé → même code
   *    `marketplace.item_not_found` (pas de fuite d'information sur
   *    l'existence de l'org ou de l'article).
   *
   * ⚠️ **Payload enrichi (details)** — étend `PublicCatalogItemSummary`
   *    avec `description`, `defaultTaxRatePercent`, `categoryName`,
   *    `categoryImageUrl`, `metadata`, `stockQuantity`, `images[]`,
   *    `attributes{}` (agrégés par la vue `v_public_catalog_items`).
   *    Le client n'a pas besoin de requêtes supplémentaires.
   *
   * ⚠️ **Toujours PAS de champs admin** — pas de `organizationId`,
   *    `sku`, `viewCount`, `isActive`, `createdAt`, `updatedAt`.
   *
   * @param ctx      Contexte tenant anonyme
   * @param orgSlug  Slug de l'organisation publiée
   * @param itemSlug Slug de l'article dans l'org
   * @returns `PublicCatalogItemDetails` (20 champs, avec images +
   *          attributes)
   *
   * @throws NotFoundException (404, `marketplace.item_not_found`) si
   *         org non publiée OU article introuvable/désactivé
   */
  async findPublicBySlugAndId(
    ctx: TenantContext,
    orgSlug: string,
    itemSlug: string,
  ): Promise<PublicCatalogItemDetails> {
    const row = await this.repo.findPublicItemBySlugs(ctx, orgSlug, itemSlug);
    if (!row) throw notFoundPublicItem(orgSlug, itemSlug);
    return toPublicDetails(row);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES (fonctions pures, testables indépendamment)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Convertit un `RequestContext` (HTTP) en `TenantContext` (repo).
 *
 * ⚠️ **`organizationId` retiré** — le repo utilise `organizationIds`
 *    (pluriel) pour la RLS. Le `organizationId` singulier est passé
 *    séparément à `create`.
 */
function toTenantCtx(ctx: RequestContext): TenantContext {
  return {
    userId: ctx.userId,
    organizationIds: ctx.organizationIds,
  };
}

/**
 * Garantit que `ctx.organizationId` est non-null.
 *
 * ⚠️ **Appelé UNIQUEMENT par `create`** — les autres méthodes reposent
 *    sur la RLS (voir JSDoc en tête de fichier).
 *
 * @throws InternalServerErrorException (500) si absent (bug câblage)
 */
function requireOrgId(ctx: RequestContext): string {
  if (!ctx.organizationId) {
    throw new InternalServerErrorException(
      'CatalogItemsService : organizationId manquant. ' +
        'Le contrôleur doit être protégé par @UseGuards(OrganizationGuard).',
    );
  }
  return ctx.organizationId;
}

/** `NotFoundException` uniforme pour les articles introuvables (admin). */
function notFoundItem(id: string): NotFoundException {
  return new NotFoundException({
    type: 'https://guc.cm/errors/not-found',
    title: 'Article catalogue introuvable',
    status: 404,
    detail: `Aucun article avec l'identifiant ${id}.`,
    code: 'catalog_items.not_found',
  });
}

/**
 * `NotFoundException` pour une org publique introuvable/non publiée.
 *
 * ⚠️ **Anti-leak** — même réponse pour "org inexistante" et "org non
 *    publiée" (le client ne peut pas deviner l'existence).
 */
function notFoundPublicOrg(orgSlug: string): NotFoundException {
  return new NotFoundException({
    type: 'https://guc.cm/errors/not-found',
    title: 'Organisation introuvable',
    status: 404,
    detail: `Aucune organisation publiée ne correspond au slug "${orgSlug}".`,
    code: 'marketplace.organization_not_found',
  });
}

/**
 * `NotFoundException` pour un article public introuvable.
 *
 * ⚠️ **Anti-leak** — même réponse pour "org non publiée", "article
 *    inexistant" et "article désactivé".
 */
function notFoundPublicItem(
  orgSlug: string,
  itemSlug: string,
): NotFoundException {
  return new NotFoundException({
    type: 'https://guc.cm/errors/not-found',
    title: 'Article introuvable',
    status: 404,
    detail:
      `Aucun article publié ne correspond à ` + `"${orgSlug}/${itemSlug}".`,
    code: 'marketplace.item_not_found',
  });
}

/**
 * Mapper `CatalogItemsRow → CatalogItemResponse` (admin).
 *
 * ⚠️ **21 champs mappés** — correspondance exacte avec le DTO
 *    `CatalogItemResponse`. Aucune perte.
 *
 * ⚠️ **Dates converties en ISO strings** (`toISOString()`). `pg`
 *    retourne des `Date` JS pour `timestamptz`.
 *
 * ⚠️ **`metadata` et `tags` passés tels quels** — le driver `pg`
 *    parse les JSONB en `object` et les `text[]` en `string[]`. Pas
 *    de transformation.
 *
 * ⚠️ **Montants en string préservés** — `unitPrice` et
 *    `defaultTaxRatePercent` sont déjà des strings dans la row (cast
 *    `::text` du repo). Pas de conversion Number.
 */
function toResponse(row: CatalogItemsRow): CatalogItemResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    kind: row.kind,
    sku: row.sku,
    name: row.name,
    slug: row.slug,
    description: row.description,
    unit: row.unit,
    unitPrice: row.unitPrice,
    currency: row.currency,
    imageUrl: row.imageUrl,
    defaultTaxRatePercent: row.defaultTaxRatePercent,
    categoryId: row.categoryId,
    productTypeCode: row.productTypeCode,
    metadata: row.metadata,
    tags: row.tags,
    isFeatured: row.isFeatured,
    viewCount: row.viewCount,
    stockQuantity: row.stockQuantity,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Mapper `PublicCatalogItemsRow → PublicCatalogItemSummary` (liste
 * publique).
 *
 * ⚠️ **12 champs (projection minimale)** — payload ~200 octets par
 *    article.
 *
 * ⚠️ **Champs EXCLUS** (présents dans la row mais retirés ici) :
 *    `organizationId`, `sku`, `viewCount`, `isActive`, `createdAt`,
 *    `updatedAt`, `imageUrl` (remplacé par `primaryImageUrl`),
 *    `defaultTaxRatePercent`, `description`, `metadata`, `images`,
 *    `attributes`, `categoryId`, `categoryName`, `categoryImageUrl`.
 */
function toPublicSummary(row: PublicCatalogItemsRow): PublicCatalogItemSummary {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    kind: row.kind,
    unit: row.unit,
    unitPrice: row.unitPrice,
    currency: row.currency,
    primaryImageUrl: row.primaryImageUrl,
    categoryCode: row.categoryCode,
    productTypeCode: row.productTypeCode,
    tags: row.tags,
    isFeatured: row.isFeatured,
  };
}

/**
 * Mapper `PublicCatalogItemsRow → PublicCatalogItemDetails` (fiche
 * détail publique).
 *
 * ⚠️ **Étend `toPublicSummary`** avec 8 champs supplémentaires :
 *    `description`, `defaultTaxRatePercent`, `categoryName`,
 *    `categoryImageUrl`, `metadata`, `stockQuantity`, `images[]`,
 *    `attributes{}`.
 *
 * ⚠️ **`images[]`** — galerie complète ordonnée par position
 *    (pré-agrégée par `v_public_catalog_items` en JSONB).
 *
 * ⚠️ **`attributes{}`** — map `{ code_definition: value }` (pré-agrégée
 *    par `v_public_catalog_items` en JSONB via `jsonb_object_agg`).
 */
function toPublicDetails(row: PublicCatalogItemsRow): PublicCatalogItemDetails {
  return {
    ...toPublicSummary(row),
    description: row.description,
    defaultTaxRatePercent: row.defaultTaxRatePercent,
    categoryName: row.categoryName,
    categoryImageUrl: row.categoryImageUrl,
    metadata: row.metadata,
    stockQuantity: row.stockQuantity,
    images: row.images,
    attributes: row.attributes,
  };
}
