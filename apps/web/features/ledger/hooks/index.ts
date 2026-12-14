'use client';

/**
 * Hooks TanStack Query de la feature Ledger.
 *
 * Le fichier est la façade client pour les ressources exposées par
 * `../api/index.ts` : il fournit les lectures avec des clés de cache
 * normalisées et les mutations avec les invalidations dépendantes du cycle
 * de vie comptable.
 *
 * Portées :
 *   - les hooks de comptes plateforme ciblent le référentiel global;
 *   - les autres hooks utilisent le contexte de grand livre de
 *     l'organisation active.
 *
 * Le bootstrap effectué à la sélection d'un plan reste atomique côté API.
 * Ces hooks ne créent donc ni journaux ni correspondances de catégories à la
 * main. De même, la génération de lignes lors de la validation d'une recette
 * ou d'une dépense appartient au use case interne Accounting, pas à une
 * mutation navigateur Ledger.
 *
 * Dépendances :
 *   - `@tanstack/react-query` pour les caches et mutations;
 *   - `@workspace/contracts` pour les query params et DTO;
 *   - `../api/index.ts` pour les appels HTTP;
 *   - `@/lib/state/query-keys.ts` pour les clés partagées.
 *
 * Effets de cache :
 *   - les écritures postées/extournées invalident écritures, lignes et balance;
 *   - la sélection d'un plan invalide les ressources créées par le bootstrap;
 *   - les mutations de comptes invalident aussi les correspondances qui
 *     affichent le libellé du compte associé.
 *
 * Ressources DB : aucune connexion directe; les accès sont délégués à l'API.
 * Outil : TanStack Query et TypeScript.
 *
 * @module features/ledger/hooks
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
  AccountingCategoryAccountsControllerListQuery,
  CreateJournalEntryRequest,
  CreateJournalRequest,
  CreateOrganizationLedgerAccountRequest,
  CreatePlatformLedgerAccountRequest,
  JournalEntriesControllerGetTrialBalanceQuery,
  JournalEntriesControllerListQuery,
  JournalLinesControllerListForEntryQuery,
  JournalLinesControllerListQuery,
  JournalsControllerListQuery,
  LedgerAccountsControllerListQuery,
  PlatformLedgerAccountsControllerListQuery,
  ReverseJournalEntryRequest,
  SetAccountingCategoryAccountRequest,
  UpdateJournalRequest,
  UpdateLedgerAccountRequest,
  UpdatePlatformLedgerAccountRequest,
} from '@workspace/contracts';

import { ledgerApi } from '../api';
import { accountingKeys } from '@/lib/state/query-keys';

/**
 * Options publiques d'une query Ledger.
 *
 * La clé et la fonction de lecture restent détenues par le hook afin que les
 * appels partagent toujours la clé canonique de la ressource.
 */
type LedgerQueryOptions<TData> = Omit<UseQueryOptions<TData, Error>, 'queryKey' | 'queryFn'>;

/**
 * Centralise les invalidations des mutations Ledger sans masquer les erreurs
 * de mutation : les exceptions restent disponibles dans le résultat
 * `UseMutationResult` et peuvent être affichées par l'appelant.
 *
 * @param mutationFn Fonction HTTP typée par les variables et la réponse.
 * @param invalidationKeys Préfixes de cache affectés par la mutation.
 * @returns Mutation TanStack Query typée.
 */
function useLedgerMutation<TData, TVariables>(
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

// ════════════════════════════════════════════════════════════════════════════
// Comptes du grand livre
// ════════════════════════════════════════════════════════════════════════════

type OrganizationLedgerAccountListOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.organization.list>>
>;
type OrganizationLedgerAccountOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.organization.getById>>
>;
type PlatformLedgerAccountListOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.platform.list>>
>;
type PlatformLedgerAccountOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.platform.getById>>
>;

/**
 * Liste les comptes globaux des plans comptables (plateforme).
 *
 * @param query Filtres plateforme, notamment le plan parent et la pagination.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Page des comptes globaux.
 */
export function usePlatformLedgerAccounts(
  query: PlatformLedgerAccountsControllerListQuery = {},
  options: PlatformLedgerAccountListOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.platform.list>>, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.platformLedgerAccounts.list({ ...query }),
    queryFn: () => ledgerApi.ledgerAccounts.platform.list(query),
  });
}

