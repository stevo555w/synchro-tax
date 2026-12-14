/**
 * Rôle : **Hooks TanStack Query des référentiels** — expose un hook de
 * lecture ou de mutation pour chaque endpoint HTTP de `referenceApi`.
 *
 * Couverture des endpoints :
 *   - Pays : liste, liste activée, CEMAC, détail, création, modification,
 *     suppression.
 *   - Devises : liste, liste activée, détail, création, modification,
 *     suppression.
 *   - Locales : liste, liste activée, détail, création, modification,
 *     suppression.
 *   - Administrations fiscales : liste, filtre par pays, détail par code
 *     et UUID, création, modification, suppression.
 *   - Centres fiscaux : liste, filtre par administration, détail, création,
 *     modification, suppression.
 *   - Schémas d’identifiant : liste, filtre par pays, détail, création,
 *     modification, suppression.
 *   - Catégories comptables : administration plateforme multiportée,
 *     détail, mutations et options d'organisations.
 *   - Taux de change : liste, lecture du dernier taux applicable, conversion.
 *
 * ⚠️ **Aucune synchronisation FX côté client** — le backend ne publie
 *    aucun endpoint HTTP de synchronisation ou de mutation des taux.
 *    L’écriture reste réservée au worker serveur.
 *
 * ⚠️ **Clés de cache centralisées** — toutes les queries utilisent
 *    `referenceKeys`; chaque mutation invalide la racine de la ressource
 *    modifiée, ce qui marque obsolètes ses listes et ses détails.
 *
 * ⚠️ **Erreurs** — aucune erreur n’est interceptée ou remplacée. Les
 *    `ApiError` du client HTTP remontent à TanStack Query; les composants
 *    peuvent lire `error`/`isError` ou fournir `onError` aux mutations.
 *
 * ⚠️ **Sélecteurs dépendants** — les options TanStack Query sont
 *    acceptées par les hooks de lecture, dont `enabled`, pour différer
 *    par exemple les centres fiscaux tant qu’aucune administration n’est
 *    sélectionnée.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useQuery`, `useMutation`, `useQueryClient`)
 *   - `@workspace/contracts` (requêtes et réponses OpenAPI)
 *   - `@/features/reference/api/api` (`referenceApi`)
 *   - `@/lib/state/query-keys` (`referenceKeys`)
 *
 * Utilisé par :
 *   - les formulaires de référentiels dans
 *     `app/[locale]/(app)/admin/reference/`
 *   - les formulaires de création d’organisation et de rattachement fiscal
 *   - les flows de conversion monétaire et d’affichage des taux
 *
 * Migrations d’origine : `0004_reference_data`,
 *   `0011_row_level_security`, `0013_cemac_multicountry`,
 *   `0014_multicurrency`.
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
  ConvertAmountRequest,
  ConvertAmountResponse,
  CountriesControllerListQuery,
  CountriesControllerListResponse,
  CreateCountryRequest,
  CountryResponse,
  CurrenciesControllerListQuery,
  CurrenciesControllerListResponse,
  CreateCurrencyRequest,
  CurrencyResponse,
  ExchangeRatesControllerGetRateQuery,
  ExchangeRatesControllerGetRateResponse,
  ExchangeRateResponse,
  ExchangeRatesControllerListAvailablePairsQuery,
  ExchangeRatesControllerListAvailablePairsResponse,
  ExchangeRatesControllerListQuery,
  ExchangeRatesControllerListResponse,
  IdentifierSchemesControllerListQuery,
  IdentifierSchemesControllerListResponse,
  IdentifierSchemesControllerListByCountryResponse,
  CreateIdentifierSchemeRequest,
  IdentifierSchemeResponse,
  LocalesControllerListQuery,
  LocalesControllerListResponse,
  CreateLocaleRequest,
  LocaleResponse,
  TaxAuthoritiesControllerListQuery,
  TaxAuthoritiesControllerListResponse,
  TaxAuthoritiesControllerListByCountryResponse,
  CreateTaxAuthorityRequest,
  TaxAuthorityResponse,
  TaxCentresControllerListQuery,
  TaxCentresControllerListResponse,
  TaxCentresControllerFindByAuthorityQuery,
  TaxCentresControllerFindByAuthorityResponse,
  CreateTaxCentreRequest,
  TaxCentreResponse,
  UpdateCountryRequest,
  UpdateCurrencyRequest,
  UpdateIdentifierSchemeRequest,
  UpdateLocaleRequest,
  UpdateTaxAuthorityRequest,
  UpdateTaxCentreRequest,
} from '@workspace/contracts';

import { referenceApi } from '@/features/reference/api/api';
import { referenceKeys } from '@/lib/state/query-keys';

// ════════════════════════════════════════════════════════════════════════════
// TYPES COMMUNS AUX HOOKS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options standards d’une query de référentiel.
 *
 * `queryKey` et `queryFn` ne sont pas surchargeables : la clé reste
 * centralisée et la requête reste liée à la méthode API correspondante.
 */
