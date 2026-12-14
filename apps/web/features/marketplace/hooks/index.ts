/**
 * Rôle : **Hooks TanStack Query du module marketplace** — wrappers typés
 * autour de `marketplaceApi` (organisation, référentiel global, public).
 *
 * **Couverture complète des ressources Marketplace** :
 *
 *   **Attributs** — définitions globales par type :
 *     `useAttributeDefinitions`, `usePlatformProductTypeAttributeDefinitions`,
 *     `useCreateProductTypeAttributeDefinition`,
 *     `useUpdateProductTypeAttributeDefinition`,
 *     `useDeleteProductTypeAttributeDefinition`.
 *
 *   **Attributs** — valeurs par article :
 *     `useCatalogItemAttributeValues`, `useSetAttributeValue`,
 *     `useDeleteAttributeValue` (3).
 *
 *   **Catalogue** — admin :
 *     `useCatalogItems`, `useCatalogItem`, `useCreateCatalogItem`,
 *     `useUpdateCatalogItem`, `useDeleteCatalogItem` (5).
 *
 *   **Catalogue** — public :
 *     `usePublicCatalogItems`, `usePublicCatalogItem` (2).
 *
 *   **Catégories** — lecture/sélection organisationnelle :
 *     `useCategories`, `useCategoryTree`, `useAvailableCategories`,
 *     `useCategory`, `useSelectGlobalCategory`,
 *     `useUnselectGlobalCategory` (6).
 *
 *   **Catégories** — référentiel global :
 *     `useGlobalCategories`, `useGlobalCategoryTree`,
 *     `useGlobalCategory`, `useCreateGlobalCategory`,
 *     `useUpdateGlobalCategory`, `useDeleteGlobalCategory` (6).
 *
 *   **Images** :
 *     `useCatalogItemImages`, `useCatalogItemImage`,
 *     `useCreateCatalogItemImage`, `useUpdateCatalogItemImage`,
 *     `useDeleteCatalogItemImage`, `useReorderCatalogItemImages`,
 *     `useSetPrimaryCatalogItemImage` (7).
 *
 *   **Types de produit** (référentiel global) :
 *     `useProductTypes`, `useProductType`, `useCreateProductType`,
 *     `useUpdateProductType`, `useDeleteProductType` (5).
 *
 *   **Suggestions IA** :
 *     `useSuggestions`, `useSuggestProductType`,
 *     `useAcceptSuggestion`, `useRejectSuggestion` (4).
 *
 * ⚠️ **Invalidation ciblée** — chaque mutation invalide les clés
 *    impactées :
 *       - CRUD définitions → `attributeDefinitions.all()` ;
 *      - valeurs → `attributeValues.byItem(itemId)` +
 *        `catalogItems.detail(itemId)` ;
 *      - CRUD catalogue → `catalogItems.all()` ;
 *      - sélection globale → `categories.all()` + `categories.tree()` +
 *        `categories.available()` ;
 *      - CRUD global catégories →
 *        `globalCategories.all()` + `globalCategories.tree()` +
 *        `categories.all()` + `categories.available()` ;
 *      - CRUD images → `images.byItem(itemId)` +
 *        `catalogItems.detail(itemId)` (trigger DB sync image_url) ;
 *      - CRUD types de produit → `productTypes.all()` + détail concerné ;
 *       - associations attribut/type → `productTypeAttributeLinks.byProductType()`
 *         + `productTypes.all()` (compteurs d'associations) ;
 *      - suggestions → `suggestions.all()`.
 *
 * ⚠️ **`enabled` conditionnel** — les hooks `detail` et `byItem`
 *    désactivent la query si l'ID parent est vide (évite des fetch
 *    sur `/undefined`).
 *
 * ⚠️ **`useSetPrimaryCatalogItemImage` — invalidation DOUBLE** —
 *    invalide aussi `catalogItems.detail(itemId)` car le trigger DB
 *    `catalog_item_images_sync` met à jour `catalog_items.image_url`.
 *
 * ⚠️ **Pagination mixte** — `useProductTypes` reçoit une query
 *    offset-based (`limit`, `offset`) ; tous les autres reçoivent une
 *    query curseur-based (`cursor`, `limit`).
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useQuery`, `useMutation`,
 *     `useQueryClient`, `UseQueryResult`, `UseMutationResult`,
 *     `UseQueryOptions`)
 *   - `@workspace/contracts` (types OpenAPI)
 *   - `@/features/marketplace/api` (`marketplaceApi`)
 *   - `@/lib/state/query-keys` (`marketplaceKeys`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/o/[organizationId]/marketplace/...`
 *   - `app/[locale]/(public)/m/[slug]/...` (pages vitrine)
 *   - `app/[locale]/(app)/admin/marketplace/...` (admin plateforme)
 *
 * Migrations d'origine :
 *   - `0004_marketplace`
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 */

