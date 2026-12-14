'use client';

/**
 * Hooks TanStack Query de l'ensemble de la feature Tax.
 *
 * Chaque lecture possède une clé canonique de `taxKeys`; les mutations qui
 * écrivent invalident leurs ressources affectées uniquement après succès.
 * L'exécution ponctuelle d'un scénario est en lecture seule et ne déclenche
 * donc aucune invalidation.
 * Les erreurs HTTP restent dans les résultats TanStack Query et ne sont ni
 * avalées ni converties en données de repli.
 *
 * Portée du cache et du réseau :
 * - les hooks organisationnels prennent l'UUID du tenant pour partitionner le
 *   cache quand l'utilisateur change d'organisation, mais ne le transmettent
 *   jamais à l'API;
 * - les hooks plateforme ont des clés de cache distinctes des hooks tenant;
 * - seul le filtre plateforme des obligations envoie éventuellement
 *   `organizationId`, sous forme de query param documenté par le backend.
 *
 * Dépendances :
 * - `@tanstack/react-query` pour les états de lecture, mutations et caches;
 * - `../api` pour les appels HTTP centralisés;
 * - `@workspace/contracts` pour les types de requête, body et réponse OpenAPI;
 * - `@/lib/state/query-keys` pour les préfixes partagés de cache.
 *
 * Ressources DB : aucune connexion directe depuis le navigateur.
 * API : `/v1/tax/*` et `/v1/platform/tax/*`.
 *
 * @module features/tax/hooks
 */
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';

import { taxKeys } from '@/lib/state/query-keys';

import { taxApi, type TaxMutationOptions } from '../api';
import type {
  ObligationsControllerFindByIdResponse,
  ObligationsControllerListQuery,
  ObligationsControllerListResponse,
  ObligationTypesControllerFindByIdResponse,
  ObligationTypesControllerListQuery,
  ObligationTypesControllerListResponse,
  PlatformObligationTypesControllerCreateBody,
  PlatformObligationTypesControllerFindByIdResponse,
  PlatformObligationTypesControllerListQuery,
  PlatformObligationTypesControllerListResponse,
  TaxObligationTypeResponse,
  PlatformObligationTypesControllerUpdateBody,
  PlatformOrganizationObligationsControllerFindByIdQuery,
  PlatformOrganizationObligationsControllerFindByIdResponse,
  PlatformOrganizationObligationsControllerListQuery,
  PlatformOrganizationObligationsControllerListResponse,
  PlatformRegimesControllerCreateBody,
  PlatformRegimesControllerFindByIdResponse,
  PlatformRegimesControllerListQuery,
  PlatformRegimesControllerListResponse,
  PlatformRegimesControllerUpdateBody,
  PlatformRulesControllerCreateBody,
  PlatformRulesControllerFindByIdResponse,
  PlatformRulesControllerListQuery,
  PlatformRulesControllerListResponse,
  PlatformRulesControllerUpdateBody,
  PlatformRuleSetsControllerCreateBody,
  PlatformRuleSetsControllerFindByIdResponse,
  PlatformRuleSetsControllerListQuery,
  PlatformRuleSetsControllerListResponse,
  RuleResponse,
  RuleSetResponse,
  PlatformRuleSetsControllerPublishResponse,
  PlatformRuleSetsControllerUpdateBody,
  PlatformRuleTestCasesControllerCreateBody,
  PlatformRuleTestCasesControllerFindByIdResponse,
  PlatformRuleTestCasesControllerListQuery,
  PlatformRuleTestCasesControllerListResponse,
  PlatformRuleTestCasesControllerPreviewBody,
  PlatformRuleTestCasesControllerPreviewResponse,
  PlatformRuleTestCasesControllerUpdateBody,
  RegimeAssignmentsControllerCreateBody,
  RegimeAssignmentsControllerFindByIdResponse,
  RegimeAssignmentsControllerListQuery,
  RegimeAssignmentsControllerListResponse,
  RegimesControllerFindByIdResponse,
  RegimesControllerListOptionsQuery,
  RegimesControllerListOptionsResponse,
  RegimesControllerListQuery,
  RegimesControllerListResponse,
  TaxCalculationEntriesControllerFindByIdResponse,
  TaxCalculationEntriesControllerListQuery,
  TaxCalculationEntriesControllerListResponse,
  TaxCalculationsControllerCalculateBody,
  TaxCalculationsControllerFindByIdResponse,
  TaxCalculationsControllerListQuery,
  TaxCalculationsControllerListResponse,
} from '@workspace/contracts';