export type ReferenceQueryOptions<TData> = Omit<
  UseQueryOptions<TData, Error, TData>,
  'queryKey' | 'queryFn'
>;

/**
 * Callbacks optionnels des mutations de référentiel.
 *
 * Les erreurs transmises sont celles remontées par TanStack Query;
 * le client HTTP les normalise en `ApiError` au runtime.
 */
export interface ReferenceMutationCallbacks<TData> {
  /** Appelé après la réussite HTTP; les queries affectées sont invalidées. */
  onSuccess?: (data: TData) => void;
  /** Appelé en cas d’échec HTTP; l’erreur n’est pas masquée. */
  onError?: (error: Error) => void;
}

/**
 * Construit une mutation qui invalide les ressources indiquées au succès.
 * Le helper ne transforme pas les variables, la réponse ni les erreurs.
 */
function useReferenceMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidationKeys: readonly (readonly unknown[])[],
  callbacks: ReferenceMutationCallbacks<TData> = {},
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
// PAYS — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de pays avec ses filtres et son curseur éventuels.
 *
 * Filtres disponibles : appartenance CEMAC/OHADA, activation et recherche
 * textuelle. Le backend trie par code ISO et retourne un curseur opaque
 * pour charger la page suivante.
 *
 * @param query Filtres et paramètres de pagination; `{}` charge la première page.
 * @param options Options TanStack Query, dont `enabled`, `staleTime` et `select`.
 * @returns `UseQueryResult<CountriesControllerListResponse>` avec `{ items, nextCursor }`.
 *
 * @example
 *   ```tsx
 *   const result = useCountries({ limit: 50, isEnabled: true });
 *   ```
 */
export function useCountries(
  query: CountriesControllerListQuery = {},
  options: ReferenceQueryOptions<CountriesControllerListResponse> = {},
): UseQueryResult<CountriesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.countries.list({ ...query }),
    queryFn: () => referenceApi.countries.list(query),
  });
}

/**
 * Charge tous les pays activés, sans pagination et sans session obligatoire.
 *
 * Utiliser ce hook pour les sélecteurs destinés aux nouveaux comptes ou
 * aux nouveaux rattachements, plutôt que de récupérer puis filtrer toutes
 * les pages administratives.
 *
 * @param options Options TanStack Query, dont `enabled` et `staleTime`.
 * @returns `UseQueryResult<CountryResponse[]>`.
 * @throws L’erreur API reste disponible dans `result.error` (réseau/5xx).
 *
 * @example
 *   ```tsx
 *   const { data: countries = [], isPending } = useEnabledCountries();
 *   ```
 */
export function useEnabledCountries(
  options: ReferenceQueryOptions<CountryResponse[]> = {},
): UseQueryResult<CountryResponse[]> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.countries.enabled(),
    queryFn: () => referenceApi.countries.listEnabled(),
  });
}

/**
 * Charge les pays de la zone CEMAC (endpoint authentifié et non paginé).
 *
 * @param options Options TanStack Query, dont `enabled` et `staleTime`.
 * @returns `UseQueryResult<CountryResponse[]>`.
 * @throws L’erreur API reste exposée via `result.error`, notamment en cas de 401.
 */
export function useCemacCountries(
  options: ReferenceQueryOptions<CountryResponse[]> = {},
): UseQueryResult<CountryResponse[]> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.countries.cemac(),
    queryFn: () => referenceApi.countries.listCemac(),
  });
}

