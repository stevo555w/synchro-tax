/**
 * Rôle : **Hooks TanStack Query de la feature accounting** — wrappers
 * typés autour de `accountingApi` (`/v1/accounting/*`,
 * `/v1/platform/accounting/*` et les routes de plans comptables versionnés).
 *
 * **Couverture par ressource** :
 *
 *   **Org-scoped** (context posé par `OrganizationGuard`) :
 *     - **Plans comptables** : `useAvailableAccountPlans`,
 *       `useOrganizationAccountPlan`, `useOrganizationAccountPlanById`,
 *       `useSelectableAccountPlans`, `useSelectOrganizationAccountPlan`.
 *     - **Business parties** (5 hooks) : `useBusinessParties`,
 *       `useBusinessParty`, `useCreateBusinessParty`,
 *       `useUpdateBusinessParty`, `useDeleteBusinessParty`.
 *     - **Categories** (5) : `useAccountingCategories`,
 *       `useAccountingCategory`, `useCreateAccountingCategory`,
 *       `useUpdateAccountingCategory`, `useDeleteAccountingCategory`.
 *     - **Document sequences** (1) : `useDocumentSequencePeek`.
 *     - **Entries** (8) : `useAccountingEntries`, `useAccountingEntry`,
 *       `useAccountingEntriesDashboard`, `useAccountingEntryDuplicates`,
 *       `useCreateAccountingEntry`, `useValidateAccountingEntry`,
 *       `useCorrectAccountingEntry`, `useCancelAccountingEntry`.
 *     - **Periods** (4) : `useAccountingPeriods`, `useAccountingPeriod`,
 *       `useCreateAccountingPeriod`, `useCloseAccountingPeriod`.
 *
 *   **Plateforme** (permission `platform.manage_references`) :
 *     - **Plans comptables** : `useAccountPlans`, `useAccountPlan`,
 *       `useCreateAccountPlan`, `useUpdateAccountPlan`,
 *       `useValidateAccountPlan`, `useDeleteAccountPlan`.
 *     - **Platform categories** (5) : `usePlatformAccountingCategories`,
 *       `usePlatformAccountingCategory`,
 *       `useCreatePlatformAccountingCategory`,
 *       `useUpdatePlatformAccountingCategory`,
 *       `useDeletePlatformAccountingCategory`.
 *
 * ⚠️ **Cache par filtre + curseur** — Chaque hook passe `{ ...query }`
 *    au `queryKey`, garantissant que des pages / filtres / curseurs
 *    différents ne partagent JAMAIS le même cache.
 *
 * ⚠️ **Invalidation ciblée** — chaque mutation invalide `all()` de
 *    sa ressource :
 *      - `create` / `update` / `delete` (tiers, catégories org,
 *        périodes) → `resource.all()` ;
 *      - `validate` / `correct` / `cancel` (entries) → `entries.all()`
 *        (liste + détail + dashboard + duplicates) ;
 *      - `close` (période) → `periods.all()` ET `entries.all()`
 *        (les écritures sont impactées par la clôture).
 *      - mutations de plans → caches catalogue et plans disponibles;
 *        l'affectation invalide aussi les journaux, comptes et correspondances
 *        initialisés atomiquement par l'API.
 *
 * ⚠️ **`peek` — query, PAS mutation** — `useDocumentSequencePeek`
 *    est un `useQuery`, pas un `useMutation`. Il ne modifie rien
 *    côté serveur (lecture pure). Le caller contrôle quand il
 *    refetch (`enabled`, `refetchOnWindowFocus: false`, etc.).
 *
 * ⚠️ **Entries mutations — pas d'`Idempotency-Key` automatique** —
 *    si un retry manuel est nécessaire, le composant appelant DOIT
 *    fournir son propre header. Les mutations wrappent `mutationFn`
 *    sans injecter de header par défaut (simplicité).
 *
 * ⚠️ **Erreurs** — Aucune interception. Les `ApiError` remontent
 *    directement à TanStack Query. Utiliser `onError` ou `result.error`.
 *
 * ⚠️ **Contrats `@workspace/contracts`** — les noms de types
 *    (`BusinessPartiesController*`, `AccountingEntriesController*`,
 *    etc.) suivent le pattern OpenAPI supposé. Ajuster les imports
 *    si le backend expose des préfixes différents — aucun impact
 *    sur la logique des hooks.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useQuery`, `useMutation`,
 *     `useQueryClient`, `UseQueryResult`, `UseMutationResult`,
 *     `UseQueryOptions`)
 *   - `@workspace/contracts` (types OpenAPI)
 *   - `@/features/accounting/api` (`accountingApi`)
 *   - `@/lib/state/query-keys` (`accountingKeys`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/o/[organizationId]/accounting/...`
 *   - `app/[locale]/(app)/admin/reference/accounting-categories/...`
 *   - Composants de formulaire (création écriture, correction, etc.)
 *
 * Migrations d'origine :
 *   - `0005_accounting`
 *   - `0005_ledger` (plans comptables versionnés)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 *   - `0035_platform_accounting_categories`
 */