/**
 * Options applicatives d'une query Tax.
 *
 * La clé et la fonction réseau sont toujours fournies par le hook afin que
 * les composants ne puissent pas créer de clés concurrentes ou remplacer le
 * contrat de l'API.
 */
type TaxQueryOptions<TData> = Omit<UseQueryOptions<TData, Error>, 'queryKey' | 'queryFn'>;

/** Variables de mutation portant un body de DTO et une clé d'idempotence. */
export interface TaxBodyMutation<TBody> extends TaxMutationOptions {
  /** Corps validé par le schéma du contrôleur concerné. */
  body: TBody;
}

/** Variables des mutations ciblant une ressource par UUID. */
export interface TaxIdMutation extends TaxMutationOptions {
  /** UUID de la ressource ciblée dans le chemin API. */
  id: string;
}

/** Variables des mutations qui ciblent une ressource et envoient un body. */
export interface TaxIdBodyMutation<TBody> extends TaxIdMutation {
  /** Corps partiel ou complet du contrôleur ciblé. */
  body: TBody;
}

/**
 * Crée une mutation HTTP et invalide les préfixes de cache affectés au succès.
 *
 * @param mutationFn Appel API typé par ses variables et sa réponse.
 * @param invalidationKeys Préfixes des ressources potentiellement modifiées.
 * @returns Le résultat TanStack Query avec erreurs réseau conservées.
 */
function useTaxMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  invalidationKeys: readonly (readonly unknown[])[],
): UseMutationResult<TData, Error, TVariables> {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: async () => {
      await Promise.all(
        invalidationKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
  });
}

/** Options des queries de listes du catalogue d'obligations. */
type ObligationTypesPageOptions = TaxQueryOptions<PlatformObligationTypesControllerListResponse>;
/** Options de liste des types applicables à l'organisation active. */
type OrganizationObligationTypesPageOptions =
  TaxQueryOptions<ObligationTypesControllerListResponse>;
/** Options des queries de détail d'un type d'obligation. */
type ObligationTypeOptions = TaxQueryOptions<PlatformObligationTypesControllerFindByIdResponse>;
/** Options du détail organisationnel d'un type d'obligation. */
type OrganizationObligationTypeOptions = TaxQueryOptions<ObligationTypesControllerFindByIdResponse>;
/** Options des queries de page Tax générique. */
type TaxPageOptions<TResponse> = TaxQueryOptions<TResponse>;
/** Options des queries de détail d'une ressource Tax. */
type TaxDetailOptions<TResponse> = TaxQueryOptions<TResponse>;

interface CursorPage<T> {
  items: T[];
  nextCursor?: string | null;
}

/** Agrège les pages keyset sans masquer les erreurs ni imposer de plafond. */
async function fetchAllTaxPages<T>(
  fetchPage: (cursor?: string) => Promise<CursorPage<T>>,
): Promise<T[]> {
  const items: T[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;

  do {
    const page = await fetchPage(cursor);
    items.push(...page.items);
    cursor = page.nextCursor ?? undefined;
    if (cursor && seenCursors.has(cursor)) {
      throw new Error('Tax catalog pagination returned a repeated cursor.');
    }
    if (cursor) seenCursors.add(cursor);
  } while (cursor);

  return items;
}

// ════════════════════════════════════════════════════════════════════════════
// Types d'obligations — catalogue plateforme et sélection organisationnelle
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge une page du catalogue plateforme des types d'obligations.
 *
 * @param query Filtres d'activation, pays, périodicité, texte et pagination.
 * @param options Options Query additionnelles sans clé ni fonction réseau.
 * @returns Résultat Query et page complète du catalogue global.
 */
export function useTaxObligationTypes(
  query: PlatformObligationTypesControllerListQuery = {},
  options: ObligationTypesPageOptions = {},
): UseQueryResult<PlatformObligationTypesControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligationTypes.list({ ...query }),
    queryFn: () => taxApi.obligationTypes.listPlatform(query),
  });
}

/**
 * Charge toutes les pages du catalogue plateforme des types d'obligations.
 *
 * Le cache reste sous la clé racine des types et est donc invalidé par leurs
 * mutations. Les filtres sont stables; le curseur réservé distingue cette
 * agrégation des queries qui ne chargent qu'une page.
 */
