'use client';

/**
 * Hooks TanStack Query de la feature Treasury.
 *
 * Cette façade expose une query pour chaque lecture HTTP et une mutation pour
 * chaque action métier de `../api/index.ts`. Les identifiants de cache sont
 * centralisés dans `treasuryKeys`; les composants ne construisent donc pas de
 * clés concurrentes et ne doivent pas appeler le client HTTP directement.
 *
 * Conventions :
 * - les listes prennent les paramètres OpenAPI complets, curseur inclus;
 * - les détails désactivent leur requête tant qu'un identifiant n'est pas
 *   disponible;
 * - les erreurs de l'API restent dans le résultat TanStack Query (aucune
 *   valeur de repli ni capture silencieuse n'est introduite);
 * - les mutations n'invalident que les ressources affectées par leur
 *   transition, en incluant les soldes après un changement de mouvement;
 * - les IDs bigint de ligne restent des chaînes.
 *
 * Invalidation métier :
 * - création/modification/clôture d'un compte : comptes et soldes;
 * - création/rapprochement/ignorance/réouverture d'un mouvement : mouvements,
 *   soldes et détails de compte;
 * - parsing : lots et lignes d'import;
 * - application d'un lot : lots, lignes, mouvements et soldes;
 * - annulation d'un lot : lots et lignes, sans invalider les mouvements.
 *
 * Dépendances :
 * - `@tanstack/react-query` pour les queries, mutations et invalidations;
 * - `@workspace/contracts` pour les paramètres et réponses OpenAPI;
 * - `../api/index.ts` pour les appels HTTP typés;
 * - `@/lib/state/query-keys.ts` pour la hiérarchie des clés.
 *
 * Ressources DB : aucune connexion directe depuis le navigateur.
 * Outil : TanStack Query et TypeScript.
 *
 * @module features/treasury/hooks
 */
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from '@tanstack/react-query';
import type {
  AccountTransactionsControllerCreateBody,
  AccountTransactionsControllerCreateResponse,
  AccountTransactionsControllerGetResponse,
  AccountTransactionsControllerIgnoreResponse,
  AccountTransactionsControllerListQuery,
  AccountTransactionsControllerListResponse,
  AccountTransactionsControllerMatchBody,
  AccountTransactionsControllerMatchResponse,
  AccountTransactionsControllerReopenResponse,
  AccountTransactionsControllerSuggestMatchesResponse,
  FinancialAccountsControllerCloseResponse,
  FinancialAccountsControllerCreateBody,
  FinancialAccountsControllerCreateResponse,
  FinancialAccountsControllerGetResponse,
  FinancialAccountsControllerListQuery,
  FinancialAccountsControllerListResponse,
  FinancialAccountsControllerUpdateBody,
  FinancialAccountsControllerUpdateResponse,
  ImportBatchesControllerApplyBody,
  ImportBatchesControllerApplyResponse,
  ImportBatchesControllerCancelResponse,
  ImportBatchesControllerGetResponse,
  ImportBatchesControllerListQuery,
  ImportBatchesControllerListResponse,
  ImportRowsControllerGetResponse,
  ImportRowsControllerListQuery,
  ImportRowsControllerListResponse,
  StatementImportControllerExecuteBody,
  StatementImportControllerExecuteResponse,
  TreasuryBalanceControllerGetBalancesQuery,
  TreasuryBalanceControllerGetBalancesResponse,
} from '@workspace/contracts';

import { treasuryApi, type TreasuryMutationOptions } from '../api';
import { treasuryKeys } from '@/lib/state/query-keys';

/**
 * Options publiques des queries Treasury.
 *
 * `queryKey` et `queryFn` sont retirées afin que chaque hook conserve la clé
 * canonique et le contrat réseau associés à sa ressource.
 */
type TreasuryQueryOptions<TData> = Omit<UseQueryOptions<TData, Error>, 'queryKey' | 'queryFn'>;