'use client';

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';

import type {
  // ─── Business parties ─────────────────────────────────────────────
  BusinessPartiesControllerListQuery,
  BusinessPartiesControllerListResponse,
  BusinessPartyResponse,
  CreateBusinessPartyRequest,
  UpdateBusinessPartyRequest,

  // ─── Categories (org-scoped) ─────────────────────────────────────
  AccountingCategoriesControllerListQuery,
  AccountingCategoriesControllerListResponse,
  AccountingCategoryResponse,
  CreateAccountingCategoryRequest,
  UpdateAccountingCategoryRequest,

  // ─── Document sequences ──────────────────────────────────────────
  DocumentSequencesControllerPeekQuery,
  DocumentSequencesControllerPeekResponse,

  // ─── Entries ─────────────────────────────────────────────────────
  AccountingEntriesControllerListQuery,
  AccountingEntriesControllerListResponse,
  AccountingEntriesControllerDashboardQuery,
  AccountingEntriesControllerDashboardResponse,
  AccountingEntriesControllerDuplicatesQuery,
  AccountingEntriesControllerDuplicatesResponse,
  AccountingEntryResponse,
  CreateAccountingEntryRequest,
  CorrectAccountingEntryRequest,
  CancelAccountingEntryRequest,

  // ─── Periods ─────────────────────────────────────────────────────
  AccountingPeriodsControllerListQuery,
  AccountingPeriodsControllerListResponse,
  AccountingPeriodResponse,
  CreateAccountingPeriodRequest,

  // ─── Platform categories ─────────────────────────────────────────
  PlatformAccountingCategoriesControllerListQuery,
  PlatformAccountingCategoriesControllerListResponse,
  CreatePlatformAccountingCategoryRequest,
  AccountPlanResponse,
  AccountPlansControllerListQuery,
  CreateAccountPlanRequest,
  ListAccountPlansResponseDto,
  PlatformAccountPlansControllerListQuery,
  UpdateAccountPlanRequest,
} from '@workspace/contracts';

import { accountingApi } from '@/features/accounting/api';
import { accountingKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES COMMUNS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options standards d'une query comptable.
 *
 * `queryKey` et `queryFn` ne sont pas surchargeables — la clé reste
 * centralisée (`accountingKeys`) et la requête reste liée à la
 * méthode API correspondante.
 */
export type AccountingQueryOptions<TData> = Omit<
  UseQueryOptions<TData, Error, TData>,
  'queryKey' | 'queryFn'
>;

/** Callbacks optionnels des mutations comptables. */
export interface AccountingMutationCallbacks<TData> {
  /** Appelé APRÈS la réussite HTTP + l'invalidation des caches. */
  onSuccess?: (data: TData) => void;
  /** Appelé en cas d'échec ; l'erreur n'est PAS masquée. */
  onError?: (error: Error) => void;
}

/**
 * Helper interne — construit une mutation avec invalidation par préfixe.
 *
 * ⚠️ **`invalidationKeys` statique** (pas de fonction variables→keys
 *    comme dans `use-platform.ts`) — les clés comptables sont toujours
 *    des sous-arbres fixes (`businessParties.all()`, `entries.all()`,
 *    …), pas des feuilles dépendantes des variables. Le helper est
 *    donc plus simple.
 */
function useAccountingMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidationKeys: readonly (readonly unknown[])[],
  callbacks: AccountingMutationCallbacks<TData> = {},
): UseMutationResult<TData, Error, TVariables> {
  const queryClient = useQueryClient();

  return useMutation<TData, Error, TVariables>({
    mutationFn,
    onSuccess: (data) => {
      for (const queryKey of invalidationKeys) {
        void queryClient.invalidateQueries({ queryKey });
      }
      callbacks.onSuccess?.(data);
    },
    onError: (error) => callbacks.onError?.(error),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// Plans comptables
// ════════════════════════════════════════════════════════════════════════════

type AccountPlanListOptions = AccountingQueryOptions<ListAccountPlansResponseDto>;
type AccountPlanDetailOptions = AccountingQueryOptions<AccountPlanResponse>;

/**
 * Liste les plans système gérés par l'administration plateforme.
 *
 * @param query Filtres et pagination OpenAPI.
 * @param options Options TanStack Query hors clé et fonction de lecture.
 * @returns Résultat de query et page de plans plateforme.
 */
export function useAccountPlans(
  query: PlatformAccountPlansControllerListQuery = {},
  options: AccountPlanListOptions = {},
): UseQueryResult<ListAccountPlansResponseDto, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.accountPlans.list({ ...query }),
    queryFn: () => accountingApi.accountPlans.platform.list(query),
  });
}