'use client';

import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';

import type {
  // ═══ Attributs — définitions globales ═══
  AttributeDefinitionResponse,
  CreateAttributeDefinitionRequest,
  UpdateAttributeDefinitionRequest,
  ProductTypeAttributeLinkResponse,
  ListProductTypeAttributeLinksResponseDto,
  SetProductTypeAttributeLinkRequest,
  AttributesControllerListDefinitionsQuery,
  ListAttributeDefinitionsResponseDto,

  // ═══ Attributs — valeurs ═══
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

  // ═══ Catégories ═══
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
  CategoriesControllerSelectResponse,

  // ═══ Images ═══
  ImageResponse,
  ListImagesResponseDto,
  CreateImageRequest,
  UpdateImageRequest,
  ReorderImagesRequest,

  // ═══ Types de produit ═══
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
} from '@workspace/contracts';

import { marketplaceApi } from '@/features/marketplace/api';
import { marketplaceKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES COMMUNS
// ════════════════════════════════════════════════════════════════════════════

/** Options standards d'une query marketplace. */
export type MarketplaceQueryOptions<TData> = Omit<
  UseQueryOptions<TData, Error, TData>,
  'queryKey' | 'queryFn'
>;

/** Callbacks optionnels des mutations marketplace. */
export interface MarketplaceMutationCallbacks<TData> {
  onSuccess?: (data: TData) => void;
  onError?: (error: Error) => void;
}

/**
 * Helper interne — mutation avec invalidation par préfixe.
 *
 * ⚠️ **`invalidationKeys` statique** OU **fonction des variables** —
 *    même pattern que `usePlatformMutation`. Les mutations images
 *    dépendent de `itemId` (variable) → fonction.
 */
function useMarketplaceMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidationKeys:
    readonly (readonly unknown[])[] | ((variables: TVariables) => readonly (readonly unknown[])[]),
  callbacks: MarketplaceMutationCallbacks<TData> = {},
): UseMutationResult<TData, Error, TVariables> {
  const queryClient = useQueryClient();

  return useMutation<TData, Error, TVariables>({
    mutationFn,
    onSuccess: (data, variables) => {
      const keys =
        typeof invalidationKeys === 'function' ? invalidationKeys(variables) : invalidationKeys;
      for (const queryKey of keys) {
        void queryClient.invalidateQueries({ queryKey });
      }
      callbacks.onSuccess?.(data);
    },
    onError: (error) => callbacks.onError?.(error),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ATTRIBUTS — DÉFINITIONS (queries)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de définitions d'attributs.
 *
 * @param query   Filtres (`valueType`, `isActive`, `search`) + pagination.
 * @param options Options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 */
export function useAttributeDefinitions(
  productTypeCode: string,
  query: AttributesControllerListDefinitionsQuery = {},
  options: MarketplaceQueryOptions<ListAttributeDefinitionsResponseDto> = {},
): UseQueryResult<ListAttributeDefinitionsResponseDto> {
  const effectiveQuery = { ...query, isActive: query.isActive ?? 'true' };
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.attributeDefinitions.list(productTypeCode, effectiveQuery),
    queryFn: () => marketplaceApi.attributeDefinitions.list(productTypeCode, effectiveQuery),
    enabled: Boolean(productTypeCode) && (options.enabled ?? true),
  });
}

/**
 * Charge toutes les définitions (actives et désactivées) d'un type pour
 * l'administration plateforme.
 */
export function usePlatformProductTypeAttributeDefinitions(
  productTypeScope: string,
  query: AttributesControllerListDefinitionsQuery = {},
  options: MarketplaceQueryOptions<ListAttributeDefinitionsResponseDto> = {},
): UseQueryResult<ListAttributeDefinitionsResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.attributeDefinitions.listForScope(productTypeScope, query),
    queryFn: () =>
      marketplaceApi.platformProductTypeAttributeDefinitions.list(productTypeScope, query),
    enabled: Boolean(productTypeScope) && (options.enabled ?? true),
  });
}