export function useAllTaxObligationTypes(
  query: Omit<PlatformObligationTypesControllerListQuery, 'cursor' | 'limit'> = {},
  options: TaxQueryOptions<TaxObligationTypeResponse[]> = {},
): UseQueryResult<TaxObligationTypeResponse[], Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligationTypes.list({
      ...query,
      limit: 200,
      cursor: '__all_pages__',
    }),
    queryFn: () =>
      fetchAllTaxPages((cursor) =>
        taxApi.obligationTypes.listPlatform({
          ...query,
          limit: 200,
          ...(cursor ? { cursor } : {}),
        }),
      ),
  });
}

/**
 * Charge un type par UUID dans la vue plateforme.
 *
 * @param id UUID du type; la query reste inactive tant qu'il est vide.
 * @param options Options Query additionnelles; `enabled` est combiné à l'ID.
 * @returns Résultat Query et entrée globale demandée.
 */
export function useTaxObligationType(
  id: string,
  options: ObligationTypeOptions = {},
): UseQueryResult<PlatformObligationTypesControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligationTypes.detail(id),
    queryFn: () => taxApi.obligationTypes.getPlatformById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Charge les types applicables au tenant courant de la session.
 *
 * `organizationId` isole seulement le cache lors d'un changement de tenant;
 * le réseau n'envoie ni cet UUID ni le pays à déterminer.
 *
 * @param organizationId UUID du tenant pour la partition du cache.
 * @param query Recherche textuelle et pagination keyset.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et page des types sélectionnables.
 */
export function useOrganizationTaxObligationTypes(
  organizationId: string,
  query: ObligationTypesControllerListQuery = {},
  options: OrganizationObligationTypesPageOptions = {},
): UseQueryResult<ObligationTypesControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligationTypes.organizationList(organizationId, { ...query }),
    queryFn: () => taxApi.obligationTypes.listForOrganization(query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge un type actif applicable à l'organisation de la session.
 *
 * @param organizationId UUID utilisé uniquement pour isoler le cache.
 * @param id UUID du type à charger.
 * @param options Options Query additionnelles combinées à la disponibilité
 *   des identifiants.
 * @returns Résultat Query et entrée applicable au tenant.
 */
export function useOrganizationTaxObligationType(
  organizationId: string,
  id: string,
  options: OrganizationObligationTypeOptions = {},
): UseQueryResult<ObligationTypesControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligationTypes.organizationDetail(organizationId, id),
    queryFn: () => taxApi.obligationTypes.getForOrganizationById(id),
    enabled: Boolean(organizationId && id) && (options.enabled ?? true),
  });
}

/** Crée un type global puis invalide les pages plateforme du catalogue. */
export function useCreateTaxObligationType() {
  return useTaxMutation(
    ({ body, idempotencyKey }: TaxBodyMutation<PlatformObligationTypesControllerCreateBody>) =>
      taxApi.obligationTypes.create(body, { idempotencyKey }),
    [taxKeys.obligationTypes.all()],
  );
}

/** Modifie un type global puis rafraîchit ses listes et son détail. */
export function useUpdateTaxObligationType() {
  return useTaxMutation(
    ({
      id,
      body,
      idempotencyKey,
    }: TaxIdBodyMutation<PlatformObligationTypesControllerUpdateBody>) =>
      taxApi.obligationTypes.update(id, body, { idempotencyKey }),
    [taxKeys.obligationTypes.all()],
  );
}

/** Supprime un type non référencé puis invalide les pages du catalogue. */
export function useDeleteTaxObligationType() {
  return useTaxMutation(
    ({ id, idempotencyKey }: TaxIdMutation) =>
      taxApi.obligationTypes.delete(id, { idempotencyKey }),
    [taxKeys.obligationTypes.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Régimes fiscaux — catalogue plateforme et références applicables au tenant
// ════════════════════════════════════════════════════════════════════════════

/** Charge une page filtrée du catalogue plateforme des régimes. */
export function useTaxRegimes(
  query: PlatformRegimesControllerListQuery = {},
  options: TaxPageOptions<PlatformRegimesControllerListResponse> = {},
): UseQueryResult<PlatformRegimesControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.regimes.list({ ...query }),
    queryFn: () => taxApi.regimes.listPlatform(query),
  });
}