/**
 * Charge par pages le catalogue validé utilisable avant la création d'une
 * organisation. Le pays est intégré à la clé de cache afin d'isoler les
 * résultats de plusieurs parcours d'onboarding.
 *
 * @param countryCode Code pays ISO-3166 alpha-2 de la future organisation.
 * @param enabled Permet de suspendre la query avant l'ouverture de l'étape.
 * @returns Pages déjà chargées, curseur et fonctions de pagination.
 */
export function useSelectableAccountPlans(
  countryCode: string,
  enabled = true,
): UseInfiniteQueryResult<InfiniteData<ListAccountPlansResponseDto>, Error> {
  return useInfiniteQuery({
    queryKey: accountingKeys.selectableAccountPlans.country(countryCode),
    queryFn: ({ pageParam }) =>
      accountingApi.accountPlans.organization.listSelectable({
        countryCode,
        limit: 50,
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: Boolean(countryCode) && enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Liste les plans validés accessibles à l'organisation déjà active.
 *
 * À distinguer de `useSelectableAccountPlans`, utilisé avant la création du
 * tenant et filtré par le pays choisi dans l'onboarding.
 *
 * @param query Filtres et pagination organisationnels.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Page des plans disponibles au tenant courant.
 */
export function useAvailableAccountPlans(
  query: AccountPlansControllerListQuery = {},
  options: AccountPlanListOptions = {},
): UseQueryResult<ListAccountPlansResponseDto, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.organizationAccountPlans.list({ ...query }),
    queryFn: () => accountingApi.accountPlans.organization.list(query),
  });
}

/**
 * Résout un plan accessible par UUID dans le contexte de l'organisation.
 *
 * L'API organisationnelle expose une liste paginée, pas de route de détail.
 * La query réutilise donc d'abord les lignes déjà chargées par la liste,
 * puis parcourt le catalogue pour les ouvertures directes d'URL.
 *
 * @param id UUID du plan.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Le plan accessible, `null` s'il n'est pas dans le catalogue,
 *   ou l'état d'erreur de la lecture réseau.
 */
export function useOrganizationAccountPlanById(
  id: string,
  options: AccountingQueryOptions<AccountPlanResponse | null> = {},
): UseQueryResult<AccountPlanResponse | null, Error> {
  const queryClient = useQueryClient();

  return useQuery({
    ...options,
    enabled: Boolean(id) && options.enabled !== false,
    queryKey: accountingKeys.organizationAccountPlans.detail(id),
    queryFn: async () => {
      const cachedPlan = queryClient
        .getQueriesData<ListAccountPlansResponseDto>({
          queryKey: accountingKeys.organizationAccountPlans.list(),
        })
        .flatMap(([, page]) => page?.items ?? [])
        .find((plan) => plan.id === id);

      if (cachedPlan) return cachedPlan;

      let cursor: string | undefined;
      do {
        const page = await accountingApi.accountPlans.organization.list({
          limit: 200,
          cursor,
        });
        const plan = page.items.find((item) => item.id === id);
        if (plan) return plan;
        cursor = page.nextCursor ?? undefined;
      } while (cursor);

      return null;
    },
  });
}

/**
 * Lit le plan actuellement affecté à l'organisation active.
 *
 * Une réponse sans plan est un état valide du parcours; l'API encode cet état
 * dans son DTO plutôt que de retourner une erreur 404.
 *
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Plan courant ou état non sélectionné selon le contrat API.
 */
export function useOrganizationAccountPlan(
  options: AccountingQueryOptions<
    Awaited<ReturnType<typeof accountingApi.accountPlans.organization.current>>
  > = {},
): UseQueryResult<
  Awaited<ReturnType<typeof accountingApi.accountPlans.organization.current>>,
  Error
> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.organizationAccountPlan.current(),
    queryFn: () => accountingApi.accountPlans.organization.current(),
  });
}

/**
 * Lit un plan système par UUID.
 *
 * @param id UUID du plan.
 * @param options Options TanStack Query; `enabled: false` peut différer le fetch.
 * @returns Détail du plan ou état de chargement/erreur.
 */
export function useAccountPlan(
  id: string,
  options: AccountPlanDetailOptions = {},
): UseQueryResult<AccountPlanResponse, Error> {
  return useQuery({
    ...options,
    enabled: Boolean(id) && options.enabled !== false,
    queryKey: accountingKeys.accountPlans.detail(id),
    queryFn: () => accountingApi.accountPlans.platform.getById(id),
  });
}

/**
 * Crée un plan comptable système en brouillon.
 *
 * @returns Mutation recevant le DTO de création; invalide les listes de plans.
 */