/**
 * Charge le détail d’un pays par code ISO alpha-2.
 *
 * @param code Code du pays (ex. `CM`); sert également d’identifiant stable de cache.
 * @param options Options TanStack Query; utiliser `enabled: !!code` si le code est conditionnel.
 * @returns `UseQueryResult<CountryResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 404 si le code est inconnu.
 */
export function useCountry(
  code: string,
  options: ReferenceQueryOptions<CountryResponse> = {},
): UseQueryResult<CountryResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.countries.detail(code),
    queryFn: () => referenceApi.countries.getByCode(code),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// PAYS — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée un pays depuis les outils d’administration plateforme.
 *
 * Après succès, toutes les queries pays (listes, détails et variantes
 * publiques) sont invalidées pour refléter le nouvel enregistrement.
 *
 * @param callbacks Callbacks facultatifs `onSuccess` et `onError`.
 * @returns Mutation recevant `CreateCountryRequest` et renvoyant `CountryResponse`.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 409.
 *
 * @example
 *   ```tsx
 *   const create = useCreateCountry({ onSuccess: closeDialog });
 *   create.mutate({ code: 'CM', nameFr: 'Cameroun', nameEn: 'Cameroon', ... });
 *   ```
 */
export function useCreateCountry(
  callbacks: ReferenceMutationCallbacks<CountryResponse> = {},
): UseMutationResult<CountryResponse, Error, CreateCountryRequest> {
  return useReferenceMutation(
    (body) => referenceApi.countries.create(body),
    [referenceKeys.countries.all()],
    callbacks,
  );
}

/**
 * Modifie partiellement un pays existant; son code ISO est immuable.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries pays.
 * @returns Mutation recevant `{ code, body }` et renvoyant le pays modifié.
 * @throws Erreurs API propagées, notamment 400, 401, 403 et 404.
 */
export function useUpdateCountry(
  callbacks: ReferenceMutationCallbacks<CountryResponse> = {},
): UseMutationResult<CountryResponse, Error, { code: string; body: UpdateCountryRequest }> {
  return useReferenceMutation(
    ({ code, body }) => referenceApi.countries.update(code, body),
    [referenceKeys.countries.all()],
    callbacks,
  );
}

/**
 * Supprime un pays; le backend retourne HTTP 204 sans corps.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries pays.
 * @returns Mutation recevant le code ISO du pays et résolvant à `void`.
 * @throws Erreurs API propagées, notamment 401, 403, 404 et 409.
 */
export function useDeleteCountry(
  callbacks: ReferenceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useReferenceMutation(
    (code) => referenceApi.countries.delete(code),
    [referenceKeys.countries.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// DEVISES — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de devises et accepte les filtres de l’API (activation,
 * limite et curseur keyset).
 *
 * @param query Filtres et pagination; `{}` charge la première page.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<CurrenciesControllerListResponse>`.
 * @throws L’erreur API reste disponible dans `result.error`.
 */
export function useCurrencies(
  query: CurrenciesControllerListQuery = {},
  options: ReferenceQueryOptions<CurrenciesControllerListResponse> = {},
): UseQueryResult<CurrenciesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.currencies.list({ ...query }),
    queryFn: () => referenceApi.currencies.list(query),
  });
}

/**
 * Charge les devises activées, sans pagination et sans session obligatoire.
 *
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<CurrencyResponse[]>`, adapté aux sélecteurs de devise.
 * @throws L’erreur API reste exposée via `result.error`.
 */
export function useEnabledCurrencies(
  options: ReferenceQueryOptions<CurrencyResponse[]> = {},
): UseQueryResult<CurrencyResponse[]> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.currencies.enabled(),
    queryFn: () => referenceApi.currencies.listEnabled(),
  });
}

/**
 * Charge une devise par son code ISO 4217 alpha-3.
 *
 * @param code Code devise (ex. `XAF`).
 * @param options Options TanStack Query; `enabled` permet un chargement conditionnel.
 * @returns `UseQueryResult<CurrencyResponse>`.
 * @throws L’erreur API reste exposée via `result.error`; 404 si le code est inconnu.
 */
export function useCurrency(
  code: string,
  options: ReferenceQueryOptions<CurrencyResponse> = {},
): UseQueryResult<CurrencyResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.currencies.detail(code),
    queryFn: () => referenceApi.currencies.getByCode(code),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// DEVISES — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une devise dans le référentiel global (admin plateforme).
 *
 * @param callbacks Callbacks facultatifs; le succès invalide listes et détails de devises.
 * @returns Mutation recevant `CreateCurrencyRequest` et renvoyant la devise créée.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 409.
 */