/**
 * Lit un compte global de plan par UUID (plateforme).
 *
 * @param id UUID du compte global.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Détail du compte global.
 */
export function usePlatformLedgerAccount(
  id: string,
  options: PlatformLedgerAccountOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.platform.getById>>, Error> {
  return useQuery({
    ...options,
    enabled: Boolean(id) && options.enabled !== false,
    queryKey: accountingKeys.platformLedgerAccounts.detail(id),
    queryFn: () => ledgerApi.ledgerAccounts.platform.getById(id),
  });
}

/**
 * Liste les comptes du plan et les sous-comptes de l'organisation active.
 *
 * Le résultat fusionné reflète les comptes système consultables et les comptes
 * auxiliaires modifiables propres au tenant.
 *
 * @param query Filtres et pagination organisationnels.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Page des comptes visibles dans le plan du tenant.
 */
export function useLedgerAccounts(
  query: LedgerAccountsControllerListQuery = {},
  options: OrganizationLedgerAccountListOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.organization.list>>, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.ledgerAccounts.list({ ...query }),
    queryFn: () => ledgerApi.ledgerAccounts.organization.list(query),
  });
}

/**
 * Lit un compte consultable par l'organisation active.
 *
 * @param id UUID du compte système ou auxiliaire.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Détail du compte accessible dans le plan courant.
 */
export function useLedgerAccount(
  id: string,
  options: OrganizationLedgerAccountOptions = {},
): UseQueryResult<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.organization.getById>>,
  Error
> {
  return useQuery({
    ...options,
    enabled: Boolean(id) && options.enabled !== false,
    queryKey: accountingKeys.ledgerAccounts.detail(id),
    queryFn: () => ledgerApi.ledgerAccounts.organization.getById(id),
  });
}

/**
 * Crée un sous-compte auxiliaire dans le plan de l'organisation active.
 *
 * @returns Mutation de création; invalide comptes et mappings affichant les
 * comptes associés.
 */