/** Charge un régime par UUID dans le catalogue administrateur. */
export function useTaxRegime(
  id: string,
  options: TaxDetailOptions<PlatformRegimesControllerFindByIdResponse> = {},
): UseQueryResult<PlatformRegimesControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.regimes.detail(id),
    queryFn: () => taxApi.regimes.getPlatformById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Charge les régimes actifs proposés au tenant courant.
 *
 * @param organizationId UUID de cache uniquement; non transmis à l'API.
 * @param query Texte et paramètres de pagination.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et régimes applicables à l'organisation.
 */
export function useOrganizationTaxRegimes(
  organizationId: string,
  query: RegimesControllerListQuery = {},
  options: TaxPageOptions<RegimesControllerListResponse> = {},
): UseQueryResult<RegimesControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.regimes.organizationList(organizationId, { ...query }),
    queryFn: () => taxApi.regimes.listForOrganization(query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge un régime applicable au tenant courant à partir de son UUID. */
export function useOrganizationTaxRegime(
  organizationId: string,
  id: string,
  options: TaxDetailOptions<RegimesControllerFindByIdResponse> = {},
): UseQueryResult<RegimesControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.regimes.organizationDetail(organizationId, id),
    queryFn: () => taxApi.regimes.getForOrganizationById(id),
    enabled: Boolean(organizationId && id) && (options.enabled ?? true),
  });
}

/**
 * Charge les options compatibles pour les rattachements de l'onboarding.
 *
 * @param query Pays et type d'administration obligatoires.
 * @param options Options TanStack Query, dont `enabled`.
 * @returns Régimes actifs utilisables pour la sélection en cours.
 */
export function useTaxRegimeOptions(
  query: RegimesControllerListOptionsQuery,
  options: TaxPageOptions<RegimesControllerListOptionsResponse> = {},
): UseQueryResult<RegimesControllerListOptionsResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.regimes.options({ ...query }),
    queryFn: () => taxApi.regimes.listOptions(query),
    enabled: Boolean(query.countryCode) && (options.enabled ?? true),
  });
}

/** Crée un régime plateforme et invalide les vues plateforme et tenant. */
export function useCreateTaxRegime() {
  return useTaxMutation(
    ({ body, idempotencyKey }: TaxBodyMutation<PlatformRegimesControllerCreateBody>) =>
      taxApi.regimes.create(body, { idempotencyKey }),
    [taxKeys.regimes.all()],
  );
}

/** Modifie un régime puis actualise le catalogue et ses détails. */
export function useUpdateTaxRegime() {
  return useTaxMutation(
    ({ id, body, idempotencyKey }: TaxIdBodyMutation<PlatformRegimesControllerUpdateBody>) =>
      taxApi.regimes.update(id, body, { idempotencyKey }),
    [taxKeys.regimes.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Affectations de régime — historique et déclaration tenant
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge l'historique des affectations du tenant actif.
 *
 * @param organizationId UUID du tenant utilisé pour partitionner le cache,
 *   jamais ajouté au chemin ou à la query HTTP.
 * @param query Date effective, recherche et pagination.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et affectations triées par le backend.
 */
export function useTaxRegimeAssignments(
  organizationId: string,
  query: RegimeAssignmentsControllerListQuery = {},
  options: TaxPageOptions<RegimeAssignmentsControllerListResponse> = {},
): UseQueryResult<RegimeAssignmentsControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.regimeAssignments.list(organizationId, { ...query }),
    queryFn: () => taxApi.regimeAssignments.list(query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge une affectation uniquement dans le tenant courant. */
export function useTaxRegimeAssignment(
  organizationId: string,
  id: string,
  options: TaxDetailOptions<RegimeAssignmentsControllerFindByIdResponse> = {},
): UseQueryResult<RegimeAssignmentsControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.regimeAssignments.detail(organizationId, id),
    queryFn: () => taxApi.regimeAssignments.getById(id),
    enabled: Boolean(organizationId && id) && (options.enabled ?? true),
  });
}

/**
 * Déclare une nouvelle période d'affectation sans modifier les périodes passées.
 *
 * Le succès invalide l'historique du tenant et la vue de ses obligations,
 * susceptibles de refléter les règles applicables au régime déclaré.
 */
export function useCreateTaxRegimeAssignment() {
  return useTaxMutation(
    ({ body, idempotencyKey }: TaxBodyMutation<RegimeAssignmentsControllerCreateBody>) =>
      taxApi.regimeAssignments.create(body, { idempotencyKey }),
    [taxKeys.regimeAssignments.all(), taxKeys.obligations.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Jeux de règles, règles et scénarios de validation — administration plateforme
// ════════════════════════════════════════════════════════════════════════════

/** Charge une page des jeux versionnés filtrée par statut, pays ou code. */
export function useTaxRuleSets(
  query: PlatformRuleSetsControllerListQuery = {},
  options: TaxPageOptions<PlatformRuleSetsControllerListResponse> = {},
): UseQueryResult<PlatformRuleSetsControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.ruleSets.list({ ...query }),
    queryFn: () => taxApi.ruleSets.list(query),
  });
}

/**
 * Charge toutes les pages du catalogue de jeux avec les filtres demandés.
 *
 * Les règles de création utilisent cette lecture pour ne pas tronquer les
 * choix après la première page du catalogue.
 */
export function useAllTaxRuleSets(
  query: Omit<PlatformRuleSetsControllerListQuery, 'cursor' | 'limit'> = {},
  options: TaxPageOptions<RuleSetResponse[]> = {},
): UseQueryResult<RuleSetResponse[], Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.ruleSets.list({
      ...query,
      limit: 200,
      cursor: '__all_pages__',
    }),
    queryFn: () =>
      fetchAllTaxPages((cursor) =>
        taxApi.ruleSets.list({
          ...query,
          limit: 200,
          ...(cursor ? { cursor } : {}),
        }),
      ),
  });
}