/**
 * Charge une définition globale par son scope et son identifiant.
 *
 * @param productTypeScope Domaine auquel appartient la définition.
 * @param definitionId Identifiant de la définition.
 * @param options Options TanStack Query.
 * @returns La définition trouvée ou l'erreur API explicite.
 */
export function usePlatformProductTypeAttributeDefinition(
  productTypeScope: string,
  definitionId: string,
  options: MarketplaceQueryOptions<AttributeDefinitionResponse> = {},
): UseQueryResult<AttributeDefinitionResponse> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.attributeDefinitions.detail(productTypeScope, definitionId),
    queryFn: () =>
      marketplaceApi.platformProductTypeAttributeDefinitions.get(productTypeScope, definitionId),
    enabled: Boolean(productTypeScope && definitionId) && (options.enabled ?? true),
  });
}

/** Charge les associations configurées pour un type de produit. */
export function usePlatformProductTypeAttributeLinks(
  productTypeCode: string,
  options: MarketplaceQueryOptions<ListProductTypeAttributeLinksResponseDto> = {},
): UseQueryResult<ListProductTypeAttributeLinksResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.productTypeAttributeLinks.byProductType(productTypeCode),
    queryFn: () => marketplaceApi.platformProductTypeAttributeLinks.list(productTypeCode),
    enabled: Boolean(productTypeCode) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ATTRIBUTS — DÉFINITIONS (mutations)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mutation — crée une définition d'attribut.
 *
 * Invalidation — `attributeDefinitions.all()`.
 */
export function useCreateProductTypeAttributeDefinition(
  callbacks: MarketplaceMutationCallbacks<AttributeDefinitionResponse> = {},
): UseMutationResult<
  AttributeDefinitionResponse,
  Error,
  { productTypeScope: string; body: CreateAttributeDefinitionRequest }
> {
  return useMarketplaceMutation(
    ({ productTypeScope, body }) =>
      marketplaceApi.platformProductTypeAttributeDefinitions.create(productTypeScope, body),
    ({ productTypeScope }) => [
      marketplaceKeys.attributeDefinitions.all(),
      marketplaceKeys.attributeDefinitions.listForScope(productTypeScope),
    ],
    callbacks,
  );
}

/**
 * Mutation — met à jour une définition d'attribut.
 *
 * Invalidation — `attributeDefinitions.all()`.
 */
export function useUpdateProductTypeAttributeDefinition(
  callbacks: MarketplaceMutationCallbacks<AttributeDefinitionResponse> = {},
): UseMutationResult<
  AttributeDefinitionResponse,
  Error,
  { productTypeScope: string; id: string; body: UpdateAttributeDefinitionRequest }
> {
  return useMarketplaceMutation(
    ({ productTypeScope, id, body }) =>
      marketplaceApi.platformProductTypeAttributeDefinitions.update(productTypeScope, id, body),
    ({ productTypeScope }) => [
      marketplaceKeys.attributeDefinitions.all(),
      marketplaceKeys.attributeDefinitions.listForScope(productTypeScope),
    ],
    callbacks,
  );
}

/**
 * Mutation — **soft-disable** une définition (retourne la row).
 *
 * Invalidation — `attributeDefinitions.all()`.
 */
export function useDeleteProductTypeAttributeDefinition(
  callbacks: MarketplaceMutationCallbacks<AttributeDefinitionResponse> = {},
): UseMutationResult<AttributeDefinitionResponse, Error, { productTypeScope: string; id: string }> {
  return useMarketplaceMutation(
    ({ productTypeScope, id }) =>
      marketplaceApi.platformProductTypeAttributeDefinitions.delete(productTypeScope, id),
    ({ productTypeScope }) => [
      marketplaceKeys.attributeDefinitions.all(),
      marketplaceKeys.attributeDefinitions.listForScope(productTypeScope),
    ],
    callbacks,
  );
}

/** Mutation — associe ou configure une définition pour un type. */
export function useSetPlatformProductTypeAttributeLink(
  callbacks: MarketplaceMutationCallbacks<ProductTypeAttributeLinkResponse> = {},
): UseMutationResult<
  ProductTypeAttributeLinkResponse,
  Error,
  {
    productTypeCode: string;
    definitionId: string;
    body: SetProductTypeAttributeLinkRequest;
  }