/**
 * Exécute une mutation et invalide les préfixes des caches affectés.
 *
 * L'erreur HTTP est laissée à TanStack Query et reste accessible dans le
 * `UseMutationResult` retourné. L'invalidation n'est déclenchée qu'après le
 * succès de la mutation; elle ne transforme pas un échec réseau en succès.
 *
 * @param mutationFn Fonction HTTP typée par ses variables et sa réponse.
 * @param invalidationKeys Préfixes des ressources qui peuvent avoir changé.
 * @returns Mutation TanStack Query avec l'état et les données de réponse.
 */
function useTreasuryMutation<TData, TVariables>(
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

/**
 * Identifiant bigint d'une ligne d'import, transmis sans conversion numérique.
 */
export type TreasuryImportRowId = string;

/** Variables de mutation qui portent un corps OpenAPI et une clé optionnelle. */
export interface TreasuryBodyMutation<TBody> extends TreasuryMutationOptions {
  /** Corps validé par le contrat OpenAPI de l'opération. */
  body: TBody;
}

/** Variables des mutations ciblant une ressource par identifiant. */
export interface TreasuryIdMutation extends TreasuryMutationOptions {
  /** UUID ou identifiant de ressource encodé dans le chemin API. */
  id: string;
}

/** Variables des mutations ciblant un ID et envoyant un corps OpenAPI. */
export interface TreasuryIdBodyMutation<TBody> extends TreasuryIdMutation {
  /** Corps validé par le contrat OpenAPI de l'opération. */
  body: TBody;
}

// ════════════════════════════════════════════════════════════════════════════
// Comptes financiers et soldes
// ════════════════════════════════════════════════════════════════════════════

type FinancialAccountListOptions = TreasuryQueryOptions<FinancialAccountsControllerListResponse>;
type FinancialAccountDetailOptions = TreasuryQueryOptions<FinancialAccountsControllerGetResponse>;
type TreasuryBalanceOptions = TreasuryQueryOptions<TreasuryBalanceControllerGetBalancesResponse>;

/**
 * Charge une page de comptes financiers avec les filtres OpenAPI.
 *
 * Le curseur fourni fait partie de la clé : chaque page est mise en cache
 * séparément et la mutation d'un compte invalide toutes les pages via le
 * préfixe `treasuryKeys.accounts.all()`.
 *
 * @param query Filtres obligatoires du contrat, dont `includeClosed`.
 * @param options Options Query additionnelles sans clé ni fonction réseau.
 * @returns Résultat Query et page de comptes de l'organisation active.
 */
export function useFinancialAccounts(
  query: FinancialAccountsControllerListQuery,
  options: FinancialAccountListOptions = {},
): UseQueryResult<FinancialAccountsControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.accounts.list({ ...query }),
    queryFn: () => treasuryApi.financialAccounts.list(query),
  });
}

/**
 * Charge le détail et le solde d'un compte financier.
 *
 * La requête reste suspendue lorsque `id` est vide ou que `enabled` est faux.
 *
 * @param id UUID du compte, ou chaîne vide avant sélection.
 * @param options Options Query additionnelles; `enabled` reste combiné à l'ID.
 * @returns Résultat Query et projection détaillée du compte.
 */
export function useFinancialAccount(
  id: string,
  options: FinancialAccountDetailOptions = {},
): UseQueryResult<FinancialAccountsControllerGetResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.accounts.detail(id),
    queryFn: () => treasuryApi.financialAccounts.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Charge une page dédiée aux soldes et compteurs de rapprochement.
 *
 * Les paramètres sont identiques à ceux de la route des comptes; les données
 * sont rangées sous la racine `accounts` afin que toute mutation de compte ou
 * mouvement invalide également ces agrégats.
 *
 * @param query Filtres de nature, devise, comptes clos et pagination.
 * @param options Options Query additionnelles sans clé ni fonction réseau.
 * @returns Résultat Query et enveloppe paginée des soldes.
 */
export function useTreasuryBalances(
  query: TreasuryBalanceControllerGetBalancesQuery,
  options: TreasuryBalanceOptions = {},
): UseQueryResult<TreasuryBalanceControllerGetBalancesResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.accounts.balances({ ...query }),
    queryFn: () => treasuryApi.balances.list(query),
  });
}