/** Charge un jeu de règles par UUID, quel que soit son statut. */
export function useTaxRuleSet(
  id: string,
  options: TaxDetailOptions<PlatformRuleSetsControllerFindByIdResponse> = {},
): UseQueryResult<PlatformRuleSetsControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.ruleSets.detail(id),
    queryFn: () => taxApi.ruleSets.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/** Clés invalidées après une modification de métadonnées ou de cycle de vie. */
const RULE_SET_WORKFLOW_INVALIDATIONS = [
  taxKeys.ruleSets.all(),
  taxKeys.rules.all(),
  taxKeys.ruleTestCases.all(),
  taxKeys.obligations.all(),
] as const;

/** Crée un brouillon versionné dans le catalogue plateforme. */
export function useCreateTaxRuleSet() {
  return useTaxMutation(
    ({ body, idempotencyKey }: TaxBodyMutation<PlatformRuleSetsControllerCreateBody>) =>
      taxApi.ruleSets.create(body, { idempotencyKey }),
    RULE_SET_WORKFLOW_INVALIDATIONS,
  );
}

/** Modifie les métadonnées permises d'un jeu encore en brouillon. */
export function useUpdateTaxRuleSet() {
  return useTaxMutation(
    ({ id, body, idempotencyKey }: TaxIdBodyMutation<PlatformRuleSetsControllerUpdateBody>) =>
      taxApi.ruleSets.update(id, body, { idempotencyKey }),
    RULE_SET_WORKFLOW_INVALIDATIONS,
  );
}

/** Supprime un brouillon vide et actualise les ressources de validation liées. */
export function useDeleteTaxRuleSet() {
  return useTaxMutation(
    ({ id, idempotencyKey }: TaxIdMutation) => taxApi.ruleSets.delete(id, { idempotencyKey }),
    RULE_SET_WORKFLOW_INVALIDATIONS,
  );
}

/** Soumet un brouillon au contrôle indépendant des jeux de règles. */
export function useSubmitTaxRuleSetForValidation() {
  return useTaxMutation(
    ({ id, idempotencyKey }: TaxIdMutation) =>
      taxApi.ruleSets.submitForValidation(id, { idempotencyKey }),
    RULE_SET_WORKFLOW_INVALIDATIONS,
  );
}

/** Renvoie une soumission en brouillon pour permettre ses corrections. */
export function useReturnTaxRuleSetToDraft() {
  return useTaxMutation(
    ({ id, idempotencyKey }: TaxIdMutation) =>
      taxApi.ruleSets.returnToDraft(id, { idempotencyKey }),
    RULE_SET_WORKFLOW_INVALIDATIONS,
  );
}