export function useCreateOrganizationLedgerAccount(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.organization.create>>,
  Error,
  CreateOrganizationLedgerAccountRequest
> {
  return useLedgerMutation(
    (body) => ledgerApi.ledgerAccounts.organization.create(body),
    [accountingKeys.ledgerAccounts.all(), accountingKeys.categoryAccounts.all()],
  );
}

/**
 * Modifie les champs autorisés d'un compte auxiliaire organisationnel.
 *
 * Les comptes système ne sont pas modifiables via cette mutation.
 *
 * @returns Mutation recevant l'UUID et le DTO de mise à jour.
 */
export function useUpdateOrganizationLedgerAccount(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.organization.update>>,
  Error,
  { id: string; body: UpdateLedgerAccountRequest }
> {
  return useLedgerMutation(
    ({ id, body }) => ledgerApi.ledgerAccounts.organization.update(id, body),
    [accountingKeys.ledgerAccounts.all(), accountingKeys.categoryAccounts.all()],
  );
}

/**
 * Désactive un compte auxiliaire organisationnel sans effacer son historique.
 *
 * @returns Mutation recevant l'UUID du compte à désactiver.
 */
export function useDisableOrganizationLedgerAccount(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.organization.disable>>,
  Error,
  string
> {
  return useLedgerMutation(
    (id) => ledgerApi.ledgerAccounts.organization.disable(id),
    [accountingKeys.ledgerAccounts.all(), accountingKeys.categoryAccounts.all()],
  );
}

/**
 * Crée un compte dans un plan comptable système en brouillon.
 *
 * @returns Mutation plateforme; invalide comptes globaux et détails de plans.
 */
export function useCreatePlatformLedgerAccount(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.platform.create>>,
  Error,
  CreatePlatformLedgerAccountRequest
> {
  return useLedgerMutation(
    (body) => ledgerApi.ledgerAccounts.platform.create(body),
    [accountingKeys.platformLedgerAccounts.all(), accountingKeys.accountPlans.all()],
  );
}

/**
 * Modifie un compte système tant que son plan n'est pas publié.
 *
 * @returns Mutation recevant l'UUID et le DTO de mise à jour plateforme.
 */
export function useUpdatePlatformLedgerAccount(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.ledgerAccounts.platform.update>>,
  Error,
  { id: string; body: UpdatePlatformLedgerAccountRequest }
> {
  return useLedgerMutation(
    ({ id, body }) => ledgerApi.ledgerAccounts.platform.update(id, body),
    [accountingKeys.platformLedgerAccounts.all(), accountingKeys.accountPlans.all()],
  );
}

/**
 * Supprime un compte global lorsque le plan et ses références l'autorisent.
 *
 * @returns Mutation plateforme recevant l'UUID du compte.
 */
export function useDeletePlatformLedgerAccount(): UseMutationResult<void, Error, string> {
  return useLedgerMutation(
    (id) => ledgerApi.ledgerAccounts.platform.delete(id),
    [accountingKeys.platformLedgerAccounts.all(), accountingKeys.accountPlans.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Correspondances catégories → comptes
// ════════════════════════════════════════════════════════════════════════════

type CategoryAccountsListOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.categoryAccounts.list>>
>;
type CategoryAccountOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.categoryAccounts.getByCategoryId>>
>;

/**
 * Liste les catégories visibles de l'organisation et leurs mappings éventuels.
 *
 * Ce hook est strictement tenant-scoped; aucun endpoint plateforme n'existe
 * pour la table `accounting_category_accounts`.
 *
 * @param query Filtres et pagination des catégories.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Page des catégories et des comptes associés.
 */
export function useAccountingCategoryAccounts(
  query: AccountingCategoryAccountsControllerListQuery = {},
  options: CategoryAccountsListOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.categoryAccounts.list>>, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.categoryAccounts.list({ ...query }),
    queryFn: () => ledgerApi.categoryAccounts.list(query),
  });
}

/**
 * Lit le mapping d'une catégorie pour l'organisation active.
 *
 * @param categoryId UUID de catégorie visible par le tenant.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Métadonnées de catégorie et compte lié éventuel.
 */
export function useAccountingCategoryAccount(
  categoryId: string,
  options: CategoryAccountOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.categoryAccounts.getByCategoryId>>, Error> {
  return useQuery({
    ...options,
    enabled: Boolean(categoryId) && options.enabled !== false,
    queryKey: accountingKeys.categoryAccounts.detail(categoryId),
    queryFn: () => ledgerApi.categoryAccounts.getByCategoryId(categoryId),
  });
}

/**
 * Associe un compte imputable du plan courant à une catégorie.
 *
 * @returns Mutation recevant l'UUID de catégorie et le compte cible.
 */
export function useSetAccountingCategoryAccount(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.categoryAccounts.set>>,
  Error,
  { categoryId: string; body: SetAccountingCategoryAccountRequest }
> {
  return useLedgerMutation(
    ({ categoryId, body }) => ledgerApi.categoryAccounts.set(categoryId, body),
    [accountingKeys.categoryAccounts.all()],
  );
}

/**
 * Retire le mapping de compte d'une catégorie dans l'organisation active.
 *
 * @returns Mutation recevant l'UUID de catégorie.
 */
export function useClearAccountingCategoryAccount(): UseMutationResult<void, Error, string> {
  return useLedgerMutation(
    (categoryId) => ledgerApi.categoryAccounts.clear(categoryId),
    [accountingKeys.categoryAccounts.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Journaux
// ════════════════════════════════════════════════════════════════════════════

type JournalListOptions = LedgerQueryOptions<Awaited<ReturnType<typeof ledgerApi.journals.list>>>;
type JournalOptions = LedgerQueryOptions<Awaited<ReturnType<typeof ledgerApi.journals.getById>>>;

/**
 * Liste les journaux de l'organisation active.
 *
 * @param query Filtres et pagination OpenAPI.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Page des journaux organisationnels.
 */
export function useJournals(
  query: JournalsControllerListQuery = {},
  options: JournalListOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.journals.list>>, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.journals.list({ ...query }),
    queryFn: () => ledgerApi.journals.list(query),
  });
}

/**
 * Lit un journal organisationnel par UUID.
 *
 * @param id UUID du journal.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Détail du journal.
 */
export function useJournal(
  id: string,
  options: JournalOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.journals.getById>>, Error> {
  return useQuery({
    ...options,
    enabled: Boolean(id) && options.enabled !== false,
    queryKey: accountingKeys.journals.detail(id),
    queryFn: () => ledgerApi.journals.getById(id),
  });
}

/**
 * Crée un journal organisationnel.
 *
 * @returns Mutation de création; invalide journaux et lectures d'écritures
 * susceptibles d'afficher le libellé du journal.
 */
export function useCreateJournal(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.journals.create>>,
  Error,
  CreateJournalRequest
> {
  return useLedgerMutation(
    (body) => ledgerApi.journals.create(body),
    [accountingKeys.journals.all(), accountingKeys.journalEntries.all()],
  );
}

/**
 * Modifie les métadonnées d'un journal.
 *
 * @returns Mutation recevant UUID et DTO de mise à jour.
 */
export function useUpdateJournal(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.journals.update>>,
  Error,
  { id: string; body: UpdateJournalRequest }
> {
  return useLedgerMutation(
    ({ id, body }) => ledgerApi.journals.update(id, body),
    [accountingKeys.journals.all(), accountingKeys.journalEntries.all()],
  );
}

/**
 * Supprime un journal si aucune contrainte métier ne l'empêche.
 *
 * @returns Mutation recevant l'UUID du journal.
 */
export function useDeleteJournal(): UseMutationResult<void, Error, string> {
  return useLedgerMutation(
    (id) => ledgerApi.journals.delete(id),
    [accountingKeys.journals.all(), accountingKeys.journalEntries.all()],
  );
}

// ════════════════════════════════════════════════════════════════════════════
// Écritures, lignes et balance
// ════════════════════════════════════════════════════════════════════════════

type JournalEntryListOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.journalEntries.list>>
>;
type JournalEntryOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.journalEntries.getById>>
>;
type JournalLineListOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.journalLines.list>>
>;
type JournalLinesForEntryOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.journalLines.listForEntry>>
>;
type TrialBalanceOptions = LedgerQueryOptions<
  Awaited<ReturnType<typeof ledgerApi.journalEntries.trialBalance>>
>;

/**
 * Liste les écritures selon les filtres et la pagination demandés.
 *
 * @param query Filtres OpenAPI de période, statut, journal et curseur.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Page d'écritures de l'organisation active.
 */
export function useJournalEntries(
  query: JournalEntriesControllerListQuery = {},
  options: JournalEntryListOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.journalEntries.list>>, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.journalEntries.list({ ...query }),
    queryFn: () => ledgerApi.journalEntries.list(query),
  });
}

/**
 * Lit une écriture de journal par UUID.
 *
 * @param id UUID de l'écriture.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Détail de l'écriture et son statut comptable.
 */
export function useJournalEntry(
  id: string,
  options: JournalEntryOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.journalEntries.getById>>, Error> {
  return useQuery({
    ...options,
    enabled: Boolean(id) && options.enabled !== false,
    queryKey: accountingKeys.journalEntries.detail(id),
    queryFn: () => ledgerApi.journalEntries.getById(id),
  });
}

/**
 * Crée une écriture en brouillon.
 *
 * Cette mutation ne poste pas l'écriture et ne crée donc pas de lignes de
 * grand livre; elle invalide uniquement les lectures d'écritures.
 *
 * @returns Mutation recevant le DTO de création.
 */
export function useCreateJournalEntry(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.journalEntries.create>>,
  Error,
  CreateJournalEntryRequest
> {
  return useLedgerMutation(
    (body) => ledgerApi.journalEntries.create(body),
    [accountingKeys.journalEntries.all()],
  );
}

/**
 * Poste une écriture et matérialise ses lignes équilibrées.
 *
 * @returns Mutation recevant l'UUID de l'écriture à poster.
 */
export function usePostJournalEntry(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.journalEntries.post>>,
  Error,
  string
> {
  return useLedgerMutation(
    (entryId) => ledgerApi.journalEntries.post(entryId),
    [accountingKeys.journalEntries.all(), accountingKeys.journalLines.all()],
  );
}

/**
 * Extourne une écriture comptabilisée en créant une écriture inverse liée.
 *
 * @returns Mutation recevant l'UUID source et les paramètres d'extourne.
 */
export function useReverseJournalEntry(): UseMutationResult<
  Awaited<ReturnType<typeof ledgerApi.journalEntries.reverse>>,
  Error,
  { id: string; body: ReverseJournalEntryRequest }
> {
  return useLedgerMutation(
    ({ id, body }) => ledgerApi.journalEntries.reverse(id, body),
    [accountingKeys.journalEntries.all(), accountingKeys.journalLines.all()],
  );
}

/**
 * Supprime un brouillon non comptabilisé.
 *
 * @returns Mutation recevant l'UUID du brouillon.
 */
export function useDeleteDraftJournalEntry(): UseMutationResult<void, Error, string> {
  return useLedgerMutation(
    (entryId) => ledgerApi.journalEntries.deleteDraft(entryId),
    [accountingKeys.journalEntries.all()],
  );
}

/**
 * Liste les lignes du grand livre avec les filtres de consultation globaux.
 *
 * Les lignes étant créées par le posting et immuables par les routes web,
 * elles ne disposent pas de mutations de création ou de modification ici.
 *
 * @param query Filtres et pagination des lignes.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Page de lignes du grand livre.
 */
export function useJournalLines(
  query: JournalLinesControllerListQuery = {},
  options: JournalLineListOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.journalLines.list>>, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.journalLines.list({ ...query }),
    queryFn: () => ledgerApi.journalLines.list(query),
  });
}

/**
 * Charge les lignes d'une écriture précise.
 *
 * L'UUID parent et les filtres entrent dans la clé de cache pour que les pages
 * de deux écritures distinctes ne se recouvrent jamais.
 *
 * @param entryId UUID de l'écriture parente.
 * @param query Filtres/pagination de la route imbriquée.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Page de lignes appartenant exclusivement à cette écriture.
 */
export function useJournalLinesForEntry(
  entryId: string,
  query: JournalLinesControllerListForEntryQuery = {},
  options: JournalLinesForEntryOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.journalLines.listForEntry>>, Error> {
  return useQuery({
    ...options,
    enabled: Boolean(entryId) && options.enabled !== false,
    queryKey: accountingKeys.journalLines.forEntry(entryId, { ...query }),
    queryFn: () => ledgerApi.journalLines.listForEntry(entryId, query),
  });
}

/**
 * Calcule/lit la balance générale pour les filtres transmis au backend.
 *
 * La balance est un agrégat des lignes postées; elle partage donc la racine
 * de cache des écritures et est invalidée après un posting ou une extourne.
 *
 * @param query Période, dates et filtres de comptes compatibles OpenAPI.
 * @param options Options TanStack Query hors clé et fonction.
 * @returns Totaux débit/crédit regroupés par compte.
 */
export function useTrialBalance(
  query: JournalEntriesControllerGetTrialBalanceQuery = {},
  options: TrialBalanceOptions = {},
): UseQueryResult<Awaited<ReturnType<typeof ledgerApi.journalEntries.trialBalance>>, Error> {
  return useQuery({
    ...options,
    queryKey: accountingKeys.journalEntries.trialBalance({ ...query }),
    queryFn: () => ledgerApi.journalEntries.trialBalance(query),
  });
}