export function useCreateCurrency(
  callbacks: ReferenceMutationCallbacks<CurrencyResponse> = {},
): UseMutationResult<CurrencyResponse, Error, CreateCurrencyRequest> {
  return useReferenceMutation(
    (body) => referenceApi.currencies.create(body),
    [referenceKeys.currencies.all()],
    callbacks,
  );
}

/**
 * Modifie les propriétés permises d’une devise; le code ISO est immuable.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries devises.
 * @returns Mutation recevant `{ code, body }` et renvoyant la devise modifiée.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 404.
 */
export function useUpdateCurrency(
  callbacks: ReferenceMutationCallbacks<CurrencyResponse> = {},
): UseMutationResult<CurrencyResponse, Error, { code: string; body: UpdateCurrencyRequest }> {
  return useReferenceMutation(
    ({ code, body }) => referenceApi.currencies.update(code, body),
    [referenceKeys.currencies.all()],
    callbacks,
  );
}

/**
 * Supprime une devise; réponse HTTP 204, sans corps.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries devises.
 * @returns Mutation recevant le code ISO 4217 et résolvant à `void`.
 * @throws Erreurs API propagées, notamment 401, 403, 404 ou 409.
 */
export function useDeleteCurrency(
  callbacks: ReferenceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useReferenceMutation(
    (code) => referenceApi.currencies.delete(code),
    [referenceKeys.currencies.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// LOCALES — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de locales avec filtres, dont `isEnabled` et `isRtl`.
 *
 * ⚠️ Endpoint public. Sans filtre d’activation, le backend peut également
 *    inclure les locales désactivées utilisées dans l’historique.
 *
 * @param query Filtres et pagination; `{}` charge la première page.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<LocalesControllerListResponse>`.
 * @throws L’erreur API reste disponible dans `result.error`.
 */
export function useLocales(
  query: LocalesControllerListQuery = {},
  options: ReferenceQueryOptions<LocalesControllerListResponse> = {},
): UseQueryResult<LocalesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.locales.list({ ...query }),
    queryFn: () => referenceApi.locales.list(query),
  });
}

/**
 * Charge toutes les locales activées, sans session et sans pagination.
 *
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<LocaleResponse[]>`, utilisable pour les sélecteurs de langue.
 * @throws L’erreur API reste exposée via `result.error`.
 */
export function useEnabledLocales(
  options: ReferenceQueryOptions<LocaleResponse[]> = {},
): UseQueryResult<LocaleResponse[]> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.locales.enabled(),
    queryFn: () => referenceApi.locales.listEnabled(),
  });
}

/**
 * Charge le détail public d’une locale par code ISO 639.
 *
 * @param code Code de langue (ex. `fr`, `swa`).
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<LocaleResponse>`.
 * @throws L’erreur API reste exposée via `result.error`; 404 si le code est inconnu.
 */
export function useLocale(
  code: string,
  options: ReferenceQueryOptions<LocaleResponse> = {},
): UseQueryResult<LocaleResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.locales.detail(code),
    queryFn: () => referenceApi.locales.getByCode(code),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// LOCALES — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une locale (admin plateforme).
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries locales.
 * @returns Mutation recevant `CreateLocaleRequest` et renvoyant `LocaleResponse`.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 409.
 */
export function useCreateLocale(
  callbacks: ReferenceMutationCallbacks<LocaleResponse> = {},
): UseMutationResult<LocaleResponse, Error, CreateLocaleRequest> {
  return useReferenceMutation(
    (body) => referenceApi.locales.create(body),
    [referenceKeys.locales.all()],
    callbacks,
  );
}

/**
 * Modifie une locale; son code ISO est immuable.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries locales.
 * @returns Mutation recevant `{ code, body }` et renvoyant la locale modifiée.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 404.
 */
export function useUpdateLocale(
  callbacks: ReferenceMutationCallbacks<LocaleResponse> = {},
): UseMutationResult<LocaleResponse, Error, { code: string; body: UpdateLocaleRequest }> {
  return useReferenceMutation(
    ({ code, body }) => referenceApi.locales.update(code, body),
    [referenceKeys.locales.all()],
    callbacks,
  );
}