/**
 * Lance les scénarios persistés et publie le jeu après validation complète.
 *
 * Le résultat conserve la synthèse `total/passed/failed`; les états de rejet
 * du moteur sont transmis comme erreurs Query, sans faux résultat réussi.
 */
export function usePublishTaxRuleSet() {
  return useTaxMutation<PlatformRuleSetsControllerPublishResponse, TaxIdMutation>(
    ({ id, idempotencyKey }) => taxApi.ruleSets.publish(id, { idempotencyKey }),
    RULE_SET_WORKFLOW_INVALIDATIONS,
  );
}

/** Retire une version validée tout en conservant son historique. */
export function useRetireTaxRuleSet() {
  return useTaxMutation(
    ({ id, idempotencyKey }: TaxIdMutation) => taxApi.ruleSets.retire(id, { idempotencyKey }),
    RULE_SET_WORKFLOW_INVALIDATIONS,
  );
}

/** Charge les règles plateforme selon le jeu, le type et le texte recherchés. */
export function useTaxRules(
  query: PlatformRulesControllerListQuery = {},
  options: TaxPageOptions<PlatformRulesControllerListResponse> = {},
): UseQueryResult<PlatformRulesControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.rules.list({ ...query }),
    queryFn: () => taxApi.rules.list(query),
  });
}

/**
 * Charge toutes les pages du catalogue plateforme des règles fiscales.
 *
 * Le curseur réservé sépare l’agrégation des requêtes d’une seule page tout
 * en conservant l’invalidation sous la même racine de cache.
 */
export function useAllTaxRules(
  query: Omit<PlatformRulesControllerListQuery, 'cursor' | 'limit'> = {},
  options: TaxQueryOptions<RuleResponse[]> = {},
): UseQueryResult<RuleResponse[], Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.rules.list({
      ...query,
      limit: 200,
      cursor: '__all_pages__',
    }),
    queryFn: () =>
      fetchAllTaxPages((cursor) =>
        taxApi.rules.list({
          ...query,
          limit: 200,
          ...(cursor ? { cursor } : {}),
        }),
      ),
  });
}

/** Charge la règle et ses expressions déclaratives par UUID. */
export function useTaxRule(
  id: string,
  options: TaxDetailOptions<PlatformRulesControllerFindByIdResponse> = {},
): UseQueryResult<PlatformRulesControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.rules.detail(id),
    queryFn: () => taxApi.rules.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/** Crée une règle dans un brouillon et rafraîchit les données de validation. */
export function useCreateTaxRule() {
  return useTaxMutation(
    ({ body, idempotencyKey }: TaxBodyMutation<PlatformRulesControllerCreateBody>) =>
      taxApi.rules.create(body, { idempotencyKey }),
    [taxKeys.rules.all(), taxKeys.ruleSets.all(), taxKeys.ruleTestCases.all()],
  );
}

/** Modifie une règle déclarative dans son jeu parent éditable. */
export function useUpdateTaxRule() {
  return useTaxMutation(
    ({ id, body, idempotencyKey }: TaxIdBodyMutation<PlatformRulesControllerUpdateBody>) =>
      taxApi.rules.update(id, body, { idempotencyKey }),
    [taxKeys.rules.all(), taxKeys.ruleSets.all(), taxKeys.ruleTestCases.all()],
  );
}

/** Supprime une règle selon les contraintes du jeu parent. */
export function useDeleteTaxRule() {
  return useTaxMutation(
    ({ id, idempotencyKey }: TaxIdMutation) => taxApi.rules.delete(id, { idempotencyKey }),
    [taxKeys.rules.all(), taxKeys.ruleSets.all(), taxKeys.ruleTestCases.all()],
  );
}

/** Charge les scénarios plateforme filtrés par jeu, règle ou nom. */
export function useTaxRuleTestCases(
  query: PlatformRuleTestCasesControllerListQuery = {},
  options: TaxPageOptions<PlatformRuleTestCasesControllerListResponse> = {},
): UseQueryResult<PlatformRuleTestCasesControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.ruleTestCases.list({ ...query }),
    queryFn: () => taxApi.ruleTestCases.list(query),
  });
}