> {
  return useMarketplaceMutation(
    ({ productTypeCode, definitionId, body }) =>
      marketplaceApi.platformProductTypeAttributeLinks.set(productTypeCode, definitionId, body),
    ({ productTypeCode }) => [
      marketplaceKeys.productTypeAttributeLinks.byProductType(productTypeCode),
      marketplaceKeys.attributeDefinitions.list(productTypeCode),
      marketplaceKeys.productTypes.all(),
    ],
    callbacks,
  );
}

/** Mutation — détache une définition d'un type sans supprimer les valeurs existantes. */
export function useDeletePlatformProductTypeAttributeLink(
  callbacks: MarketplaceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, { productTypeCode: string; definitionId: string }> {
  return useMarketplaceMutation(
    ({ productTypeCode, definitionId }) =>
      marketplaceApi.platformProductTypeAttributeLinks.delete(productTypeCode, definitionId),
    ({ productTypeCode }) => [
      marketplaceKeys.productTypeAttributeLinks.byProductType(productTypeCode),
      marketplaceKeys.attributeDefinitions.list(productTypeCode),
      marketplaceKeys.productTypes.all(),
    ],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ATTRIBUTS — VALEURS (queries + mutations)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge les valeurs d'attributs assignées à un article (pas de
 * pagination).
 */
export function useCatalogItemAttributeValues(
  itemId: string,
  options: MarketplaceQueryOptions<ListAttributeValuesForItemResponseDto> = {},
): UseQueryResult<ListAttributeValuesForItemResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.attributeValues.byItem(itemId),
    queryFn: () => marketplaceApi.attributeValues.listByItem(itemId),
    enabled: Boolean(itemId) && (options.enabled ?? true),
  });
}

/**
 * Mutation — **upsert** une valeur d'attribut (PUT idempotent).
 *
 * Invalidation — `attributeValues.byItem(itemId)` +
 * `catalogItems.detail(itemId)` (la fiche article inclut les
 * attributs).
 */
export function useSetAttributeValue(
  callbacks: MarketplaceMutationCallbacks<AttributeValueResponse> = {},
): UseMutationResult<
  AttributeValueResponse,
  Error,
  { itemId: string; definitionId: string; body: SetAttributeValueRequest }
> {
  return useMarketplaceMutation(
    ({ itemId, definitionId, body }) =>
      marketplaceApi.attributeValues.setValue(itemId, definitionId, body),
    (variables) => [
      marketplaceKeys.attributeValues.byItem(variables.itemId),
      marketplaceKeys.catalogItems.detail(variables.itemId),
    ],
    callbacks,
  );
}

/**
 * Mutation — **hard delete** une valeur d'attribut (204).
 *
 * Invalidation — `attributeValues.byItem(itemId)` +
 * `catalogItems.detail(itemId)`.
 */
export function useDeleteAttributeValue(
  callbacks: MarketplaceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, { itemId: string; definitionId: string }> {
  return useMarketplaceMutation(
    ({ itemId, definitionId }) => marketplaceApi.attributeValues.deleteValue(itemId, definitionId),
    (variables) => [
      marketplaceKeys.attributeValues.byItem(variables.itemId),
      marketplaceKeys.catalogItems.detail(variables.itemId),
    ],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CATALOGUE — ADMIN (queries)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page d'articles du catalogue (admin).
 */
export function useCatalogItems(
  query: CatalogItemsControllerListQuery = {},
  options: MarketplaceQueryOptions<ListCatalogItemsResponseDto> = {},
): UseQueryResult<ListCatalogItemsResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.catalogItems.list({ ...query }),
    queryFn: () => marketplaceApi.catalogItems.list(query),
  });
}

/**
 * Charge le détail admin d'un article du catalogue.
 */
export function useCatalogItem(
  id: string,
  options: MarketplaceQueryOptions<CatalogItemResponse> = {},
): UseQueryResult<CatalogItemResponse> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.catalogItems.detail(id),
    queryFn: () => marketplaceApi.catalogItems.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// CATALOGUE — ADMIN (mutations)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mutation — crée un article du catalogue.
 */
export function useCreateCatalogItem(
  callbacks: MarketplaceMutationCallbacks<CatalogItemResponse> = {},
): UseMutationResult<CatalogItemResponse, Error, CreateCatalogItemRequest> {
  return useMarketplaceMutation(
    (body) => marketplaceApi.catalogItems.create(body),
    [marketplaceKeys.catalogItems.all()],
    callbacks,
  );
}

/**
 * Mutation — met à jour un article du catalogue.
 */