/**
 * Supprime une locale; réponse HTTP 204, sans corps.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries locales.
 * @returns Mutation recevant le code ISO 639 et résolvant à `void`.
 * @throws Erreurs API propagées, notamment 401, 403, 404 ou 409.
 */
export function useDeleteLocale(
  callbacks: ReferenceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useReferenceMutation(
    (code) => referenceApi.locales.delete(code),
    [referenceKeys.locales.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// ADMINISTRATIONS FISCALES — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page d’administrations fiscales.
 *
 * @param query Recherche textuelle `q`, filtres de pays/type et pagination;
 *   `{}` charge la première page.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<TaxAuthoritiesControllerListResponse>`.
 * @throws L’erreur API reste disponible dans `result.error`; 401 sans session.
 */
export function useTaxAuthorities(
  query: TaxAuthoritiesControllerListQuery = {},
  options: ReferenceQueryOptions<TaxAuthoritiesControllerListResponse> = {},
): UseQueryResult<TaxAuthoritiesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.taxAuthorities.list({ ...query }),
    queryFn: () => referenceApi.taxAuthorities.list(query),
  });
}

/**
 * Charge les administrations rattachées à un pays (liste non paginée).
 *
 * @param countryCode Code ISO alpha-2; la valeur est incluse dans la clé de cache.
 * @param options Options TanStack Query, notamment `enabled` pour un pays non sélectionné.
 * @returns `UseQueryResult<TaxAuthoritiesControllerListByCountryResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 401 sans session.
 *
 * @example
 *   ```tsx
 *   const query = useTaxAuthoritiesByCountry(countryCode, {
 *     enabled: Boolean(countryCode),
 *   });
 *   ```
 */
export function useTaxAuthoritiesByCountry(
  countryCode: string,
  options: ReferenceQueryOptions<TaxAuthoritiesControllerListByCountryResponse> = {},
): UseQueryResult<TaxAuthoritiesControllerListByCountryResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.taxAuthorities.byCountry(countryCode),
    queryFn: () => referenceApi.taxAuthorities.listByCountry(countryCode),
  });
}

/**
 * Charge une administration fiscale par son code technique global.
 *
 * @param code Code technique (ex. `cm_dgi`).
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<TaxAuthorityResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 404 si code inconnu.
 */
export function useTaxAuthorityByCode(
  code: string,
  options: ReferenceQueryOptions<TaxAuthorityResponse> = {},
): UseQueryResult<TaxAuthorityResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.taxAuthorities.byCode(code),
    queryFn: () => referenceApi.taxAuthorities.getByCode(code),
  });
}

/**
 * Charge une administration fiscale par UUID.
 *
 * @param id UUID de l’administration.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<TaxAuthorityResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 404 si l’UUID est inconnu.
 */
export function useTaxAuthority(
  id: string,
  options: ReferenceQueryOptions<TaxAuthorityResponse> = {},
): UseQueryResult<TaxAuthorityResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.taxAuthorities.detail(id),
    queryFn: () => referenceApi.taxAuthorities.getById(id),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// ADMINISTRATIONS FISCALES — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée une administration fiscale (admin plateforme).
 *
 * @param callbacks Callbacks facultatifs; le succès invalide listes et détails.
 * @returns Mutation recevant `CreateTaxAuthorityRequest` et renvoyant l’administration créée.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 409.
 */
export function useCreateTaxAuthority(
  callbacks: ReferenceMutationCallbacks<TaxAuthorityResponse> = {},
): UseMutationResult<TaxAuthorityResponse, Error, CreateTaxAuthorityRequest> {
  return useReferenceMutation(
    (body) => referenceApi.taxAuthorities.create(body),
    [referenceKeys.taxAuthorities.all()],
    callbacks,
  );
}

/**
 * Modifie les champs modifiables d’une administration fiscale.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toute la ressource.
 * @returns Mutation recevant `{ id, body }` et renvoyant l’administration modifiée.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 404.
 */