export function useCreateAccountPlan(): UseMutationResult<
  AccountPlanResponse,
  Error,
  CreateAccountPlanRequest
> {
  return useAccountingMutation(
    (body) => accountingApi.accountPlans.platform.create(body),
    [accountingKeys.accountPlans.all()],
  );
}

/**
 * Met à jour les métadonnées d'un plan comptable système.
 *
 * @returns Mutation recevant l'UUID du plan et le DTO partiel.
 */
export function useUpdateAccountPlan(): UseMutationResult<
  AccountPlanResponse,
  Error,
  { id: string; body: UpdateAccountPlanRequest }
> {
  return useAccountingMutation(
    ({ id, body }) => accountingApi.accountPlans.platform.update(id, body),
    [accountingKeys.accountPlans.all()],
  );
}

/**
 * Valide et publie un plan système préparé.
 *
 * La publication peut faire apparaître ce plan dans le catalogue pré-création
 * et dans les listes d'organisations éligibles.
 *
 * @returns Mutation recevant l'UUID du plan à valider.
 */
export function useValidateAccountPlan(): UseMutationResult<AccountPlanResponse, Error, string> {
  return useAccountingMutation(
    (planId) => accountingApi.accountPlans.platform.validate(planId),
    [
      accountingKeys.accountPlans.all(),
      accountingKeys.selectableAccountPlans.all(),
      accountingKeys.organizationAccountPlans.all(),
    ],
  );
}

/**
 * Supprime un plan encore à l'état brouillon.
 *
 * @returns Mutation recevant l'UUID du plan à supprimer.
 */
export function useDeleteAccountPlan(): UseMutationResult<void, Error, string> {
  return useAccountingMutation(
    (planId) => accountingApi.accountPlans.platform.deleteDraft(planId),
    [accountingKeys.accountPlans.all()],
  );
}

/**
 * Affecte un plan à l'organisation courante après sa création.
 *
 * Le serveur réalise en une transaction l'affectation, la création des
 * journaux standards et les correspondances recommandées. Après succès, les
 * caches de chacune de ces ressources sont invalidés; aucune initialisation
 * miroir n'est exécutée dans le client.
 *
 * @returns Mutation recevant l'UUID du plan et une clé d'idempotence stable.
 */
export function useSelectOrganizationAccountPlan(): UseMutationResult<
  Awaited<ReturnType<typeof accountingApi.accountPlans.organization.select>>,
  Error,
  { planId: string; idempotencyKey: string }