export function useUpdateCatalogItem(
  callbacks: MarketplaceMutationCallbacks<CatalogItemResponse> = {},
): UseMutationResult<CatalogItemResponse, Error, { id: string; body: UpdateCatalogItemRequest }> {
  return useMarketplaceMutation(
    ({ id, body }) => marketplaceApi.catalogItems.update(id, body),
    [marketplaceKeys.catalogItems.all()],
    callbacks,
  );
}

/**
 * Mutation — **soft-disable** un article (204).
 */
export function useDeleteCatalogItem(
  callbacks: MarketplaceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useMarketplaceMutation(
    (id) => marketplaceApi.catalogItems.delete(id),
    [marketplaceKeys.catalogItems.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CATALOGUE — PUBLIC (queries)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge la liste publique des articles d'une organisation publiée
 * (par slug).
 *
 * ⚠️ **`@Public()`** — aucun cookie de session requis.
 */
export function usePublicCatalogItems(
  organizationSlug: string,
  query: CatalogItemsControllerListPublicBySlugQuery = {},
  options: MarketplaceQueryOptions<ListPublicCatalogItemsResponseDto> = {},
): UseQueryResult<ListPublicCatalogItemsResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.catalogItems.public(organizationSlug, {
      ...query,
    }),
    queryFn: () => marketplaceApi.catalogItems.listPublic(organizationSlug, query),
    enabled: Boolean(organizationSlug) && (options.enabled ?? true),
  });
}

/**
 * Charge la fiche publique détaillée d'un article (par slug).
 *
 * ⚠️ **`@Public()`** — aucun cookie de session requis.
 */
export function usePublicCatalogItem(
  organizationSlug: string,
  itemSlug: string,
  options: MarketplaceQueryOptions<PublicCatalogItemDetails> = {},
): UseQueryResult<PublicCatalogItemDetails> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.catalogItems.publicDetail(organizationSlug, itemSlug),
    queryFn: () => marketplaceApi.catalogItems.getPublicBySlug(organizationSlug, itemSlug),
    enabled: Boolean(organizationSlug) && Boolean(itemSlug) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// CATÉGORIES — ORG-SCOPED (queries)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page plate de catégories (org-scoped).
 */
export function useCategories(
  query: CategoriesControllerListQuery = {},
  options: MarketplaceQueryOptions<ListCategoriesResponseDto> = {},
): UseQueryResult<ListCategoriesResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.categories.list({ ...query }),
    queryFn: () => marketplaceApi.categories.list(query),
  });
}

/**
 * Charge l'arbre récursif des catégories (racines + descendants).
 */
export function useCategoryTree(
  query: CategoriesControllerFindTreeQuery = {},
  options: MarketplaceQueryOptions<CategoryTreeResponseDto> = {},
): UseQueryResult<CategoryTreeResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.categories.tree({ ...query }),
    queryFn: () => marketplaceApi.categories.tree(query),
  });
}

/**
 * Charge les catégories **globales** disponibles à la sélection (non
 * encore sélectionnées par l'org).
 */
export function useAvailableCategories(
  query: CategoriesControllerListAvailableQuery = {},
  options: MarketplaceQueryOptions<ListCategoriesResponseDto> = {},
): UseQueryResult<ListCategoriesResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.categories.available({ ...query }),
    queryFn: () => marketplaceApi.categories.available(query),
  });
}

/**
 * Charge le détail d'une catégorie (org-scoped).
 */
export function useCategory(
  id: string,
  options: MarketplaceQueryOptions<CategoryResponse> = {},
): UseQueryResult<CategoryResponse> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.categories.detail(id),
    queryFn: () => marketplaceApi.categories.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// CATÉGORIES — ORGANISATION (mutations)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mutation — sélectionne une catégorie **globale** pour l'organisation.
 *
 * Invalidation — `categories.all()` + `categories.tree()` +
 * `categories.available()`.
 */
export function useSelectGlobalCategory(
  callbacks: MarketplaceMutationCallbacks<CategoriesControllerSelectResponse> = {},
): UseMutationResult<CategoriesControllerSelectResponse, Error, string> {
  return useMarketplaceMutation(
    (id) => marketplaceApi.categories.selectGlobal(id),
    [
      marketplaceKeys.categories.all(),
      marketplaceKeys.categories.tree(),
      marketplaceKeys.categories.available(),
    ],
    callbacks,
  );
}