export function useUpdateTaxAuthority(
  callbacks: ReferenceMutationCallbacks<TaxAuthorityResponse> = {},
): UseMutationResult<TaxAuthorityResponse, Error, { id: string; body: UpdateTaxAuthorityRequest }> {
  return useReferenceMutation(
    ({ id, body }) => referenceApi.taxAuthorities.update(id, body),
    [referenceKeys.taxAuthorities.all()],
    callbacks,
  );
}

/**
 * Supprime une administration fiscale; réponse HTTP 204 sans corps.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide listes et détails.
 * @returns Mutation recevant l’UUID de l’administration et résolvant à `void`.
 * @throws Erreurs API propagées, notamment 401, 403, 404 ou 409.
 */
export function useDeleteTaxAuthority(
  callbacks: ReferenceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useReferenceMutation(
    (id) => referenceApi.taxAuthorities.delete(id),
    [referenceKeys.taxAuthorities.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// CENTRES FISCAUX — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge la liste plafonnée des centres fiscaux, avec filtres.
 *
 * ⚠️ La réponse ne contient pas de curseur; le backend borne `limit`.
 *    Dans un formulaire, préférer le filtre par administration.
 *
 * @param query Filtres disponibles, dont `authorityId`, `isActive` et `limit`.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<TaxCentresControllerListResponse>` (`{ items, count }`).
 * @throws L’erreur API reste exposée dans `result.error`; 400/401 selon la requête.
 */
export function useTaxCentres(
  query: TaxCentresControllerListQuery = {},
  options: ReferenceQueryOptions<TaxCentresControllerListResponse> = {},
): UseQueryResult<TaxCentresControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.taxCentres.list({ ...query }),
    queryFn: () => referenceApi.taxCentres.list(query),
  });
}

/**
 * Charge une page de centres d’une administration fiscale.
 *
 * @param authorityId UUID de l’administration parente.
 * @param query Recherche textuelle et pagination par curseur.
 * @param options Options TanStack Query; utiliser `enabled` si l’UUID est optionnel.
 * @returns `UseQueryResult<{ items, nextCursor }>`; curseur nul sur la dernière page.
 * @throws L’erreur API reste exposée dans `result.error`; 401 sans session.
 */
export function useTaxCentresByAuthority(
  authorityId: string,
  query: TaxCentresControllerFindByAuthorityQuery = {},
  options: ReferenceQueryOptions<TaxCentresControllerFindByAuthorityResponse> = {},
): UseQueryResult<TaxCentresControllerFindByAuthorityResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.taxCentres.byAuthority(authorityId, query),
    queryFn: () => referenceApi.taxCentres.listByAuthority(authorityId, query),
  });
}

/**
 * Charge le détail d’un centre fiscal par UUID.
 *
 * @param id UUID du centre.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<TaxCentreResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 404 si le centre est inconnu.
 */
export function useTaxCentre(
  id: string,
  options: ReferenceQueryOptions<TaxCentreResponse> = {},
): UseQueryResult<TaxCentreResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.taxCentres.detail(id),
    queryFn: () => referenceApi.taxCentres.getById(id),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// CENTRES FISCAUX — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée un centre fiscal (admin plateforme).
 *
 * @param callbacks Callbacks facultatifs; le succès invalide listes et détails des centres.
 * @returns Mutation recevant `CreateTaxCentreRequest` et renvoyant le centre créé.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 409.
 */
export function useCreateTaxCentre(
  callbacks: ReferenceMutationCallbacks<TaxCentreResponse> = {},
): UseMutationResult<TaxCentreResponse, Error, CreateTaxCentreRequest> {
  return useReferenceMutation(
    (body) => referenceApi.taxCentres.create(body),
    [referenceKeys.taxCentres.all()],
    callbacks,
  );
}

/**
 * Met à jour un centre fiscal sans modifier son administration ni son code.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries centres.
 * @returns Mutation recevant `{ id, body }` et renvoyant le centre modifié.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 404.
 */
export function useUpdateTaxCentre(
  callbacks: ReferenceMutationCallbacks<TaxCentreResponse> = {},
): UseMutationResult<TaxCentreResponse, Error, { id: string; body: UpdateTaxCentreRequest }> {
  return useReferenceMutation(
    ({ id, body }) => referenceApi.taxCentres.update(id, body),
    [referenceKeys.taxCentres.all()],
    callbacks,
  );
}

/**
 * Supprime un centre fiscal; réponse HTTP 204 sans corps.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries centres.
 * @returns Mutation recevant l’UUID du centre et résolvant à `void`.
 * @throws Erreurs API propagées, notamment 401, 403, 404 ou 409.
 */
export function useDeleteTaxCentre(
  callbacks: ReferenceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useReferenceMutation(
    (id) => referenceApi.taxCentres.delete(id),
    [referenceKeys.taxCentres.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS D’IDENTIFIANT — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de schémas avec filtres pays, type et activation.
 *
 * @param query Filtres et pagination keyset; `{}` charge la première page.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<IdentifierSchemesControllerListResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 400/401 selon la requête.
 */
export function useIdentifierSchemes(
  query: IdentifierSchemesControllerListQuery = {},
  options: ReferenceQueryOptions<IdentifierSchemesControllerListResponse> = {},
): UseQueryResult<IdentifierSchemesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.identifierSchemes.list({ ...query }),
    queryFn: () => referenceApi.identifierSchemes.list(query),
  });
}

/**
 * Charge les schémas nationaux d’un pays; les schémas globaux ne sont
 * pas inclus par cet endpoint.
 *
 * @param countryCode Code pays ISO alpha-2.
 * @param options Options TanStack Query, dont `enabled` pour un pays optionnel.
 * @returns `UseQueryResult<IdentifierSchemesControllerListByCountryResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 401 sans session.
 */
export function useIdentifierSchemesByCountry(
  countryCode: string,
  options: ReferenceQueryOptions<IdentifierSchemesControllerListByCountryResponse> = {},
): UseQueryResult<IdentifierSchemesControllerListByCountryResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.identifierSchemes.byCountry(countryCode),
    queryFn: () => referenceApi.identifierSchemes.listByCountry(countryCode),
  });
}