/**
 * Crée un compte financier et rafraîchit listes, détails et soldes.
 *
 * @returns Mutation recevant les champs OpenAPI et une clé idempotente
 *   optionnelle, puis la réponse du compte créé.
 */
export function useCreateFinancialAccount(): UseMutationResult<
  FinancialAccountsControllerCreateResponse,
  Error,
  TreasuryBodyMutation<FinancialAccountsControllerCreateBody>
> {
  return useTreasuryMutation(
    ({ body, idempotencyKey }) => treasuryApi.financialAccounts.create(body, { idempotencyKey }),
    [treasuryKeys.accounts.all()],
  );
}

/**
 * Modifie les métadonnées d'un compte ouvert et invalide les caches de comptes.
 *
 * @returns Mutation recevant l'UUID, le patch OpenAPI et une clé d'idempotence
 *   facultative.
 */
export function useUpdateFinancialAccount(): UseMutationResult<
  FinancialAccountsControllerUpdateResponse,
  Error,
  TreasuryIdBodyMutation<FinancialAccountsControllerUpdateBody>
> {
  return useTreasuryMutation(
    ({ id, body, idempotencyKey }) =>
      treasuryApi.financialAccounts.update(id, body, { idempotencyKey }),
    [treasuryKeys.accounts.all()],
  );
}

/**
 * Clôture un compte et rafraîchit ses listes, son détail et ses soldes.
 *
 * @returns Mutation recevant l'UUID et une clé idempotente facultative.
 */
export function useCloseFinancialAccount(): UseMutationResult<
  FinancialAccountsControllerCloseResponse,
  Error,
  TreasuryIdMutation
> {
  return useTreasuryMutation(
    ({ id, idempotencyKey }) => treasuryApi.financialAccounts.close(id, { idempotencyKey }),
    [treasuryKeys.accounts.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Mouvements et rapprochement
// ════════════════════════════════════════════════════════════════════════════

type AccountTransactionListOptions =
  TreasuryQueryOptions<AccountTransactionsControllerListResponse>;
type AccountTransactionDetailOptions =
  TreasuryQueryOptions<AccountTransactionsControllerGetResponse>;

/**
 * Charge une page de mouvements avec les filtres et le curseur OpenAPI.
 *
 * @param query Filtres de compte, statut, dates et pagination.
 * @param options Options Query additionnelles sans clé ni fonction réseau.
 * @returns Résultat Query et page des mouvements.
 */
export function useAccountTransactions(
  query: AccountTransactionsControllerListQuery = {},
  options: AccountTransactionListOptions = {},
): UseQueryResult<AccountTransactionsControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.transactions.list({ ...query }),
    queryFn: () => treasuryApi.accountTransactions.list(query),
  });
}

/**
 * Charge un mouvement par UUID.
 *
 * @param id UUID du mouvement, ou chaîne vide avant sélection.
 * @param options Options Query additionnelles; l'ID vide désactive la query.
 * @returns Résultat Query et projection détaillée du mouvement.
 */
export function useAccountTransaction(
  id: string,
  options: AccountTransactionDetailOptions = {},
): UseQueryResult<AccountTransactionsControllerGetResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.transactions.detail(id),
    queryFn: () => treasuryApi.accountTransactions.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Crée un mouvement manuel et rafraîchit les mouvements et soldes concernés.
 *
 * @returns Mutation recevant le corps OpenAPI et une clé idempotente
 *   facultative.
 */
export function useCreateAccountTransaction(): UseMutationResult<
  AccountTransactionsControllerCreateResponse,
  Error,
  TreasuryBodyMutation<AccountTransactionsControllerCreateBody>
> {
  return useTreasuryMutation(
    ({ body, idempotencyKey }) => treasuryApi.accountTransactions.create(body, { idempotencyKey }),
    [treasuryKeys.transactions.all(), treasuryKeys.accounts.all()],
  );
}