/**
 * Mutation — retire une catégorie globale de la sélection de l'org.
 * Renvoie `204` sans corps uniquement si une sélection a été supprimée;
 * une sélection absente renvoie `404`.
 *
 * Invalidation — `categories.all()` + `categories.tree()` +
 * `categories.available()`.
 */
export function useUnselectGlobalCategory(
  callbacks: MarketplaceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useMarketplaceMutation(
    (id) => marketplaceApi.categories.unselectGlobal(id),
    [
      marketplaceKeys.categories.all(),
      marketplaceKeys.categories.tree(),
      marketplaceKeys.categories.available(),
    ],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CATÉGORIES — RÉFÉRENTIEL GLOBAL (queries)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page plate des catégories globales (admin plateforme).
 */
export function useGlobalCategories(
  query: CategoriesControllerListGlobalQuery = {},
  options: MarketplaceQueryOptions<ListCategoriesResponseDto> = {},
): UseQueryResult<ListCategoriesResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.globalCategories.list({ ...query }),
    queryFn: () => marketplaceApi.globalCategories.list(query),
  });
}

/**
 * Charge l'arbre récursif du catalogue global (admin plateforme).
 */
export function useGlobalCategoryTree(
  query: CategoriesControllerFindGlobalTreeQuery = {},
  options: MarketplaceQueryOptions<CategoryTreeResponseDto> = {},
): UseQueryResult<CategoryTreeResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.globalCategories.tree({ ...query }),
    queryFn: () => marketplaceApi.globalCategories.tree(query),
  });
}

/**
 * Charge le détail d'une catégorie globale.
 */
export function useGlobalCategory(
  id: string,
  options: MarketplaceQueryOptions<CategoryResponse> = {},
): UseQueryResult<CategoryResponse> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.globalCategories.detail(id),
    queryFn: () => marketplaceApi.globalCategories.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// CATÉGORIES — RÉFÉRENTIEL GLOBAL (mutations)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mutation — crée une catégorie du référentiel global.
 *
 * Invalidation — `globalCategories.all()` +
 * `globalCategories.tree()` + `categories.available()` (les
 * nouvelles catégories globales deviennent sélectionnables côté org).
 */
export function useCreateGlobalCategory(
  callbacks: MarketplaceMutationCallbacks<CategoryResponse> = {},
): UseMutationResult<CategoryResponse, Error, CreateCategoryRequest> {
  return useMarketplaceMutation(
    (body) => marketplaceApi.globalCategories.create(body),
    [
      marketplaceKeys.globalCategories.all(),
      marketplaceKeys.globalCategories.tree(),
      marketplaceKeys.categories.available(),
    ],
    callbacks,
  );
}

/**
 * Mutation — met à jour une catégorie du référentiel global.
 *
 * Invalidation — `globalCategories.all()` +
 * `globalCategories.tree()` + `categories.all()` +
 * `categories.available()` (les catégories sélectionnées/disponibles par les
 * orgs reflètent les changements).
 */
export function useUpdateGlobalCategory(
  callbacks: MarketplaceMutationCallbacks<CategoryResponse> = {},
): UseMutationResult<CategoryResponse, Error, { id: string; body: UpdateCategoryRequest }> {
  return useMarketplaceMutation(
    ({ id, body }) => marketplaceApi.globalCategories.update(id, body),
    [
      marketplaceKeys.globalCategories.all(),
      marketplaceKeys.globalCategories.tree(),
      marketplaceKeys.categories.all(),
      marketplaceKeys.categories.available(),
    ],
    callbacks,
  );
}

/**
 * Mutation — **soft-disable** une catégorie du référentiel global (retourne la row).
 *
 * Invalidation — `globalCategories.all()` +
 * `globalCategories.tree()` + `categories.all()` +
 * `categories.available()`.
 */
export function useDeleteGlobalCategory(
  callbacks: MarketplaceMutationCallbacks<CategoryResponse> = {},
): UseMutationResult<CategoryResponse, Error, string> {
  return useMarketplaceMutation(
    (id) => marketplaceApi.globalCategories.delete(id),
    [
      marketplaceKeys.globalCategories.all(),
      marketplaceKeys.globalCategories.tree(),
      marketplaceKeys.categories.all(),
      marketplaceKeys.categories.available(),
    ],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// IMAGES (queries)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge la galerie complète d'un article (triée par `position`).
 */
export function useCatalogItemImages(
  itemId: string,
  options: MarketplaceQueryOptions<ListImagesResponseDto> = {},
): UseQueryResult<ListImagesResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.images.byItem(itemId),
    queryFn: () => marketplaceApi.images.listByItem(itemId),
    enabled: Boolean(itemId) && (options.enabled ?? true),
  });
}