/**
 * Charge le détail d’un schéma par son code technique global.
 *
 * @param code Code technique (ex. `cm_niu`).
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<IdentifierSchemeResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 404 si le code est inconnu.
 */
export function useIdentifierScheme(
  code: string,
  options: ReferenceQueryOptions<IdentifierSchemeResponse> = {},
): UseQueryResult<IdentifierSchemeResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.identifierSchemes.detail(code),
    queryFn: () => referenceApi.identifierSchemes.getByCode(code),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS D’IDENTIFIANT — MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Crée un schéma d’identifiant (admin plateforme).
 *
 * @param callbacks Callbacks facultatifs; le succès invalide listes et détails.
 * @returns Mutation recevant `CreateIdentifierSchemeRequest` et renvoyant le schéma créé.
 * @throws Erreurs API propagées, notamment 400 (invariant du format), 401, 403 ou 409.
 */
export function useCreateIdentifierScheme(
  callbacks: ReferenceMutationCallbacks<IdentifierSchemeResponse> = {},
): UseMutationResult<IdentifierSchemeResponse, Error, CreateIdentifierSchemeRequest> {
  return useReferenceMutation(
    (body) => referenceApi.identifierSchemes.create(body),
    [referenceKeys.identifierSchemes.all()],
    callbacks,
  );
}

/**
 * Modifie un schéma en conservant son code et son pays d’origine.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries de schémas.
 * @returns Mutation recevant `{ code, body }` et renvoyant le schéma modifié.
 * @throws Erreurs API propagées, notamment 400, 401, 403 ou 404.
 */
export function useUpdateIdentifierScheme(
  callbacks: ReferenceMutationCallbacks<IdentifierSchemeResponse> = {},
): UseMutationResult<
  IdentifierSchemeResponse,
  Error,
  { code: string; body: UpdateIdentifierSchemeRequest }
> {
  return useReferenceMutation(
    ({ code, body }) => referenceApi.identifierSchemes.update(code, body),
    [referenceKeys.identifierSchemes.all()],
    callbacks,
  );
}

/**
 * Supprime définitivement un schéma; réponse HTTP 204 sans corps.
 *
 * @param callbacks Callbacks facultatifs; le succès invalide toutes les queries de schémas.
 * @returns Mutation recevant le code technique et résolvant à `void`.
 * @throws Erreurs API propagées, notamment 401, 403, 404 ou 409 si le schéma est référencé.
 */
