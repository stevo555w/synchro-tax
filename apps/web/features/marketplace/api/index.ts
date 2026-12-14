/**
 * Rôle : **Façade API de la feature marketplace** — point d'entrée
 * unique pour tous les appels HTTP du module (organisation, référentiel
 * global, public).
 *
 * **Périmètre couvert — 8 groupes de ressources, 40 endpoints** :
 *
 *   1. **Définitions d'attributs** — globales par type de produit,
 *      administrées par la plateforme; leur lecture publique sert aux
 *      formulaires d'articles.
 *
 *   2. **`attributeValues`** (3 endpoints) — valeurs d'attributs
 *      assignées à un article. Pas de CRUD complet : `GET` (liste),
 *      `PUT` (upsert idempotent), `DELETE` (hard delete 204).
 *
 *   3. **`catalogItems`** (7 endpoints) — articles du catalogue.
 *      - **Admin** (org-scoped) : `list`, `getById`, `create`,
 *        `update`, `delete` (soft-disable 204).
 *      - **Public** (`@Public()`) : `listPublic` (par slug d'org),
 *        `getPublicBySlug` (fiche détail avec galerie + attributs).
 *
 *   4. **`categories`** (6 endpoints) — lecture des catégories sélectionnées,
 *      recherche des catégories disponibles et sélection organisationnelle.
 *      - `list`, `tree`, `available`, `getById`.
 *      - `selectGlobal` (POST /:id/selection), `unselectGlobal`
 *        (DELETE /:id/selection) — gestion de la sélection des
 *        catégories globales.
 *
 *   5. **`globalCategories`** (6 endpoints, permission
 *      `platform.manage_references`) — catalogue global partagé des
 *      catégories.
 *      - `list`, `tree`, `getById`, `create`, `update`, `delete`
 *        (soft-disable 200 avec body).
 *
 *   6. **`images`** (7 endpoints, org-scoped) — galerie multi-images
 *      par article. CRUD complet sauf update/reorder/primary
 *      spécifiques.
 *      - `list` (galerie complète, pas de pagination), `getById`,
 *        `create`, `update`, `delete` (hard delete 204),
 *        `reorder` (PUT atomique, retourne la galerie complète),
 *        `setPrimary` (POST idempotent, retourne la galerie complète).
 *
 *   7. **`productTypes`** (5 endpoints) — référentiel **global** des
 *      types de produit (tshirt, sneaker, service_hour…). Pagination
 *      offset-based (`total`, `limit`, `offset`), pas de curseur.
 *      GET publics; mutations protégées par le rôle et la permission plateforme.
 *
 *   8. **`suggestions`** (4 endpoints, org-scoped) — suggestions IA
 *      de classification de produits.
 *      - `list`, `suggest` (création 201), `accept`, `reject`.
 *
 * ⚠️ **DELETE sémantique variable** — l'admin DOIT se fier au
 *    `Promise<T>` retourné :
 *      - `void` → HTTP 204 (hard delete : images, values, catalog items).
 *      - `T` → HTTP 200 avec body (soft-disable : attributeDefinitions et
 *        définitions globales de catégories).
 *    Le hook `onSuccess` reçoit la valeur (ou `undefined` pour 204).
 *
 * ⚠️ **Pagination mixte** :
 *      - **Curseur** : attributeDefinitions, catalogItems, categories,
 *        suggestions (`{ items, nextCursor }`) ;
 *      - **Offset** : productTypes (`{ items, total, limit, offset }`).
 *
 * ⚠️ **Public endpoints non authentifiés** — `catalogItems.listPublic`
 *    et `catalogItems.getPublicBySlug` sont `@Public()` : aucun cookie
 *    de session n'est requis. Utilisables depuis les pages vitrine.
 *
 * ⚠️ **`isPrimary` exclu des PATCH image** — la bascule primaire passe
 *    UNIQUEMENT par `setPrimary` (POST /:id/primary). Un PATCH avec
 *    `isPrimary` dans le body est silencieusement ignoré côté backend.
 *
 * ⚠️ **Codes d'erreur métier** (RFC 7807-like) :
 *    - `attributeDefinitions.not_found` (404)
 *    - `attributeDefinitions.code_taken` (409)
 *    - `attributeDefinitions.value_type_immutable` (409)
 *    - `attributeValues.type_mismatch` (422)
 *    - `attributeValues.value_too_large` (422)
 *    - `catalogItems.not_found` (404)
 *    - `catalogItems.sku_taken` (409)
 *    - `catalogItems.slug_taken` (409)
 *    - `categories.not_found` (404)
 *    - `categories.already_disabled` (409)
 *    - `categories.cycle_detected` (422)
 *    - `unique-violation` (409, SQLSTATE 23505; par exemple code déjà
 *      sélectionné par l'organisation)
 *    - `check-violation` (422, SQLSTATE 23514; sélection ou hiérarchie invalide)
 *    - `images.position_taken` (409)
 *    - `images.max_reached` (422)
 *    - `images.not_found` (404)
 *    - `suggestions.not_found` (404)
 *    - `suggestions.already_decided` (409)
 *
 * Dépend de :
 *   - `@/lib/api/client` (`http`)
 *   - `@workspace/contracts` (types OpenAPI)
 *
 * Utilisé par :
 *   - `features/marketplace/hooks/index.ts`
 *
 * Migrations d'origine :
 *   - `0004_marketplace`
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 */