/**
 * Charge le détail d'une image.
 */
export function useCatalogItemImage(
  itemId: string,
  imageId: string,
  options: MarketplaceQueryOptions<ImageResponse> = {},
): UseQueryResult<ImageResponse> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.images.detail(itemId, imageId),
    queryFn: () => marketplaceApi.images.getById(itemId, imageId),
    enabled: Boolean(itemId) && Boolean(imageId) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// IMAGES (mutations)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mutation — ajoute une image.
 *
 * Invalidation — `images.byItem(itemId)` +
 * `catalogItems.detail(itemId)` (trigger DB sync image_url si
 * `isPrimary`).
 */
export function useCreateCatalogItemImage(
  callbacks: MarketplaceMutationCallbacks<ImageResponse> = {},
): UseMutationResult<ImageResponse, Error, { itemId: string; body: CreateImageRequest }> {
  return useMarketplaceMutation(
    ({ itemId, body }) => marketplaceApi.images.create(itemId, body),
    (variables) => [
      marketplaceKeys.images.byItem(variables.itemId),
      marketplaceKeys.catalogItems.detail(variables.itemId),
    ],
    callbacks,
  );
}

/**
 * Mutation — met à jour une image.
 *
 * Invalidation — `images.byItem(itemId)` +
 * `catalogItems.detail(itemId)`.
 */
export function useUpdateCatalogItemImage(
  callbacks: MarketplaceMutationCallbacks<ImageResponse> = {},
): UseMutationResult<
  ImageResponse,
  Error,
  { itemId: string; imageId: string; body: UpdateImageRequest }
> {
  return useMarketplaceMutation(
    ({ itemId, imageId, body }) => marketplaceApi.images.update(itemId, imageId, body),
    (variables) => [
      marketplaceKeys.images.byItem(variables.itemId),
      marketplaceKeys.catalogItems.detail(variables.itemId),
    ],
    callbacks,
  );
}

/**
 * Mutation — **hard delete** une image (204).
 *
 * Invalidation — `images.byItem(itemId)` +
 * `catalogItems.detail(itemId)` (image_url sync si supprimée était
 * primaire).
 */
export function useDeleteCatalogItemImage(
  callbacks: MarketplaceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, { itemId: string; imageId: string }> {
  return useMarketplaceMutation(
    ({ itemId, imageId }) => marketplaceApi.images.delete(itemId, imageId),
    (variables) => [
      marketplaceKeys.images.byItem(variables.itemId),
      marketplaceKeys.catalogItems.detail(variables.itemId),
    ],
    callbacks,
  );
}

/**
 * Mutation — réordonne les images (atomique).
 *
 * Invalidation — `images.byItem(itemId)`.
 */
export function useReorderCatalogItemImages(
  callbacks: MarketplaceMutationCallbacks<ListImagesResponseDto> = {},
): UseMutationResult<ListImagesResponseDto, Error, { itemId: string; body: ReorderImagesRequest }> {
  return useMarketplaceMutation(
    ({ itemId, body }) => marketplaceApi.images.reorder(itemId, body),
    (variables) => [marketplaceKeys.images.byItem(variables.itemId)],
    callbacks,
  );
}

/**
 * Mutation — bascule l'image primaire (idempotent).
 *
 * Invalidation — `images.byItem(itemId)` +
 * `catalogItems.detail(itemId)` (trigger DB sync image_url).
 */
export function useSetPrimaryCatalogItemImage(
  callbacks: MarketplaceMutationCallbacks<ListImagesResponseDto> = {},
): UseMutationResult<ListImagesResponseDto, Error, { itemId: string; imageId: string }> {
  return useMarketplaceMutation(
    ({ itemId, imageId }) => marketplaceApi.images.setPrimary(itemId, imageId),
    (variables) => [
      marketplaceKeys.images.byItem(variables.itemId),
      marketplaceKeys.catalogItems.detail(variables.itemId),
    ],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES DE PRODUIT (référentiel global)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de types de produit (**offset-based**).
 */
export function useProductTypes(
  query: ProductTypesControllerListQuery = {},
  options: MarketplaceQueryOptions<ListProductTypesResponseDto> = {},
): UseQueryResult<ListProductTypesResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.productTypes.list({ ...query }),
    queryFn: () => marketplaceApi.productTypes.list(query),
  });
}