/**
 * Demande des suggestions de rapprochement sans modifier le mouvement.
 *
 * Le résultat est porté par l'état de la mutation déclenchée par l'utilisateur;
 * aucune query de ressource n'est invalidée, puisque l'endpoint est consultatif.
 *
 * @returns Mutation recevant l'UUID du mouvement et une clé idempotente
 *   facultative.
 */
export function useSuggestTransactionMatches(): UseMutationResult<
  AccountTransactionsControllerSuggestMatchesResponse,
  Error,
  TreasuryIdMutation
> {
  return useTreasuryMutation(
    ({ id, idempotencyKey }) =>
      treasuryApi.accountTransactions.suggestMatches(id, { idempotencyKey }),
    [],
  );
}

/**
 * Confirme le lien d'un mouvement vers une écriture comptable.
 *
 * La confirmation peut modifier les compteurs non rapprochés et le solde
 * affiché; les deux ressources sont donc invalidées après succès.
 *
 * @returns Mutation recevant l'UUID du mouvement et le corps de rapprochement.
 */
export function useMatchAccountTransaction(): UseMutationResult<
  AccountTransactionsControllerMatchResponse,
  Error,
  TreasuryIdBodyMutation<AccountTransactionsControllerMatchBody>
> {
  return useTreasuryMutation(
    ({ id, body, idempotencyKey }) =>
      treasuryApi.accountTransactions.match(id, body, { idempotencyKey }),
    [treasuryKeys.transactions.all(), treasuryKeys.accounts.all()],
  );
}

/**
 * Ignore un mouvement en attente et rafraîchit les mouvements et soldes.
 *
 * @returns Mutation recevant l'UUID du mouvement et une clé idempotente
 *   facultative.
 */
export function useIgnoreAccountTransaction(): UseMutationResult<
  AccountTransactionsControllerIgnoreResponse,
  Error,
  TreasuryIdMutation
> {
  return useTreasuryMutation(
    ({ id, idempotencyKey }) => treasuryApi.accountTransactions.ignore(id, { idempotencyKey }),
    [treasuryKeys.transactions.all(), treasuryKeys.accounts.all()],
  );
}

/**
 * Rouvre un mouvement rapproché ou ignoré et rafraîchit ses agrégats.
 *
 * @returns Mutation recevant l'UUID du mouvement et une clé idempotente
 *   facultative.
 */
export function useReopenAccountTransaction(): UseMutationResult<
  AccountTransactionsControllerReopenResponse,
  Error,
  TreasuryIdMutation
> {
  return useTreasuryMutation(
    ({ id, idempotencyKey }) => treasuryApi.accountTransactions.reopen(id, { idempotencyKey }),
    [treasuryKeys.transactions.all(), treasuryKeys.accounts.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Import de relevés, lots et lignes
// ════════════════════════════════════════════════════════════════════════════

type ImportBatchListOptions = TreasuryQueryOptions<ImportBatchesControllerListResponse>;
type ImportBatchDetailOptions = TreasuryQueryOptions<ImportBatchesControllerGetResponse>;
type ImportRowsListOptions = TreasuryQueryOptions<ImportRowsControllerListResponse>;
type ImportRowDetailOptions = TreasuryQueryOptions<ImportRowsControllerGetResponse>;

/**
 * Soumet un relevé bancaire et crée son lot de propositions à vérifier.
 *
 * La réussite n'implique pas que les mouvements soient créés; cela ne survient
 * qu'après l'appel distinct `useApplyImportBatch`.
 *
 * @returns Mutation recevant le corps OpenAPI et une clé idempotente
 *   facultative.
 */
export function useImportStatement(): UseMutationResult<
  StatementImportControllerExecuteResponse,
  Error,
  TreasuryBodyMutation<StatementImportControllerExecuteBody>
> {
  return useTreasuryMutation(
    ({ body, idempotencyKey }) => treasuryApi.statementImports.create(body, { idempotencyKey }),
    [treasuryKeys.importBatches.all(), treasuryKeys.importRows.all()],
  );
}

/**
 * Charge une page de lots filtrée par type, statut et curseur.
 *
 * @param query Paramètres de liste OpenAPI.
 * @param options Options Query additionnelles sans clé ni fonction réseau.
 * @returns Résultat Query et page de lots.
 */
export function useImportBatches(
  query: ImportBatchesControllerListQuery = {},
  options: ImportBatchListOptions = {},
): UseQueryResult<ImportBatchesControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.importBatches.list({ ...query }),
    queryFn: () => treasuryApi.importBatches.list(query),
  });
}