/** Charge le détail d'un scénario persistant par UUID. */
export function useTaxRuleTestCase(
  id: string,
  options: TaxDetailOptions<PlatformRuleTestCasesControllerFindByIdResponse> = {},
): UseQueryResult<PlatformRuleTestCasesControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.ruleTestCases.detail(id),
    queryFn: () => taxApi.ruleTestCases.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/** Prévisualise les attendus calculés d'une règle brouillon sans les persister. */
export function usePreviewTaxRuleTestCase(
  ruleId: string,
  inputs: PlatformRuleTestCasesControllerPreviewBody['inputs'],
  options: TaxQueryOptions<PlatformRuleTestCasesControllerPreviewResponse> = {},
): UseQueryResult<PlatformRuleTestCasesControllerPreviewResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.ruleTestCases.preview(ruleId, inputs),
    queryFn: () => taxApi.ruleTestCases.preview({ ruleId, inputs }),
    enabled: Boolean(ruleId) && (options.enabled ?? true),
  });
}

/** Exécute un scénario persistant et retourne sa comparaison au résultat attendu. */
export function useRunTaxRuleTestCase() {
  return useMutation({
    mutationFn: ({ id, idempotencyKey }: TaxIdMutation) =>
      taxApi.ruleTestCases.runTest(id, { idempotencyKey }),
  });
}

/** Crée un scénario de test dans un brouillon modifiable. */
export function useCreateTaxRuleTestCase() {
  return useTaxMutation(
    ({ body, idempotencyKey }: TaxBodyMutation<PlatformRuleTestCasesControllerCreateBody>) =>
      taxApi.ruleTestCases.create(body, { idempotencyKey }),
    [taxKeys.ruleTestCases.all(), taxKeys.ruleSets.all()],
  );
}

/** Modifie les entrées ou attentes d'un scénario de validation. */
export function useUpdateTaxRuleTestCase() {
  return useTaxMutation(
    ({ id, body, idempotencyKey }: TaxIdBodyMutation<PlatformRuleTestCasesControllerUpdateBody>) =>
      taxApi.ruleTestCases.update(id, body, { idempotencyKey }),
    [taxKeys.ruleTestCases.all(), taxKeys.ruleSets.all()],
  );
}

/** Supprime un scénario si le jeu parent est encore éditable. */
export function useDeleteTaxRuleTestCase() {
  return useTaxMutation(
    ({ id, idempotencyKey }: TaxIdMutation) => taxApi.ruleTestCases.delete(id, { idempotencyKey }),
    [taxKeys.ruleTestCases.all(), taxKeys.ruleSets.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Obligations — vues tenant et vues administrateur
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge les obligations du tenant actif, filtrées par échéance et état.
 *
 * @param organizationId UUID du tenant pour isoler les données de cache; non
 *   transmis à l'API, qui applique le contexte de session.
 * @param query Filtres de statut, date, retard, année et pagination.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et page des obligations tenant.
 */
export function useOrganizationTaxObligations(
  organizationId: string,
  query: ObligationsControllerListQuery = {},
  options: TaxPageOptions<ObligationsControllerListResponse> = {},
): UseQueryResult<ObligationsControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligations.organizationList(organizationId, { ...query }),
    queryFn: () => taxApi.obligations.organization.list(query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/** Charge le détail d'une obligation du tenant, sans ID de tenant réseau. */
export function useOrganizationTaxObligation(
  organizationId: string,
  id: string,
  options: TaxDetailOptions<ObligationsControllerFindByIdResponse> = {},
): UseQueryResult<ObligationsControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligations.organizationDetail(organizationId, id),
    queryFn: () => taxApi.obligations.organization.getById(id),
    enabled: Boolean(organizationId && id) && (options.enabled ?? true),
  });
}

/** Charge une page de la vue plateforme des obligations de toutes les organisations. */
export function usePlatformTaxObligations(
  query: PlatformOrganizationObligationsControllerListQuery = {},
  options: TaxPageOptions<PlatformOrganizationObligationsControllerListResponse> = {},
): UseQueryResult<PlatformOrganizationObligationsControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligations.platformList({ ...query }),
    queryFn: () => taxApi.obligations.platform.list(query),
  });
}

/**
 * Charge le détail plateforme, avec option de filtre tenant en query string.
 *
 * @param id UUID de l'obligation.
 * @param query Filtre `organizationId` facultatif, jamais ajouté au chemin.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et projection plateforme.
 */