/**
 * Charge un type de produit par code technique.
 */
export function useProductType(
  code: string,
  options: MarketplaceQueryOptions<ProductTypeResponse> = {},
): UseQueryResult<ProductTypeResponse> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.productTypes.detail(code),
    queryFn: () => marketplaceApi.productTypes.getByCode(code),
    enabled: Boolean(code) && (options.enabled ?? true),
  });
}

/**
 * Mutation — crée un type dans le référentiel global.
 *
 * Invalidation — toutes les listes de types produit.
 */
export function useCreateProductType(
  callbacks: MarketplaceMutationCallbacks<ProductTypeResponse> = {},
): UseMutationResult<ProductTypeResponse, Error, ProductTypesControllerCreateBody> {
  return useMarketplaceMutation(
    (body) => marketplaceApi.productTypes.create(body),
    [marketplaceKeys.productTypes.all()],
    callbacks,
  );
}

/**
 * Mutation — modifie les champs d'un type sans modifier son code.
 *
 * Invalidation — listes du référentiel et détail du type concerné.
 */
export function useUpdateProductType(
  callbacks: MarketplaceMutationCallbacks<ProductTypeResponse> = {},
): UseMutationResult<
  ProductTypeResponse,
  Error,
  { code: string; body: ProductTypesControllerUpdateBody }
> {
  return useMarketplaceMutation(
    ({ code, body }) => marketplaceApi.productTypes.update(code, body),
    ({ code }) => [marketplaceKeys.productTypes.all(), marketplaceKeys.productTypes.detail(code)],
    callbacks,
  );
}

/**
 * Mutation — désactive un type sans supprimer les articles associés.
 *
 * Invalidation — listes du référentiel et détail du type concerné.
 */
export function useDeleteProductType(
  callbacks: MarketplaceMutationCallbacks<ProductTypeResponse> = {},
): UseMutationResult<ProductTypeResponse, Error, string> {
  return useMarketplaceMutation(
    (code) => marketplaceApi.productTypes.delete(code),
    (code) => [marketplaceKeys.productTypes.all(), marketplaceKeys.productTypes.detail(code)],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// SUGGESTIONS IA
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de suggestions IA.
 */
export function useSuggestions(
  query: SuggestionsControllerListQuery = {},
  options: MarketplaceQueryOptions<ListSuggestionsResponseDto> = {},
): UseQueryResult<ListSuggestionsResponseDto> {
  return useQuery({
    ...options,
    queryKey: marketplaceKeys.suggestions.list({ ...query }),
    queryFn: () => marketplaceApi.suggestions.list(query),
  });
}

/**
 * Mutation — lance une suggestion IA (création 201).
 *
 * Invalidation — `suggestions.all()`.
 */
export function useSuggestProductType(
  callbacks: MarketplaceMutationCallbacks<SuggestionResponse> = {},
): UseMutationResult<SuggestionResponse, Error, SuggestProductTypeRequest> {
  return useMarketplaceMutation(
    (body) => marketplaceApi.suggestions.suggest(body),
    [marketplaceKeys.suggestions.all()],
    callbacks,
  );
}

/**
 * Mutation — accepte une suggestion (décision terminale).
 *
 * Invalidation — `suggestions.all()`.
 */
export function useAcceptSuggestion(
  callbacks: MarketplaceMutationCallbacks<SuggestionResponse> = {},
): UseMutationResult<SuggestionResponse, Error, { id: string; body?: AcceptSuggestionRequest }> {
  return useMarketplaceMutation(
    ({ id, body }) =>
      marketplaceApi.suggestions.accept(id, body ?? ({} as AcceptSuggestionRequest)),
    [marketplaceKeys.suggestions.all()],
    callbacks,
  );
}

/**
 * Mutation — refuse une suggestion (décision terminale).
 *
 * Invalidation — `suggestions.all()`.
 */
export function useRejectSuggestion(
  callbacks: MarketplaceMutationCallbacks<SuggestionResponse> = {},
): UseMutationResult<SuggestionResponse, Error, { id: string; body?: RejectSuggestionRequest }> {
  return useMarketplaceMutation(
    ({ id, body }) =>
      marketplaceApi.suggestions.reject(id, body ?? ({} as RejectSuggestionRequest)),
    [marketplaceKeys.suggestions.all()],
    callbacks,
  );
}