/**
 * Charge un lot et ses compteurs de traitement.
 *
 * @param id UUID du lot, ou chaîne vide avant sélection.
 * @param options Options Query additionnelles; l'ID vide désactive la query.
 * @returns Résultat Query et projection du lot.
 */
export function useImportBatch(
  id: string,
  options: ImportBatchDetailOptions = {},
): UseQueryResult<ImportBatchesControllerGetResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.importBatches.detail(id),
    queryFn: () => treasuryApi.importBatches.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}

/**
 * Applique atomiquement les propositions sélectionnées d'un lot.
 *
 * Cette action crée les mouvements Treasury côté serveur; elle invalide donc
 * les lots, lignes, mouvements et comptes/soldes concernés.
 *
 * @returns Mutation recevant l'UUID du lot, les IDs bigint décimaux et une
 *   clé idempotente facultative.
 */
export function useApplyImportBatch(): UseMutationResult<
  ImportBatchesControllerApplyResponse,
  Error,
  TreasuryIdBodyMutation<ImportBatchesControllerApplyBody>
> {
  return useTreasuryMutation(
    ({ id, body, idempotencyKey }) => treasuryApi.importBatches.apply(id, body, { idempotencyKey }),
    [
      treasuryKeys.importBatches.all(),
      treasuryKeys.importRows.all(),
      treasuryKeys.transactions.all(),
      treasuryKeys.accounts.all(),
    ],
  );
}

/**
 * Annule un lot non appliqué et rafraîchit ses lots et propositions.
 *
 * Les mouvements et soldes ne sont pas invalidés : l'annulation ne crée
 * aucun mouvement de trésorerie.
 *
 * @returns Mutation recevant l'UUID du lot et une clé idempotente facultative.
 */
export function useCancelImportBatch(): UseMutationResult<
  ImportBatchesControllerCancelResponse,
  Error,
  TreasuryIdMutation
> {
  return useTreasuryMutation(
    ({ id, idempotencyKey }) => treasuryApi.importBatches.cancel(id, { idempotencyKey }),
    [treasuryKeys.importBatches.all(), treasuryKeys.importRows.all()],
  );
}

/**
 * Charge les propositions d'un lot donné avec pagination keyset.
 *
 * `batchId` figure à la fois dans la query HTTP et dans la clé de cache afin
 * qu'une page ne puisse être réutilisée pour un autre lot.
 *
 * @param query UUID parent requis, filtre d'état éventuel et pagination.
 * @param options Options Query additionnelles sans clé ni fonction réseau.
 * @returns Résultat Query et page de lignes d'import.
 */
export function useImportRows(
  query: ImportRowsControllerListQuery,
  options: ImportRowsListOptions = {},
): UseQueryResult<ImportRowsControllerListResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.importRows.forBatch(query.batchId, { ...query }),
    queryFn: () => treasuryApi.importRows.list(query),
  });
}

/**
 * Charge une ligne d'import par identifiant bigint décimal.
 *
 * L'ID est traité comme une chaîne de bout en bout pour préserver les valeurs
 * au-delà de la précision entière exacte de JavaScript.
 *
 * @param id Identifiant bigint positif, ou chaîne vide avant sélection.
 * @param options Options Query additionnelles; l'ID vide désactive la query.
 * @returns Résultat Query et projection détaillée de la proposition.
 */
export function useImportRow(
  id: TreasuryImportRowId,
  options: ImportRowDetailOptions = {},
): UseQueryResult<ImportRowsControllerGetResponse, Error> {
  return useQuery({
    ...options,
    queryKey: treasuryKeys.importRows.detail(id),
    queryFn: () => treasuryApi.importRows.getById(id),
    enabled: Boolean(id) && (options.enabled ?? true),
  });
}