> {
  return useAccountingMutation(
    ({ planId, idempotencyKey }) =>
      accountingApi.accountPlans.organization.select(planId, idempotencyKey),
    [
      accountingKeys.organizationAccountPlans.all(),
      accountingKeys.organizationAccountPlan.all(),
      accountingKeys.ledgerAccounts.all(),
      accountingKeys.journals.all(),
      accountingKeys.categoryAccounts.all(),
    ],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// BUSINESS PARTIES — TIERS (org-scoped)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de tiers (clients / fournisseurs).
 *
 * Filtres supportés : `q`, `isCustomer`, `isSupplier`, `isActive`,
 * `cursor`, `limit`.
 *
 * @param query   Filtres + pagination (défaut `{}`).
 * @param options Options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` (via `result.error`) — 400 ; 401 ; 403.
 *
 * @example
 *   ```tsx
 *   const { data, isPending } = useBusinessParties({
 *     q: search,
 *     isCustomer: true,
 *     limit: 50,
 *   });
 *   ```
 */
export function useBusinessParties(
  query: BusinessPartiesControllerListQuery = {},
  options: AccountingQueryOptions<BusinessPartiesControllerListResponse> = {},
): UseQueryResult<BusinessPartiesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.businessParties.list({ ...query }),
    queryFn: () => accountingApi.businessParties.list(query),
  });
}

/**
 * Charge le détail d'un tiers.
 *
 * ⚠️ **`enabled` conditionnel** — pas de fetch si `id` est vide.
 *
 * @param id      UUID du tiers.
 * @param options Options TanStack.
 * @returns `UseQueryResult<BusinessPartyResponse>`.
 * @throws `ApiError` — 401 ; 403 ; 404.
 */
export function useBusinessParty(
  id: string,
  options: AccountingQueryOptions<BusinessPartyResponse> = {},
): UseQueryResult<BusinessPartyResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.businessParties.detail(id),
    queryFn: () => accountingApi.businessParties.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Mutation — crée un tiers (client / fournisseur).
 *
 * ⚠️ **Au moins un flag requis** — `isCustomer` OU `isSupplier` doit
 *    être `true` (CHECK DB `business_parties_has_role`).
 *
 * **Invalidation** — `accountingKeys.businessParties.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `CreateBusinessPartyRequest`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 409 (identifiant dupliqué).
 */
export function useCreateBusinessParty(
  callbacks: AccountingMutationCallbacks<BusinessPartyResponse> = {},
): UseMutationResult<BusinessPartyResponse, Error, CreateBusinessPartyRequest> {
  return useAccountingMutation(
    (body) => accountingApi.businessParties.create(body),
    [accountingKeys.businessParties.all()],
    callbacks,
  );
}

/**
 * Mutation — met à jour partiellement un tiers.
 *
 * **Invalidation** — `accountingKeys.businessParties.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `{ id, body }`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
 */
export function useUpdateBusinessParty(
  callbacks: AccountingMutationCallbacks<BusinessPartyResponse> = {},
): UseMutationResult<
  BusinessPartyResponse,
  Error,
  { id: string; body: UpdateBusinessPartyRequest }
> {
  return useAccountingMutation(
    ({ id, body }) => accountingApi.businessParties.update(id, body),
    [accountingKeys.businessParties.all()],
    callbacks,
  );
}

/**
 * Mutation — **soft-disable** un tiers (`is_active = false`).
 *
 * ⚠️ **NON-idempotent** — 404 si déjà supprimé.
 *
 * ⚠️ **Pas de suppression physique** — les factures référençantes
 *    restent lisibles.
 *
 * **Invalidation** — `accountingKeys.businessParties.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant l'UUID du tiers.
 * @throws `ApiError` — 401 ; 403 ; 404.
 */
export function useDeleteBusinessParty(
  callbacks: AccountingMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useAccountingMutation(
    (id) => accountingApi.businessParties.delete(id),
    [accountingKeys.businessParties.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CATEGORIES (org-scoped)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de catégories comptables (système + propres à l'org).
 *
 * @param query   Filtres + pagination (`q`, `kind`, `isActive`,
 *                `includeSystem`, `cursor`, `limit`).
 * @param options Options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` — 400 ; 401 ; 403.
 */
export function useAccountingCategories(
  query: AccountingCategoriesControllerListQuery = {},
  options: AccountingQueryOptions<AccountingCategoriesControllerListResponse> = {},
): UseQueryResult<AccountingCategoriesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.categories.list({ ...query }),
    queryFn: () => accountingApi.categories.list(query),
  });
}

/**
 * Charge le détail d'une catégorie comptable.
 *
 * @param id      UUID de la catégorie.
 * @param options Options TanStack.
 * @returns `UseQueryResult<AccountingCategoryResponse>`.
 * @throws `ApiError` — 401 ; 403 ; 404.
 */
export function useAccountingCategory(
  id: string,
  options: AccountingQueryOptions<AccountingCategoryResponse> = {},
): UseQueryResult<AccountingCategoryResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.categories.detail(id),
    queryFn: () => accountingApi.categories.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Mutation — crée une catégorie **propre à l'organisation**.
 *
 * ⚠️ **`kind` et `code` immuables** après création.
 *
 * ⚠️ Pour créer une catégorie **système**, utiliser
 *    `useCreatePlatformAccountingCategory` (permission
 *    `platform.manage_references`).
 *
 * **Invalidation** — `accountingKeys.categories.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `CreateAccountingCategoryRequest`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 409.
 */
export function useCreateAccountingCategory(
  callbacks: AccountingMutationCallbacks<AccountingCategoryResponse> = {},
): UseMutationResult<AccountingCategoryResponse, Error, CreateAccountingCategoryRequest> {
  return useAccountingMutation(
    (body) => accountingApi.categories.create(body),
    [accountingKeys.categories.all()],
    callbacks,
  );
}

/**
 * Mutation — met à jour partiellement une catégorie (`label`, `isActive`).
 *
 * **Invalidation** — `accountingKeys.categories.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `{ id, body }`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
 */
export function useUpdateAccountingCategory(
  callbacks: AccountingMutationCallbacks<AccountingCategoryResponse> = {},
): UseMutationResult<
  AccountingCategoryResponse,
  Error,
  { id: string; body: UpdateAccountingCategoryRequest }
> {
  return useAccountingMutation(
    ({ id, body }) => accountingApi.categories.update(id, body),
    [accountingKeys.categories.all()],
    callbacks,
  );
}

/**
 * Mutation — hard delete d'une catégorie **org-scoped**.
 *
 * ⚠️ **Refusé** si la catégorie est système ou référencée (409).
 *    Préférer `update({ isActive: false })` pour un soft-disable.
 *
 * **Invalidation** — `accountingKeys.categories.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant l'UUID de la catégorie.
 * @throws `ApiError` — 401 ; 403 ; 404 ; 409.
 */
export function useDeleteAccountingCategory(
  callbacks: AccountingMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useAccountingMutation(
    (id) => accountingApi.categories.delete(id),
    [accountingKeys.categories.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// DOCUMENT SEQUENCES — QUERY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge l'**aperçu** du prochain numéro d'une séquence documentaire.
 *
 * ⚠️ **Query, PAS mutation** — lecture pure, aucun effet serveur.
 *
 * ⚠️ **`enabled` conditionnel** — pas de fetch si `key` est vide.
 *
 * ⚠️ **`staleTime` recommandé** — le numéro change peu fréquemment ;
 *    surcharger `staleTime` via `options.staleTime` (défaut global du
 *    `QueryProvider` : 30s) si le composant n'a pas besoin de
 *    preview temps réel.
 *
 * @param query   `{ key: string; year?: number }` — `key` requis.
 * @param options Options TanStack.
 * @returns `UseQueryResult<DocumentSequencesControllerPeekResponse>`.
 * @throws `ApiError` — 400 ; 401 ; 403.
 *
 * @example
 *   ```tsx
 *   const { data: peek } = useDocumentSequencePeek(
 *     { key: 'FA', year: 2026 },
 *     { staleTime: 60_000 },
 *   );
 *   // peek?.nextValue === 'FA-2026-0042'
 *   ```
 */
export function useDocumentSequencePeek(
  query: DocumentSequencesControllerPeekQuery,
  options: AccountingQueryOptions<DocumentSequencesControllerPeekResponse> = {},
): UseQueryResult<DocumentSequencesControllerPeekResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.documentSequences.peek({ ...query }),
    queryFn: () => accountingApi.documentSequences.peek(query),
    enabled: Boolean(query?.key) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ENTRIES — ÉCRITURES (org-scoped)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page d'écritures comptables.
 *
 * Filtres supportés : `q`, `kind`, `status`, `categoryId`, `partyId`,
 * `financialAccountId`, `entryDateFrom`, `entryDateTo`, `amountMin`,
 * `amountMax`, `cursor`, `limit`.
 *
 * @param query   Filtres + pagination.
 * @param options Options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` — 400 ; 401 ; 403.
 */
export function useAccountingEntries(
  query: AccountingEntriesControllerListQuery = {},
  options: AccountingQueryOptions<AccountingEntriesControllerListResponse> = {},
): UseQueryResult<AccountingEntriesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.entries.list({ ...query }),
    queryFn: () => accountingApi.entries.list(query),
  });
}

/**
 * Charge le détail d'une écriture.
 *
 * @param id      UUID de l'écriture.
 * @param options Options TanStack.
 * @returns `UseQueryResult<AccountingEntryResponse>`.
 * @throws `ApiError` — 401 ; 403 ; 404.
 */
export function useAccountingEntry(
  id: string,
  options: AccountingQueryOptions<AccountingEntryResponse> = {},
): UseQueryResult<AccountingEntryResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.entries.detail(id),
    queryFn: () => accountingApi.entries.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Charge le **dashboard** d'agrégations (cashflow + balance).
 *
 * ⚠️ **N'est PAS une liste** — retourne des totaux et séries
 *    temporelles. Pour les lignes individuelles, utiliser
 *    `useAccountingEntries`.
 *
 * @param organizationId Organisation dont les données sont agrégées.
 * @param query   Période obligatoire et éventuels filtres par catégorie.
 * @param options Options TanStack.
 * @returns `UseQueryResult<AccountingEntriesControllerDashboardResponse>`.
 * @throws `ApiError` — 400 ; 401 ; 403.
 */
export function useAccountingEntriesDashboard(
  organizationId: string,
  query: AccountingEntriesControllerDashboardQuery,
  options: AccountingQueryOptions<AccountingEntriesControllerDashboardResponse> = {},
): UseQueryResult<AccountingEntriesControllerDashboardResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.entries.dashboard(organizationId, { ...query }),
    queryFn: () => accountingApi.entries.dashboard(organizationId, query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge la liste des groupes d'écritures **potentiellement dupliquées**.
 *
 * ⚠️ **Détection heuristique** — chaque groupe contient les IDs des
 *    écritures suspectes. Le caller décide quoi faire (ignorer,
 *    annuler, corriger).
 *
 * @param query   Période obligatoire et seuil facultatif.
 * @param options Options TanStack.
 * @returns `UseQueryResult<AccountingEntriesControllerDuplicatesResponse>`.
 * @throws `ApiError` — 400 ; 401 ; 403.
 */
export function useAccountingEntryDuplicates(
  query: AccountingEntriesControllerDuplicatesQuery,
  options: AccountingQueryOptions<AccountingEntriesControllerDuplicatesResponse> = {},
): UseQueryResult<AccountingEntriesControllerDuplicatesResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.entries.duplicates({ ...query }),
    queryFn: () => accountingApi.entries.duplicates(query),
  });
}

/**
 * Mutation — crée une écriture en **draft**.
 *
 * ⚠️ **`Idempotency-Key`** non géré automatiquement — à fournir côté
 *    composant si un retry manuel est nécessaire.
 *
 * **Invalidation** — `accountingKeys.entries.all()` (liste + détail
 * + dashboard + duplicates).
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `CreateAccountingEntryRequest`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 409 (période clôturée).
 */
export function useCreateAccountingEntry(
  callbacks: AccountingMutationCallbacks<AccountingEntryResponse> = {},
): UseMutationResult<AccountingEntryResponse, Error, CreateAccountingEntryRequest> {
  return useAccountingMutation(
    (body) => accountingApi.entries.create(body),
    [accountingKeys.entries.all()],
    callbacks,
  );
}

/**
 * Mutation — valide une écriture (`draft → validated`).
 *
 * **Invalidation** — `accountingKeys.entries.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant l'UUID de l'écriture.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
 */
export function useValidateAccountingEntry(
  callbacks: AccountingMutationCallbacks<AccountingEntryResponse> = {},
): UseMutationResult<AccountingEntryResponse, Error, string> {
  return useAccountingMutation(
    (id) => accountingApi.entries.validate(id),
    [accountingKeys.entries.all()],
    callbacks,
  );
}

/**
 * Mutation — corrige une écriture (`validated → corrected`).
 *
 * ⚠️ **Crée une NOUVELLE ligne** — l'originale passe à `corrected`,
 *    la correction est une nouvelle écriture avec `correctsEntryId`.
 *
 * ⚠️ **`correctionReason` ≥ 3 chars obligatoire**.
 *
 * **Invalidation** — `accountingKeys.entries.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `{ id, body }`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
 */
export function useCorrectAccountingEntry(
  callbacks: AccountingMutationCallbacks<AccountingEntryResponse> = {},
): UseMutationResult<
  AccountingEntryResponse,
  Error,
  { id: string; body: CorrectAccountingEntryRequest }
> {
  return useAccountingMutation(
    ({ id, body }) => accountingApi.entries.correct(id, body),
    [accountingKeys.entries.all()],
    callbacks,
  );
}

/**
 * Mutation — annule une écriture (`validated|corrected → cancelled`).
 *
 * ⚠️ **`cancellationReason` ≥ 3 chars obligatoire**.
 *
 * ⚠️ **Déclaration impactée** — un trigger DB lève une alerte si
 *    l'écriture est utilisée dans une déclaration envoyée.
 *
 * **Invalidation** — `accountingKeys.entries.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `{ id, body }`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
 */
export function useCancelAccountingEntry(
  callbacks: AccountingMutationCallbacks<AccountingEntryResponse> = {},
): UseMutationResult<
  AccountingEntryResponse,
  Error,
  { id: string; body: CancelAccountingEntryRequest }
> {
  return useAccountingMutation(
    ({ id, body }) => accountingApi.entries.cancel(id, body),
    [accountingKeys.entries.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// PERIODS — PÉRIODES (org-scoped)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de périodes comptables.
 *
 * @param query   Filtres (`status`, `fromDate`, `toDate`, `cursor`, `limit`).
 * @param options Options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` — 400 ; 401 ; 403.
 */
export function useAccountingPeriods(
  query: AccountingPeriodsControllerListQuery = {},
  options: AccountingQueryOptions<AccountingPeriodsControllerListResponse> = {},
): UseQueryResult<AccountingPeriodsControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.periods.list({ ...query }),
    queryFn: () => accountingApi.periods.list(query),
  });
}

/**
 * Charge le détail d'une période comptable.
 *
 * @param id      UUID de la période.
 * @param options Options TanStack.
 * @returns `UseQueryResult<AccountingPeriodResponse>`.
 * @throws `ApiError` — 401 ; 403 ; 404.
 */
export function useAccountingPeriod(
  id: string,
  options: AccountingQueryOptions<AccountingPeriodResponse> = {},
): UseQueryResult<AccountingPeriodResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.periods.detail(id),
    queryFn: () => accountingApi.periods.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Mutation — ouvre une nouvelle période comptable.
 *
 * ⚠️ **Chevauchement refusé** — 409 si la période chevauche une
 *    période existante.
 *
 * **Invalidation** — `accountingKeys.periods.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `CreateAccountingPeriodRequest`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 409.
 */
export function useCreateAccountingPeriod(
  callbacks: AccountingMutationCallbacks<AccountingPeriodResponse> = {},
): UseMutationResult<AccountingPeriodResponse, Error, CreateAccountingPeriodRequest> {
  return useAccountingMutation(
    (body) => accountingApi.periods.create(body),
    [accountingKeys.periods.all()],
    callbacks,
  );
}

/**
 * Mutation — **clôture** une période (`open → closed`).
 *
 * ⚠️ **Terminal et irréversible** — décision V1 : aucune réouverture.
 *
 * ⚠️ **Invalidation DOUBLE** — `periods.all()` ET `entries.all()`.
 *    Les écritures validées dans cette période sont verrouillées,
 *    leur affichage (statut effectif) change → invalider `entries`
 *    aussi garantit la fraîcheur.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant l'UUID de la période.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409 (déjà clôturée
 *   ou écritures draft en attente).
 */
export function useCloseAccountingPeriod(
  callbacks: AccountingMutationCallbacks<AccountingPeriodResponse> = {},
): UseMutationResult<AccountingPeriodResponse, Error, string> {
  return useAccountingMutation(
    (id) => accountingApi.periods.close(id),
    [accountingKeys.periods.all(), accountingKeys.entries.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// PLATFORM CATEGORIES — CATÉGORIES PLATEFORME (admin plateforme)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de catégories plateforme (toutes portées).
 *
 * ⚠️ **Permission `platform.manage_references`** requise.
 *
 * Filtres : `q`, `kind`, `isSystem`, `organizationId`, `isActive`,
 * `cursor`, `limit`.
 *
 * @param query   Filtres + pagination.
 * @param options Options TanStack.
 * @returns `UseQueryResult<{ items, nextCursor }>`.
 * @throws `ApiError` — 401 ; 403.
 */
export function usePlatformAccountingCategories(
  query: PlatformAccountingCategoriesControllerListQuery = {},
  options: AccountingQueryOptions<PlatformAccountingCategoriesControllerListResponse> = {},
): UseQueryResult<PlatformAccountingCategoriesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.platformCategories.list({ ...query }),
    queryFn: () => accountingApi.platformCategories.list(query),
  });
}

/**
 * Charge le détail d'une catégorie plateforme.
 *
 * @param id      UUID de la catégorie.
 * @param options Options TanStack.
 * @returns `UseQueryResult<AccountingCategoryResponse>`.
 * @throws `ApiError` — 401 ; 403 ; 404.
 */
export function usePlatformAccountingCategory(
  id: string,
  options: AccountingQueryOptions<AccountingCategoryResponse> = {},
): UseQueryResult<AccountingCategoryResponse> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.platformCategories.detail(id),
    queryFn: () => accountingApi.platformCategories.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Mutation — crée une catégorie **plateforme** (système OU org).
 *
 * ⚠️ **Différence avec `useCreateAccountingCategory`** — ici l'admin
 *    plateforme peut créer des catégories **système** (`isSystem =
 *    true`, `organizationId = null`) ET des catégories pour n'importe
 *    quelle org.
 *
 * **Invalidation** — `platformCategories.all()` ET
 * `categories.all()` (car la création d'une catégorie système peut
 * impacter les listes org-scoped qui l'incluent).
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `CreatePlatformAccountingCategoryRequest`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 409.
 */
export function useCreatePlatformAccountingCategory(
  callbacks: AccountingMutationCallbacks<AccountingCategoryResponse> = {},
): UseMutationResult<AccountingCategoryResponse, Error, CreatePlatformAccountingCategoryRequest> {
  return useAccountingMutation(
    (body) => accountingApi.platformCategories.create(body),
    [accountingKeys.platformCategories.all(), accountingKeys.categories.all()],
    callbacks,
  );
}

/**
 * Mutation — met à jour partiellement une catégorie plateforme.
 *
 * **Invalidation** — `platformCategories.all()` ET
 * `categories.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant `{ id, body }`.
 * @throws `ApiError` — 400 ; 401 ; 403 ; 404.
 */
export function useUpdatePlatformAccountingCategory(
  callbacks: AccountingMutationCallbacks<AccountingCategoryResponse> = {},
): UseMutationResult<
  AccountingCategoryResponse,
  Error,
  { id: string; body: UpdateAccountingCategoryRequest }
> {
  return useAccountingMutation(
    ({ id, body }) => accountingApi.platformCategories.update(id, body),
    [accountingKeys.platformCategories.all(), accountingKeys.categories.all()],
    callbacks,
  );
}

/**
 * Mutation — supprime une catégorie plateforme.
 *
 * ⚠️ **Refusé** si système ou référencée (409).
 *
 * **Invalidation** — `platformCategories.all()` ET
 * `categories.all()`.
 *
 * @param callbacks Callbacks optionnels.
 * @returns Mutation recevant l'UUID de la catégorie.
 * @throws `ApiError` — 401 ; 403 ; 404 ; 409.
 */
export function useDeletePlatformAccountingCategory(
  callbacks: AccountingMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useAccountingMutation(
    (id) => accountingApi.platformCategories.delete(id),
    [accountingKeys.platformCategories.all(), accountingKeys.categories.all()],
    callbacks,
  );
}