export function useDeleteIdentifierScheme(
  callbacks: ReferenceMutationCallbacks<void> = {},
): UseMutationResult<void, Error, string> {
  return useReferenceMutation(
    (code) => referenceApi.identifierSchemes.delete(code),
    [referenceKeys.identifierSchemes.all()],
    callbacks,
  );
}

// ════════════════════════════════════════════════════════════════════════════
// TAUX DE CHANGE — QUERIES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page de taux, filtrée par devise, plage de dates et source.
 *
 * @param query Filtres de taux et pagination keyset; `{}` charge la première page.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<ExchangeRatesControllerListResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 400 si la plage est invalide,
 *   401 si la session est absente.
 */
export function useExchangeRates(
  query: ExchangeRatesControllerListQuery = {},
  options: ReferenceQueryOptions<ExchangeRatesControllerListResponse> = {},
): UseQueryResult<ExchangeRatesControllerListResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.exchangeRates.list({ ...query }),
    queryFn: () => referenceApi.exchangeRates.list(query),
  });
}

/**
 * Load one immutable exchange-rate record by its UUID.
 *
 * @param id Rate UUID from the reference list.
 * @param options TanStack Query options.
 * @returns Query with the rate record or an explicit API error.
 */
export function useExchangeRateById(
  id: string,
  options: ReferenceQueryOptions<ExchangeRateResponse> = {},
): UseQueryResult<ExchangeRateResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.exchangeRates.detail(id),
    queryFn: () => referenceApi.exchangeRates.getById(id),
  });
}

/**
 * Charge le dernier taux connu pour une paire et une date de référence.
 *
 * L’API choisit le taux dont la date est la plus récente mais inférieure
 * ou égale à la date demandée. Utiliser `enabled` pour attendre que les
 * deux codes soient sélectionnés.
 *
 * @param query Paire `base`/`quote`, plus `date` ISO facultative.
 * @param options Options TanStack Query.
 * @returns `UseQueryResult<ExchangeRatesControllerGetRateResponse>`.
 * @throws L’erreur API reste exposée dans `result.error`; 400 pour une query invalide,
 *   401 sans session, 404 si aucun taux n’existe.
 */
export function useExchangeRate(
  query: ExchangeRatesControllerGetRateQuery,
  options: ReferenceQueryOptions<ExchangeRatesControllerGetRateResponse> = {},
): UseQueryResult<ExchangeRatesControllerGetRateResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.exchangeRates.rate(query.base, query.quote, query.date),
    queryFn: () => referenceApi.exchangeRates.getRate(query),
  });
}

/**
 * Charge les paires convertibles à une date donnée, y compris les paires
 * composables via le pivot EUR du backend.
 */
export function useExchangeRatePairs(
  query: ExchangeRatesControllerListAvailablePairsQuery = {},
  options: ReferenceQueryOptions<ExchangeRatesControllerListAvailablePairsResponse> = {},
): UseQueryResult<ExchangeRatesControllerListAvailablePairsResponse> {
  return useQuery({
    ...options,
    queryKey: referenceKeys.exchangeRates.pairs(query.date),
    queryFn: () => referenceApi.exchangeRates.listAvailablePairs(query),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// TAUX DE CHANGE — MUTATION DE CONVERSION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Convertit un montant entre deux devises.
 *
 * ⚠️ Cette mutation ne persiste aucune donnée; elle ne déclenche donc pas
 *    d’invalidation. Les montants reçus/sérialisés suivent le contrat
 *    OpenAPI, et les erreurs d’abonnement FX doivent être traitées par
 *    le composant appelant.
 *
 * @param callbacks Callbacks facultatifs pour afficher résultat ou erreur.
 * @returns Mutation recevant `ConvertAmountRequest` et renvoyant `ConvertAmountResponse`.
 * @throws Erreurs API propagées, notamment 400, 401, 403 (capacité FX) et 404.
 *
 * @example
 *   ```tsx
 *   const convert = useConvertAmount();
 *   convert.mutate({ from: 'EUR', to: 'XAF', amount: 10 });
 *   ```
 */
export function useConvertAmount(
  callbacks: ReferenceMutationCallbacks<ConvertAmountResponse> = {},
): UseMutationResult<ConvertAmountResponse, Error, ConvertAmountRequest> {
  return useReferenceMutation((body) => referenceApi.exchangeRates.convert(body), [], callbacks);
}