export function usePlatformTaxObligation(
  id: string,
  query: PlatformOrganizationObligationsControllerFindByIdQuery = {},
  options: TaxDetailOptions<PlatformOrganizationObligationsControllerFindByIdResponse> = {},
): UseQueryResult<PlatformOrganizationObligationsControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.obligations.platformDetail(id, { ...query }),
    queryFn: () => taxApi.obligations.platform.getById(id, query),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

// ════════════════════════════════════════════════════════════════════════════
// Calculs et preuves comptables — lectures et création d'instantanés
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge les calculs immuables filtrés par obligation dans le tenant actif.
 *
 * @param organizationId UUID du tenant utilisé uniquement pour partitionner
 *   le cache; l'API déduit le tenant de la session.
 * @param query Filtre d'obligation et pagination.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et page des calculs du tenant courant.
 */
export function useTaxCalculations(
  organizationId: string,
  query: TaxCalculationsControllerListQuery = {},
  options: TaxPageOptions<TaxCalculationsControllerListResponse> = {},
): UseQueryResult<TaxCalculationsControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.calculations.list(organizationId, { ...query }),
    queryFn: () => taxApi.calculations.list(query),
    enabled: Boolean(organizationId) && (options.enabled ?? true),
  });
}

/**
 * Charge un instantané de calcul fiscal par UUID dans le tenant actif.
 *
 * @param organizationId UUID du tenant utilisé uniquement pour partitionner
 *   le cache; l'API déduit le tenant de la session.
 * @param id UUID du calcul.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et instantané immuable du tenant courant.
 */
export function useTaxCalculation(
  organizationId: string,
  id: string,
  options: TaxDetailOptions<TaxCalculationsControllerFindByIdResponse> = {},
): UseQueryResult<TaxCalculationsControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.calculations.detail(organizationId, id),
    queryFn: () => taxApi.calculations.getById(id),
    enabled: Boolean(organizationId && id) && (options.enabled ?? true),
  });
}

/**
 * Déclenche un calcul et conserve le résultat append-only du backend.
 *
 * Le succès rafraîchit les listes/détails de calcul et les pièces associées.
 */
export function useCalculateTax() {
  return useTaxMutation(
    ({ body, idempotencyKey }: TaxBodyMutation<TaxCalculationsControllerCalculateBody>) =>
      taxApi.calculations.calculate(body, { idempotencyKey }),
    [taxKeys.calculations.all(), taxKeys.calculationEntries.all()],
  );
}

/**
 * Charge les preuves comptables conservées pour un calcul donné.
 *
 * @param organizationId UUID du tenant utilisé uniquement pour partitionner
 *   le cache; l'API déduit le tenant de la session.
 * @param calculationId UUID du calcul parent.
 * @param query Limite et curseur de la page.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et page des écritures utilisées comme preuves.
 */
export function useTaxCalculationEntries(
  organizationId: string,
  calculationId: string,
  query: TaxCalculationEntriesControllerListQuery = {},
  options: TaxPageOptions<TaxCalculationEntriesControllerListResponse> = {},
): UseQueryResult<TaxCalculationEntriesControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.calculationEntries.list(organizationId, calculationId, { ...query }),
    queryFn: () => taxApi.calculationEntries.list(calculationId, query),
    enabled: Boolean(organizationId && calculationId) && (options.enabled ?? true),
  });
}

/**
 * Charge une preuve comptable pour le calcul du tenant courant.
 *
 * @param organizationId UUID du tenant utilisé uniquement pour partitionner
 *   le cache; l'API déduit le tenant de la session.
 * @param calculationId UUID du calcul parent.
 * @param accountingEntryId UUID de l'écriture justificative.
 * @param options Options Query additionnelles.
 * @returns Résultat Query et montant conservé au moment du calcul.
 */
export function useTaxCalculationEntry(
  organizationId: string,
  calculationId: string,
  accountingEntryId: string,
  options: TaxDetailOptions<TaxCalculationEntriesControllerFindByIdResponse> = {},
): UseQueryResult<TaxCalculationEntriesControllerFindByIdResponse, Error> {
  return useQuery({
    ...options,
    queryKey: taxKeys.calculationEntries.detail(organizationId, calculationId, accountingEntryId),
    queryFn: () => taxApi.calculationEntries.getById(calculationId, accountingEntryId),
    enabled:
      Boolean(organizationId && calculationId && accountingEntryId) && (options.enabled ?? true),
  });
}