import type {
  // ═══ Attributs — définitions ═══
  AttributeDefinitionResponse,
  CreateAttributeDefinitionRequest,
  UpdateAttributeDefinitionRequest,
  ProductTypeAttributeLinkResponse,
  ListProductTypeAttributeLinksResponseDto,
  SetProductTypeAttributeLinkRequest,
  AttributesControllerListDefinitionsQuery,
  ListAttributeDefinitionsResponseDto,

  // ═══ Attributs — valeurs par article ═══
  AttributeValueResponse,
  ListAttributeValuesForItemResponseDto,
  SetAttributeValueRequest,

  // ═══ Catalogue — admin ═══
  CatalogItemResponse,
  CreateCatalogItemRequest,
  UpdateCatalogItemRequest,
  CatalogItemsControllerListQuery,
  ListCatalogItemsResponseDto,

  // ═══ Catalogue — public ═══
  PublicCatalogItemDetails,
  CatalogItemsControllerListPublicBySlugQuery,
  ListPublicCatalogItemsResponseDto,

  // ═══ Catégories (org + plateforme) ═══
  CategoryResponse,
  CreateCategoryRequest,
  UpdateCategoryRequest,
  CategoriesControllerListQuery,
  CategoriesControllerListAvailableQuery,
  CategoriesControllerListGlobalQuery,
  ListCategoriesResponseDto,
  CategoriesControllerFindTreeQuery,
  CategoriesControllerFindGlobalTreeQuery,
  CategoryTreeResponseDto,

  // ═══ Images ═══
  ImageResponse,
  ListImagesResponseDto,
  CreateImageRequest,
  UpdateImageRequest,
  ReorderImagesRequest,

  // ═══ Types de produit (référentiel global) ═══
  ProductTypeResponse,
  ProductTypesControllerCreateBody,
  ProductTypesControllerListQuery,
  ProductTypesControllerUpdateBody,
  ListProductTypesResponseDto,

  // ═══ Suggestions ═══
  SuggestionResponse,
  SuggestionsControllerListQuery,
  ListSuggestionsResponseDto,
  SuggestProductTypeRequest,
  AcceptSuggestionRequest,
  RejectSuggestionRequest,
  // ═══ Opérations — catégories (contrat d'endpoint généré) ═══
  CategoriesControllerSelectResponse,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';

// ════════════════════════════════════════════════════════════════════════════
// CHEMINS BACKEND
// ════════════════════════════════════════════════════════════════════════════

/**
 * Chemins des endpoints `/v1/marketplace/*` (organisation, référentiel
 * global et public).
 *
 * ⚠️ **`encodeURIComponent`** — UUIDs, slugs et codes sont encodés par
 *    défense en profondeur (protection contre les IDs malformés).
 */
export const MARKETPLACE_BACKEND = {
  // ═════════════════════════════════════════════════════════════════════
  // Attributs — définitions
  // ═════════════════════════════════════════════════════════════════════
  // ═════════════════════════════════════════════════════════════════════
  // Attributs — valeurs par article
  // ═════════════════════════════════════════════════════════════════════
  attributeValues: {
    byItem: (itemId: string) =>
      `/v1/marketplace/catalog-items/${encodeURIComponent(itemId)}/attributes`,
    byItemAndDefinition: (itemId: string, definitionId: string) =>
      `/v1/marketplace/catalog-items/${encodeURIComponent(itemId)}/attributes/${encodeURIComponent(definitionId)}`,
  },

  // ═════════════════════════════════════════════════════════════════════
  // Catalogue — admin + public
  // ═════════════════════════════════════════════════════════════════════
  catalogItems: {
    collection: '/v1/marketplace/catalog-items',
    byId: (id: string) => `/v1/marketplace/catalog-items/${encodeURIComponent(id)}`,
    publicBySlug: (organizationSlug: string) =>
      `/v1/marketplace/${encodeURIComponent(organizationSlug)}/catalog-items`,
    publicBySlugAndItem: (organizationSlug: string, itemSlug: string) =>
      `/v1/marketplace/${encodeURIComponent(organizationSlug)}/catalog-items/${encodeURIComponent(itemSlug)}`,
  },

  // ═════════════════════════════════════════════════════════════════════
  // Catégories — org-scoped
  // ═════════════════════════════════════════════════════════════════════
  categories: {
    collection: '/v1/marketplace/categories',
    tree: '/v1/marketplace/categories/tree',
    available: '/v1/marketplace/categories/available',
    byId: (id: string) => `/v1/marketplace/categories/${encodeURIComponent(id)}`,
    selection: (id: string) => `/v1/marketplace/categories/${encodeURIComponent(id)}/selection`,
  },

  // ═════════════════════════════════════════════════════════════════════
  // Catégories — référentiel global
  // ═════════════════════════════════════════════════════════════════════
  globalCategories: {
    collection: '/v1/marketplace/global-categories',
    tree: '/v1/marketplace/global-categories/tree',
    byId: (id: string) => `/v1/marketplace/global-categories/${encodeURIComponent(id)}`,
  },

  // ═════════════════════════════════════════════════════════════════════
  // Images
  // ═════════════════════════════════════════════════════════════════════
  images: {
    byItem: (itemId: string) =>
      `/v1/marketplace/catalog-items/${encodeURIComponent(itemId)}/images`,
    reorder: (itemId: string) =>
      `/v1/marketplace/catalog-items/${encodeURIComponent(itemId)}/images/reorder`,
    byItemAndId: (itemId: string, imageId: string) =>
      `/v1/marketplace/catalog-items/${encodeURIComponent(itemId)}/images/${encodeURIComponent(imageId)}`,
    primary: (itemId: string, imageId: string) =>
      `/v1/marketplace/catalog-items/${encodeURIComponent(itemId)}/images/${encodeURIComponent(imageId)}/primary`,
  },

  // ═════════════════════════════════════════════════════════════════════
  // Types de produit (référentiel global)
  // ═════════════════════════════════════════════════════════════════════
  productTypes: {
    collection: '/v1/marketplace/product-types',
    byCode: (code: string) => `/v1/marketplace/product-types/${encodeURIComponent(code)}`,
    attributeDefinitions: (code: string) =>
      `/v1/marketplace/product-types/${encodeURIComponent(code)}/attribute-definitions`,
    attributeDefinitionsByScope: (scope: string) =>
      `/v1/marketplace/product-type-scopes/${encodeURIComponent(scope)}/attribute-definitions`,
    attributeDefinitionByScopeAndId: (scope: string, definitionId: string) =>
      `/v1/marketplace/product-type-scopes/${encodeURIComponent(scope)}/attribute-definitions/${encodeURIComponent(definitionId)}`,
    attributeLinksByType: (code: string) =>
      `/v1/marketplace/product-types/${encodeURIComponent(code)}/attribute-links`,
    attributeLinkByTypeAndId: (code: string, definitionId: string) =>
      `/v1/marketplace/product-types/${encodeURIComponent(code)}/attribute-links/${encodeURIComponent(definitionId)}`,
  },

  // ═════════════════════════════════════════════════════════════════════
  // Suggestions IA
  // ═════════════════════════════════════════════════════════════════════
  suggestions: {
    collection: '/v1/marketplace/suggestions',
    suggest: '/v1/marketplace/suggestions/suggest',
    accept: (id: string) => `/v1/marketplace/suggestions/${encodeURIComponent(id)}/accept`,
    reject: (id: string) => `/v1/marketplace/suggestions/${encodeURIComponent(id)}/reject`,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// FAÇADE API
// ════════════════════════════════════════════════════════════════════════════

/**
 * Façade API du module marketplace — toutes les opérations HTTP
 * publiées par les contrôleurs `marketplace/*`.
 */
export const marketplaceApi = {
  // ══════════════════════════════════════════════════════════════════════════
  // ATTRIBUTS — DÉFINITIONS GLOBALES PAR SCOPE DE TYPE PRODUIT
  // ══════════════════════════════════════════════════════════════════════════

  attributeDefinitions: {
    /** Liste les définitions actives d'un type, pour les formulaires. */
    list: (
      productTypeCode: string,
      query: AttributesControllerListDefinitionsQuery = {},
    ): Promise<ListAttributeDefinitionsResponseDto> =>
      http.get<ListAttributeDefinitionsResponseDto>(
        MARKETPLACE_BACKEND.productTypes.attributeDefinitions(productTypeCode),
        { query },
      ),
  },

  /** Écritures réservées aux administrateurs de la plateforme. */
  platformProductTypeAttributeDefinitions: {
    list: (
      scope: string,
      query: AttributesControllerListDefinitionsQuery = {},
    ): Promise<ListAttributeDefinitionsResponseDto> =>
      http.get<ListAttributeDefinitionsResponseDto>(
        MARKETPLACE_BACKEND.productTypes.attributeDefinitionsByScope(scope),
        { query },
      ),
    get: (scope: string, definitionId: string): Promise<AttributeDefinitionResponse> =>
      http.get<AttributeDefinitionResponse>(
        MARKETPLACE_BACKEND.productTypes.attributeDefinitionByScopeAndId(scope, definitionId),
      ),
    create: (
      scope: string,
      body: CreateAttributeDefinitionRequest,
    ): Promise<AttributeDefinitionResponse> =>
      http.post<AttributeDefinitionResponse>(
        MARKETPLACE_BACKEND.productTypes.attributeDefinitionsByScope(scope),
        body,
      ),
    update: (
      scope: string,
      definitionId: string,
      body: UpdateAttributeDefinitionRequest,
    ): Promise<AttributeDefinitionResponse> =>
      http.patch<AttributeDefinitionResponse>(
        MARKETPLACE_BACKEND.productTypes.attributeDefinitionByScopeAndId(scope, definitionId),
        body,
      ),
    delete: (scope: string, definitionId: string): Promise<AttributeDefinitionResponse> =>
      http.delete<AttributeDefinitionResponse>(
        MARKETPLACE_BACKEND.productTypes.attributeDefinitionByScopeAndId(scope, definitionId),
      ),
  },

  /** Associations type-définition, configurées par l'administration plateforme. */
  platformProductTypeAttributeLinks: {
    list: (productTypeCode: string): Promise<ListProductTypeAttributeLinksResponseDto> =>
      http.get<ListProductTypeAttributeLinksResponseDto>(
        MARKETPLACE_BACKEND.productTypes.attributeLinksByType(productTypeCode),
      ),
    set: (
      productTypeCode: string,
      definitionId: string,
      body: SetProductTypeAttributeLinkRequest,
    ): Promise<ProductTypeAttributeLinkResponse> =>
      http.put<ProductTypeAttributeLinkResponse>(
        MARKETPLACE_BACKEND.productTypes.attributeLinkByTypeAndId(productTypeCode, definitionId),
        body,
      ),
    delete: (productTypeCode: string, definitionId: string): Promise<void> =>
      http.delete<void>(
        MARKETPLACE_BACKEND.productTypes.attributeLinkByTypeAndId(productTypeCode, definitionId),
      ),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // ATTRIBUTS — VALEURS PAR ARTICLE (org-scoped)
  // ══════════════════════════════════════════════════════════════════════════

  attributeValues: {
    /**
     * `GET /v1/marketplace/catalog-items/:itemId/attributes` — liste
     * des valeurs assignées à l'article (pas de pagination).
     *
     * ⚠️ **Pas de JOIN sur les noms** — la réponse contient les UUIDs
     *    bruts (`attributeDefinitionId`). Le client fait le JOIN avec
     *    `attributeDefinitions.list(productTypeCode)` (mise en cache).
     *
     * @throws `ApiError` — 401 ; 403 ; 404 `catalogItems.not_found`.
     */
    listByItem: (itemId: string): Promise<ListAttributeValuesForItemResponseDto> =>
      http.get<ListAttributeValuesForItemResponseDto>(
        MARKETPLACE_BACKEND.attributeValues.byItem(itemId),
      ),

    /**
     * `PUT /v1/marketplace/catalog-items/:itemId/attributes/:definitionId` —
     * **upsert idempotent** de la valeur.
     *
     * ⚠️ **Validation sémantique côté service** — la forme de `value`
     *    doit correspondre au `valueType` de la définition
     *    (`text`→string, `number`→number, `color`→`#rrggbb`,
     *    `select`→string∈possibleValues, `multiselect`→string[]⊆
     *    possibleValues, `boolean`→boolean). Mismatch → 422
     *    `attributeValues.type_mismatch`.
     *
     * ⚠️ **Taille max 2 Ko** — la valeur sérialisée JSON doit être
     *    ≤ 2 Ko. Sinon 422 `attributeValues.value_too_large`.
     *
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ;
     *   422 `type_mismatch` ou `value_too_large`.
     */
    setValue: (
      itemId: string,
      definitionId: string,
      body: SetAttributeValueRequest,
    ): Promise<AttributeValueResponse> =>
      http.put<AttributeValueResponse>(
        MARKETPLACE_BACKEND.attributeValues.byItemAndDefinition(itemId, definitionId),
        body,
      ),

    /**
     * `DELETE /v1/marketplace/catalog-items/:itemId/attributes/:definitionId` —
     * **hard delete** de la valeur assignée.
     *
     * ⚠️ **HTTP 204** — pas de body.
     *
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    deleteValue: (itemId: string, definitionId: string): Promise<void> =>
      http.delete<void>(
        MARKETPLACE_BACKEND.attributeValues.byItemAndDefinition(itemId, definitionId),
      ),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // CATALOGUE — ADMIN (org-scoped)
  // ══════════════════════════════════════════════════════════════════════════

  catalogItems: {
    /**
     * `GET /v1/marketplace/catalog-items` — liste paginée (curseur)
     * des articles du catalogue de l'organisation.
     *
     * Filtres : `kind`, `categoryId`, `productTypeCode`, `isActive`,
     * `search`, `cursor`, `limit`.
     *
     * @throws `ApiError` — 400 ; 401 ; 403.
     */
    list: (query: CatalogItemsControllerListQuery = {}): Promise<ListCatalogItemsResponseDto> =>
      http.get<ListCatalogItemsResponseDto>(MARKETPLACE_BACKEND.catalogItems.collection, { query }),

    /**
     * `GET /v1/marketplace/catalog-items/:id` — détail admin.
     *
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    getById: (id: string): Promise<CatalogItemResponse> =>
      http.get<CatalogItemResponse>(MARKETPLACE_BACKEND.catalogItems.byId(id)),

    /**
     * `POST /v1/marketplace/catalog-items` — crée un article.
     *
     * ⚠️ `kind` et `currency` **immuables** après création.
     * ⚠️ `sku` unique par org (insensible à la casse).
     * ⚠️ `slug` unique par org.
     *
     * @throws `ApiError` — 400 ; 401 ; 403 ;
     *   409 `sku_taken` ou `slug_taken`.
     */
    create: (body: CreateCatalogItemRequest): Promise<CatalogItemResponse> =>
      http.post<CatalogItemResponse>(MARKETPLACE_BACKEND.catalogItems.collection, body),

    /**
     * `PATCH /v1/marketplace/catalog-items/:id` — mise à jour.
     *
     * ⚠️ `kind` et `currency` exclus (409 si tentés).
     *
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
     */
    update: (id: string, body: UpdateCatalogItemRequest): Promise<CatalogItemResponse> =>
      http.patch<CatalogItemResponse>(MARKETPLACE_BACKEND.catalogItems.byId(id), body),

    /**
     * `DELETE /v1/marketplace/catalog-items/:id` — **soft-disable**
     * (`is_active = false`).
     *
     * ⚠️ **HTTP 204** — pas de body.
     *
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    delete: (id: string): Promise<void> =>
      http.delete<void>(MARKETPLACE_BACKEND.catalogItems.byId(id)),

    // ─── Public (@Public(), anonyme) ─────────────────────────────────

    /**
     * `GET /v1/marketplace/:slug/catalog-items` — liste publique des
     * articles d'une organisation publiée (par slug).
     *
     * ⚠️ **`@Public()`** — aucun cookie de session requis.
     *
     * Filtres : `categoryCode`, `productTypeCode`, `tag`, `featured`,
     * `search`, `cursor`, `limit`.
     *
     * @throws `ApiError` — 400 ; 404 `organizations.not_found` si le
     *   slug ne correspond à aucune org publiée.
     */
    listPublic: (
      organizationSlug: string,
      query: CatalogItemsControllerListPublicBySlugQuery = {},
    ): Promise<ListPublicCatalogItemsResponseDto> =>
      http.get<ListPublicCatalogItemsResponseDto>(
        MARKETPLACE_BACKEND.catalogItems.publicBySlug(organizationSlug),
        { query },
      ),

    /**
     * `GET /v1/marketplace/:slug/catalog-items/:itemSlug` — fiche
     * publique détaillée (galerie + attributs agrégés).
     *
     * ⚠️ **`@Public()`** — aucun cookie de session requis.
     *
     * @throws `ApiError` — 404 `catalogItems.not_found` si l'item
     *   n'existe pas ou n'est pas publié.
     */
    getPublicBySlug: (
      organizationSlug: string,
      itemSlug: string,
    ): Promise<PublicCatalogItemDetails> =>
      http.get<PublicCatalogItemDetails>(
        MARKETPLACE_BACKEND.catalogItems.publicBySlugAndItem(organizationSlug, itemSlug),
      ),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // CATÉGORIES — ORG-SCOPED
  // ══════════════════════════════════════════════════════════════════════════

  categories: {
    /**
     * `GET /v1/marketplace/categories` — liste plate paginée (curseur).
     *
     * Filtres : `parentId`, `isActive`, `search`, `cursor`, `limit`.
     *
     * @throws `ApiError` — 400 ; 401 ; 403.
     */
    list: (query: CategoriesControllerListQuery = {}): Promise<ListCategoriesResponseDto> =>
      http.get<ListCategoriesResponseDto>(MARKETPLACE_BACKEND.categories.collection, { query }),

    /**
     * `GET /v1/marketplace/categories/tree` — arbre récursif (racines
     * + descendants jusqu'à `maxDepth`).
     *
     * ⚠️ **Pas de pagination** — la hiérarchie est bornée par
     *    `maxDepth` (défaut serveur).
     *
     * Filtres : `includeInactive`, `maxDepth`.
     *
     * @param query Profondeur maximale et choix d'inclure les catégories
     *              désactivées.
     * @returns Arbre hiérarchique `{ items }`.
     * @throws `ApiError` — 400 ; 401 ; 403.
     */
    tree: (query: CategoriesControllerFindTreeQuery = {}): Promise<CategoryTreeResponseDto> =>
      http.get<CategoryTreeResponseDto>(MARKETPLACE_BACKEND.categories.tree, {
        query,
      }),

    /**
     * `GET /v1/marketplace/categories/available` — catégories
     * **globales** sélectionnables par l'organisation (catalogue
     * plateforme non encore sélectionné par l'org).
     *
     * @param query Filtres de disponibilité et pagination keyset.
     * @returns Page des catégories globales sélectionnables.
     * @throws `ApiError` — 401 ; 403.
     */
    available: (
      query: CategoriesControllerListAvailableQuery = {},
    ): Promise<ListCategoriesResponseDto> =>
      http.get<ListCategoriesResponseDto>(MARKETPLACE_BACKEND.categories.available, { query }),

    /**
     * `GET /v1/marketplace/categories/:id` — détail.
     *
     * @param id UUID de la catégorie sélectionnée par l'organisation.
     * @returns DTO complet de la catégorie.
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    getById: (id: string): Promise<CategoryResponse> =>
      http.get<CategoryResponse>(MARKETPLACE_BACKEND.categories.byId(id)),

    /**
     * `POST /v1/marketplace/categories/:id/selection` — sélectionne
     * une **catégorie globale** dans le périmètre de l'organisation.
     *
     * ⚠️ **Idempotent sur l'état** — si déjà sélectionnée, aucun doublon
     * n'est créé; le serveur renvoie tout de même `201` avec la catégorie.
     *
     * @param id UUID de la catégorie globale à sélectionner.
     * @returns La définition sélectionnée (`CategoryResponse`), réponse HTTP
     *          `201` avec corps.
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409 (code déjà sélectionné) ;
     *   422 (catégorie inactive ou parent non sélectionné).
     */
    selectGlobal: (id: string): Promise<CategoriesControllerSelectResponse> =>
      http.post<CategoriesControllerSelectResponse>(MARKETPLACE_BACKEND.categories.selection(id)),

    /**
     * `DELETE /v1/marketplace/categories/:id/selection` — retire une
     * catégorie globale de la sélection de l'organisation.
     *
     * ⚠️ **Non idempotent** — une sélection absente renvoie `404`
     * `categories.not_found`; `204` est renvoyé uniquement si une ligne a
     * été supprimée.
     *
     * @param id UUID de la catégorie globale à désélectionner.
     * @returns `void`; réponse HTTP `204` sans corps.
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ;
     *   422 si des enfants sélectionnés ou des articles en dépendent.
     */
    unselectGlobal: (id: string): Promise<void> =>
      http.delete<void>(MARKETPLACE_BACKEND.categories.selection(id)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // CATÉGORIES — RÉFÉRENTIEL GLOBAL
  // ══════════════════════════════════════════════════════════════════════════

  globalCategories: {
    /**
     * `GET /v1/marketplace/global-categories` — liste plate paginée
     * des catégories globales.
     *
     * ⚠️ **Permission `platform.manage_references`** requise.
     *
     * @param query Filtres du référentiel et pagination keyset.
     * @returns Page plate du référentiel global.
     * @throws `ApiError` — 401 ; 403.
     */
    list: (query: CategoriesControllerListGlobalQuery = {}): Promise<ListCategoriesResponseDto> =>
      http.get<ListCategoriesResponseDto>(MARKETPLACE_BACKEND.globalCategories.collection, {
        query,
      }),

    /**
     * `GET /v1/marketplace/global-categories/tree` — arbre récursif
     * du catalogue **global**.
     *
     * @param query Profondeur maximale et inclusion éventuelle des inactives.
     * @returns Arbre global `{ items }`.
     * @throws `ApiError` — 401 ; 403.
     */
    tree: (query: CategoriesControllerFindGlobalTreeQuery = {}): Promise<CategoryTreeResponseDto> =>
      http.get<CategoryTreeResponseDto>(MARKETPLACE_BACKEND.globalCategories.tree, { query }),

    /**
     * `GET /v1/marketplace/global-categories/:id` — détail du référentiel.
     *
     * @param id UUID de la définition globale.
     * @returns DTO de la catégorie globale, active ou non.
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    getById: (id: string): Promise<CategoryResponse> =>
      http.get<CategoryResponse>(MARKETPLACE_BACKEND.globalCategories.byId(id)),

    /**
     * `POST /v1/marketplace/global-categories` — crée une catégorie
     * **globale** (partagée).
     *
     * @param body Champs de création de la définition globale.
     * @returns Catégorie créée (HTTP 201).
     * @throws `ApiError` — 400 ; 401 ; 403 ; 422 si le parent est invalide.
     */
    create: (body: CreateCategoryRequest): Promise<CategoryResponse> =>
      http.post<CategoryResponse>(MARKETPLACE_BACKEND.globalCategories.collection, body),

    /**
     * `PATCH /v1/marketplace/global-categories/:id` — mise à jour
     * cross-org.
     *
     * @param id UUID de la définition globale à modifier.
     * @param body Champs modifiables; le code stable est immuable.
     * @returns Catégorie mise à jour (HTTP 200).
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ;
     *   422 `categories.cycle_detected` ou parent incompatible.
     */
    update: (id: string, body: UpdateCategoryRequest): Promise<CategoryResponse> =>
      http.patch<CategoryResponse>(MARKETPLACE_BACKEND.globalCategories.byId(id), body),

    /**
     * `DELETE /v1/marketplace/global-categories/:id` — **soft-disable**
     * (retourne la row désactivée, HTTP 200 avec body).
     *
     * @param id UUID de la définition globale à désactiver.
     * @returns Catégorie désactivée (`isActive: false`).
     * @throws `ApiError` — 401 ; 403 ; 404 ; 409
     *   `categories.already_disabled`.
     */
    delete: (id: string): Promise<CategoryResponse> =>
      http.delete<CategoryResponse>(MARKETPLACE_BACKEND.globalCategories.byId(id)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // IMAGES (sous-ressource de catalog-items)
  // ══════════════════════════════════════════════════════════════════════════

  images: {
    /**
     * `GET /v1/marketplace/catalog-items/:itemId/images` — galerie
     * complète triée par `position` ASC (pas de pagination, 21 max).
     *
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    listByItem: (itemId: string): Promise<ListImagesResponseDto> =>
      http.get<ListImagesResponseDto>(MARKETPLACE_BACKEND.images.byItem(itemId)),

    /**
     * `GET /v1/marketplace/catalog-items/:itemId/images/:id` — détail
     * d'une image.
     *
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    getById: (itemId: string, imageId: string): Promise<ImageResponse> =>
      http.get<ImageResponse>(MARKETPLACE_BACKEND.images.byItemAndId(itemId, imageId)),

    /**
     * `POST /v1/marketplace/catalog-items/:itemId/images` — ajoute
     * une image.
     *
     * ⚠️ `position` **obligatoire** (0..20). 409 `images.position_taken`
     *    si déjà occupée — utiliser `reorder` pour les swaps.
     * ⚠️ `isPrimary` optionnel — au plus une par article.
     *
     * @throws `ApiError` — 400 ; 401 ; 403 ;
     *   409 `position_taken` ; 422 `max_reached`.
     */
    create: (itemId: string, body: CreateImageRequest): Promise<ImageResponse> =>
      http.post<ImageResponse>(MARKETPLACE_BACKEND.images.byItem(itemId), body),

    /**
     * `PATCH /v1/marketplace/catalog-items/:itemId/images/:id` — mise
     * à jour.
     *
     * ⚠️ **`isPrimary` exclu** — utiliser `setPrimary`.
     * ⚠️ `position` peut échouer 409 si occupée.
     *
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
     */
    update: (itemId: string, imageId: string, body: UpdateImageRequest): Promise<ImageResponse> =>
      http.patch<ImageResponse>(MARKETPLACE_BACKEND.images.byItemAndId(itemId, imageId), body),

    /**
     * `DELETE /v1/marketplace/catalog-items/:itemId/images/:id` —
     * **hard delete**.
     *
     * ⚠️ **HTTP 204** — pas de body.
     *
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    delete: (itemId: string, imageId: string): Promise<void> =>
      http.delete<void>(MARKETPLACE_BACKEND.images.byItemAndId(itemId, imageId)),

    /**
     * `PUT /v1/marketplace/catalog-items/:itemId/images/reorder` —
     * réordonnancement atomique (positions DEFERRABLE côté DB).
     *
     * ⚠️ Retourne la **galerie complète réordonnée** (évite un
     *    round-trip supplémentaire).
     *
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
     */
    reorder: (itemId: string, body: ReorderImagesRequest): Promise<ListImagesResponseDto> =>
      http.put<ListImagesResponseDto>(MARKETPLACE_BACKEND.images.reorder(itemId), body),

    /**
     * `POST /v1/marketplace/catalog-items/:itemId/images/:id/primary` —
     * **bascule primaire** (idempotent, HTTP 200).
     *
     * ⚠️ **HTTP 200 (pas 201)** — action idempotente.
     * ⚠️ Retourne la **galerie complète** après bascule.
     * ⚠️ Trigger DB `catalog_item_images_sync` synchronise
     *    `catalog_items.image_url` avec l'image primaire.
     *
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    setPrimary: (itemId: string, imageId: string): Promise<ListImagesResponseDto> =>
      http.post<ListImagesResponseDto>(MARKETPLACE_BACKEND.images.primary(itemId, imageId)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // TYPES DE PRODUIT (référentiel global)
  // ══════════════════════════════════════════════════════════════════════════

  productTypes: {
    /**
     * `GET /v1/marketplace/product-types` — liste **offset-based**
     * (`{ items, total, limit, offset }`, pas de curseur).
     *
     * Filtres : `scope`, `isActive`, `search`, `limit`, `offset`.
     *
     * ⚠️ **Référentiel global** — pas de `organizationId`, partagé
     *    entre toutes les organisations.
     *
     * @throws `ApiError` — 400 ; (public, probablement aucun 401).
     */
    list: (query: ProductTypesControllerListQuery = {}): Promise<ListProductTypesResponseDto> =>
      http.get<ListProductTypesResponseDto>(MARKETPLACE_BACKEND.productTypes.collection, { query }),

    /**
     * `GET /v1/marketplace/product-types/:code` — détail par code
     * technique (`tshirt`, `sneaker`, `service_hour`…).
     *
     * @throws `ApiError` — 404 `productTypes.not_found`.
     */
    getByCode: (code: string): Promise<ProductTypeResponse> =>
      http.get<ProductTypeResponse>(MARKETPLACE_BACKEND.productTypes.byCode(code)),

    /**
     * `POST /v1/marketplace/product-types` — crée un type global (201).
     *
     * Le code devient une clé primaire référencée par les articles et reste
     * immuable. Les associations d'attributs se configurent séparément.
     *
     * @throws `ApiError` — 400 body invalide ; 403 permission requise ;
     *         409 code déjà utilisé.
     */
    create: (body: ProductTypesControllerCreateBody): Promise<ProductTypeResponse> =>
      http.post<ProductTypeResponse>(MARKETPLACE_BACKEND.productTypes.collection, body),

    /**
     * `PATCH /v1/marketplace/product-types/:code` — met à jour les champs
     * fournis ou réactive un type via `isActive: true`.
     *
     * Le code est immuable. Changer le scope retire les associations de
     * définitions propres à l'ancien scope.
     *
     * @throws `ApiError` — 400 body invalide ; 403 permission requise ;
     *         404 code inconnu.
     */
    update: (code: string, body: ProductTypesControllerUpdateBody): Promise<ProductTypeResponse> =>
      http.patch<ProductTypeResponse>(MARKETPLACE_BACKEND.productTypes.byCode(code), body),

    /**
     * `DELETE /v1/marketplace/product-types/:code` — désactivation logique
     * (HTTP 200 avec la ligne modifiée). Les articles associés sont conservés.
     *
     * @throws `ApiError` — 403 permission requise ; 404 code inconnu ;
     *         409 type déjà désactivé.
     */
    delete: (code: string): Promise<ProductTypeResponse> =>
      http.delete<ProductTypeResponse>(MARKETPLACE_BACKEND.productTypes.byCode(code)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // SUGGESTIONS IA (org-scoped)
  // ══════════════════════════════════════════════════════════════════════════

  suggestions: {
    /**
     * `GET /v1/marketplace/suggestions` — liste paginée (curseur) des
     * suggestions IA.
     *
     * Filtres : `accepted` (pending/true/false), `hasSuggestion`,
     * `suggestedTypeCode`, `search`, `cursor`, `limit`.
     *
     * @throws `ApiError` — 400 ; 401 ; 403.
     */
    list: (query: SuggestionsControllerListQuery = {}): Promise<ListSuggestionsResponseDto> =>
      http.get<ListSuggestionsResponseDto>(MARKETPLACE_BACKEND.suggestions.collection, { query }),

    /**
     * `POST /v1/marketplace/suggestions/suggest` — lance une suggestion
     * IA (création 201).
     *
     * ⚠️ **Retourne la row créée** — statut `accepted: null` (pending).
     *    Le client arbitre via `accept` / `reject`.
     *
     * @throws `ApiError` — 400 ; 401 ; 403 ; 422 (input invalide).
     */
    suggest: (body: SuggestProductTypeRequest): Promise<SuggestionResponse> =>
      http.post<SuggestionResponse>(MARKETPLACE_BACKEND.suggestions.suggest, body),

    /**
     * `POST /v1/marketplace/suggestions/:id/accept` — **accepte** la
     * suggestion (statut `accepted: true`, `acceptedAt` renseigné).
     *
     * ⚠️ **Décision terminale** — 409 `already_decided` si déjà tranchée.
     *
     * @throws `ApiError` — 401 ; 403 ; 404 ; 409 `already_decided`.
     */
    accept: (
      id: string,
      body: AcceptSuggestionRequest = {} as AcceptSuggestionRequest,
    ): Promise<SuggestionResponse> =>
      http.post<SuggestionResponse>(MARKETPLACE_BACKEND.suggestions.accept(id), body),

    /**
     * `POST /v1/marketplace/suggestions/:id/reject` — **refuse** la
     * suggestion (statut `accepted: false`, `acceptedAt` renseigné).
     *
     * ⚠️ **Décision terminale** — 409 `already_decided` si déjà tranchée.
     *
     * @throws `ApiError` — 401 ; 403 ; 404 ; 409 `already_decided`.
     */
    reject: (
      id: string,
      body: RejectSuggestionRequest = {} as RejectSuggestionRequest,
    ): Promise<SuggestionResponse> =>
      http.post<SuggestionResponse>(MARKETPLACE_BACKEND.suggestions.reject(id), body),
  },
} as const;

/**
 * Type complet de la façade marketplace.
 */
export type MarketplaceApi = typeof marketplaceApi;
