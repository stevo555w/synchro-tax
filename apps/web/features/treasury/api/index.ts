/**
 * Façade HTTP de la feature Treasury côté navigateur.
 *
 * Cette façade expose les routes effectivement déclarées par les contrôleurs
 * Treasury et utilise exclusivement les contrats OpenAPI générés dans
 * `@workspace/contracts`. Elle ne réalise ni validation métier, ni calcul de
 * solde, ni transition d'état; ces responsabilités appartiennent à l'API.
 *
 * Périmètre des routes :
 *
 * | Ressource | Opérations |
 * | --- | --- |
 * | Comptes financiers | Liste, détail, création, modification et clôture. |
 * | Soldes | Liste paginée via le point d'accès `/balances`. |
 * | Mouvements | Liste, détail, création manuelle, suggestions, rapprochement, ignore et réouverture. |
 * | Import de relevé | Soumission d'un relevé à analyser et mise en lot. |
 * | Lots d'import | Liste, détail, application atomique et annulation. |
 * | Lignes d'import | Liste par lot et détail par identifiant bigint décimal. |
 *
 * Portée et sécurité :
 * - tous les appels d'organisation laissent le serveur déterminer le tenant
 *   depuis la session; aucun `organizationId` n'est ajouté aux URL;
 * - le client partagé transmet le cookie de session, normalise les erreurs
 *   HTTP et génère une clé `Idempotency-Key` pour les mutations si aucune clé
 *   explicite n'est fournie;
 * - les IDs insérés dans les chemins sont encodés comme segments URL;
 * - les paramètres de liste proviennent des types OpenAPI et sont sérialisés
 *   par `http` (les valeurs nulles/undefined sont omises).
 *
 * Les mouvements, lignes et lots ont des cycles de vie distincts :
 * appliquer un lot est une mutation atomique serveur, une ligne d'import est
 * en lecture seule et une suggestion de rapprochement ne confirme jamais un
 * lien comptable.
 *
 * Dépendances :
 * - `@workspace/contracts` pour les query params, corps et réponses générés;
 * - `@/lib/api/client` pour l'authentification, les erreurs, les timeouts et
 *   l'idempotence.
 *
 * Ressources DB : aucune connexion directe depuis le navigateur.
 * API : `/v1/treasury`.
 *
 * @module features/treasury/api
 */
import type {
  AccountTransactionsControllerCreateBody,
  AccountTransactionsControllerCreateResponse,
  AccountTransactionsControllerGetPathParams,
  AccountTransactionsControllerGetResponse,
  AccountTransactionsControllerIgnorePathParams,
  AccountTransactionsControllerIgnoreResponse,
  AccountTransactionsControllerListQuery,
  AccountTransactionsControllerListResponse,
  AccountTransactionsControllerMatchBody,
  AccountTransactionsControllerMatchPathParams,
  AccountTransactionsControllerMatchResponse,
  AccountTransactionsControllerReopenPathParams,
  AccountTransactionsControllerReopenResponse,
  AccountTransactionsControllerSuggestMatchesPathParams,
  AccountTransactionsControllerSuggestMatchesResponse,
  FinancialAccountsControllerClosePathParams,
  FinancialAccountsControllerCloseResponse,
  FinancialAccountsControllerCreateBody,
  FinancialAccountsControllerCreateResponse,
  FinancialAccountsControllerGetPathParams,
  FinancialAccountsControllerGetResponse,
  FinancialAccountsControllerListQuery,
  FinancialAccountsControllerListResponse,
  FinancialAccountsControllerUpdateBody,
  FinancialAccountsControllerUpdatePathParams,
  FinancialAccountsControllerUpdateResponse,
  ImportBatchesControllerApplyBody,
  ImportBatchesControllerApplyPathParams,
  ImportBatchesControllerApplyResponse,
  ImportBatchesControllerCancelPathParams,
  ImportBatchesControllerCancelResponse,
  ImportBatchesControllerGetPathParams,
  ImportBatchesControllerGetResponse,
  ImportBatchesControllerListQuery,
  ImportBatchesControllerListResponse,
  ImportRowsControllerGetPathParams,
  ImportRowsControllerGetResponse,
  ImportRowsControllerListQuery,
  ImportRowsControllerListResponse,
  StatementImportControllerExecuteBody,
  StatementImportControllerExecuteResponse,
  TreasuryBalanceControllerGetBalancesQuery,
  TreasuryBalanceControllerGetBalancesResponse,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';

/**
 * Chemins canoniques des routes Treasury exposées par l'API NestJS.
 *
 * Les fonctions qui reçoivent un identifiant encodent ce dernier avec
 * `encodeURIComponent`; les identifiants bigint de ligne restent des chaînes
 * et ne sont jamais convertis en nombres JavaScript.
 */
export const TREASURY_BACKEND = {
  financialAccounts: {
    collection: '/v1/treasury/financial-accounts',
    byId: (id: string) => `/v1/treasury/financial-accounts/${encodeURIComponent(id)}`,
    close: (id: string) => `/v1/treasury/financial-accounts/${encodeURIComponent(id)}/close`,
  },
  balances: '/v1/treasury/balances',
  accountTransactions: {
    collection: '/v1/treasury/account-transactions',
    byId: (id: string) => `/v1/treasury/account-transactions/${encodeURIComponent(id)}`,
    suggestions: (id: string) =>
      `/v1/treasury/account-transactions/${encodeURIComponent(id)}/match-suggestions`,
    match: (id: string) => `/v1/treasury/account-transactions/${encodeURIComponent(id)}/match`,
    ignore: (id: string) => `/v1/treasury/account-transactions/${encodeURIComponent(id)}/ignore`,
    reopen: (id: string) => `/v1/treasury/account-transactions/${encodeURIComponent(id)}/reopen`,
  },
  statementImports: '/v1/treasury/imports/bank-statements',
  importBatches: {
    collection: '/v1/treasury/import-batches',
    byId: (id: string) => `/v1/treasury/import-batches/${encodeURIComponent(id)}`,
    apply: (id: string) => `/v1/treasury/import-batches/${encodeURIComponent(id)}/apply`,
    cancel: (id: string) => `/v1/treasury/import-batches/${encodeURIComponent(id)}/cancel`,
  },
  importRows: {
    collection: '/v1/treasury/import-rows',
    byId: (id: string) => `/v1/treasury/import-rows/${encodeURIComponent(id)}`,
  },
} as const;

/**
 * Options applicatives communes aux mutations HTTP Treasury.
 *
 * `idempotencyKey` est facultative, car `http` en génère une lorsqu'elle
 * manque. Les flows qui doivent pouvoir rejouer explicitement une même
 * opération peuvent fournir et conserver leur propre clé.
 */
export interface TreasuryMutationOptions {
  /** Clé stable à réutiliser lors d'une reprise de la même opération logique. */
  idempotencyKey?: string;
}

/**
 * Appels HTTP Treasury regroupés par ressource et par cycle de vie.
 *
 * Les noms des méthodes reflètent les opérations réellement exposées par les
 * contrôleurs. Aucune méthode de mise à jour ou suppression n'est ajoutée
 * pour les mouvements, lots ou lignes lorsque le backend ne l'expose pas.
 */
export const treasuryApi = {
  /**
   * Comptes bancaires, comptes de caisse et comptes de paiement mobile.
   *
   * Les soldes retournés sont calculés par le serveur. La clôture est une
   * transition explicite et ne supprime pas l'historique du compte.
   */
  financialAccounts: {
    /**
     * Liste les comptes financiers de l'organisation active.
     *
     * @param query Filtres de compte, inclusion des comptes clos et curseur.
     * @returns Page OpenAPI des comptes avec soldes et curseur suivant.
     */
    list(
      query: FinancialAccountsControllerListQuery,
    ): Promise<FinancialAccountsControllerListResponse> {
      return http.get<FinancialAccountsControllerListResponse>(
        TREASURY_BACKEND.financialAccounts.collection,
        { query: { ...query } },
      );
    },

    /**
     * Lit un compte financier et son solde courant.
     *
     * @param id UUID du compte.
     * @returns Compte, solde, date de clôture et compteurs de rapprochement.
     */
    getById(
      id: FinancialAccountsControllerGetPathParams['id'],
    ): Promise<FinancialAccountsControllerGetResponse> {
      return http.get<FinancialAccountsControllerGetResponse>(
        TREASURY_BACKEND.financialAccounts.byId(id),
      );
    },

    /**
     * Crée un compte financier ouvert dans l'organisation active.
     *
     * @param body Champs du compte et solde d'ouverture validés par l'API.
     * @param options Options d'idempotence de la mutation.
     * @returns Projection du compte créé.
     */
    create(
      body: FinancialAccountsControllerCreateBody,
      options: TreasuryMutationOptions = {},
    ): Promise<FinancialAccountsControllerCreateResponse> {
      return http.post<FinancialAccountsControllerCreateResponse>(
        TREASURY_BACKEND.financialAccounts.collection,
        body,
        options,
      );
    },

    /**
     * Modifie les métadonnées autorisées d'un compte encore ouvert.
     *
     * @param id UUID du compte à modifier.
     * @param body Champs partiels documentés par le contrat OpenAPI.
     * @param options Options d'idempotence de la mutation.
     * @returns Projection du compte après la mise à jour.
     */
    update(
      id: FinancialAccountsControllerUpdatePathParams['id'],
      body: FinancialAccountsControllerUpdateBody,
      options: TreasuryMutationOptions = {},
    ): Promise<FinancialAccountsControllerUpdateResponse> {
      return http.patch<FinancialAccountsControllerUpdateResponse>(
        TREASURY_BACKEND.financialAccounts.byId(id),
        body,
        options,
      );
    },

    /**
     * Clôture un compte lorsqu'aucun mouvement ne reste à rapprocher.
     *
     * @param id UUID du compte à clôturer.
     * @param options Options d'idempotence de la transition.
     * @returns Projection du compte portant son horodatage de clôture.
     */
    close(
      id: FinancialAccountsControllerClosePathParams['id'],
      options: TreasuryMutationOptions = {},
    ): Promise<FinancialAccountsControllerCloseResponse> {
      return http.post<FinancialAccountsControllerCloseResponse>(
        TREASURY_BACKEND.financialAccounts.close(id),
        undefined,
        options,
      );
    },
  },

  /**
   * Résumé des soldes des comptes financiers de l'organisation courante.
   */
  balances: {
    /**
     * Lit une page de comptes et de soldes, avec les filtres de la route.
     *
     * @param query Filtres de nature, devise, comptes clos et pagination.
     * @returns Enveloppe `{ items, nextCursor }` fournie par le backend.
     */
    list(
      query: TreasuryBalanceControllerGetBalancesQuery,
    ): Promise<TreasuryBalanceControllerGetBalancesResponse> {
      return http.get<TreasuryBalanceControllerGetBalancesResponse>(TREASURY_BACKEND.balances, {
        query: { ...query },
      });
    },
  },

  /**
   * Mouvements Treasury et transitions de rapprochement.
   *
   * Les suggestions de classement sont consultatives. Seules les méthodes
   * `match`, `ignore` et `reopen` déclenchent une transition persistée.
   */
  accountTransactions: {
    /**
     * Liste les mouvements selon les filtres et le curseur demandés.
     *
     * @param query Filtres de compte, statut, dates et pagination keyset.
     * @returns Page des mouvements avec son curseur de continuation éventuel.
     */
    list(
      query: AccountTransactionsControllerListQuery = {},
    ): Promise<AccountTransactionsControllerListResponse> {
      return http.get<AccountTransactionsControllerListResponse>(
        TREASURY_BACKEND.accountTransactions.collection,
        { query: { ...query } },
      );
    },

    /**
     * Lit un mouvement par UUID.
     *
     * @param id UUID du mouvement.
     * @returns Détail du mouvement et état de rapprochement.
     */
    getById(
      id: AccountTransactionsControllerGetPathParams['id'],
    ): Promise<AccountTransactionsControllerGetResponse> {
      return http.get<AccountTransactionsControllerGetResponse>(
        TREASURY_BACKEND.accountTransactions.byId(id),
      );
    },

    /**
     * Crée un mouvement manuel non rapproché.
     *
     * @param body Compte, date, montant signé, devise et libellé du mouvement.
     * @param options Options d'idempotence de la création.
     * @returns Mouvement créé avec sa source `manual`.
     */
    create(
      body: AccountTransactionsControllerCreateBody,
      options: TreasuryMutationOptions = {},
    ): Promise<AccountTransactionsControllerCreateResponse> {
      return http.post<AccountTransactionsControllerCreateResponse>(
        TREASURY_BACKEND.accountTransactions.collection,
        body,
        options,
      );
    },

    /**
     * Obtient un classement consultatif d'écritures candidates.
     *
     * Cet endpoint est un POST sans corps métier; le client partagé fournit
     * une clé d'idempotence même si aucune clé explicite n'est transmise.
     *
     * @param id UUID du mouvement encore non rapproché.
     * @param options Options d'idempotence de la demande de classement.
     * @returns Candidats comptables ordonnés et scores expliqués par le service.
     */
    suggestMatches(
      id: AccountTransactionsControllerSuggestMatchesPathParams['id'],
      options: TreasuryMutationOptions = {},
    ): Promise<AccountTransactionsControllerSuggestMatchesResponse> {
      return http.post<AccountTransactionsControllerSuggestMatchesResponse>(
        TREASURY_BACKEND.accountTransactions.suggestions(id),
        undefined,
        options,
      );
    },

    /**
     * Confirme le lien d'un mouvement avec une écriture comptable.
     *
     * @param id UUID du mouvement Treasury.
     * @param body UUID de l'écriture comptable à confirmer.
     * @param options Options d'idempotence de la transition.
     * @returns Mouvement après transition vers `matched`.
     */
    match(
      id: AccountTransactionsControllerMatchPathParams['id'],
      body: AccountTransactionsControllerMatchBody,
      options: TreasuryMutationOptions = {},
    ): Promise<AccountTransactionsControllerMatchResponse> {
      return http.post<AccountTransactionsControllerMatchResponse>(
        TREASURY_BACKEND.accountTransactions.match(id),
        body,
        options,
      );
    },

    /**
     * Ignore un mouvement en attente de rapprochement.
     *
     * @param id UUID du mouvement à ignorer.
     * @param options Options d'idempotence de la transition.
     * @returns Mouvement après transition vers `ignored`.
     */
    ignore(
      id: AccountTransactionsControllerIgnorePathParams['id'],
      options: TreasuryMutationOptions = {},
    ): Promise<AccountTransactionsControllerIgnoreResponse> {
      return http.post<AccountTransactionsControllerIgnoreResponse>(
        TREASURY_BACKEND.accountTransactions.ignore(id),
        undefined,
        options,
      );
    },

    /**
     * Rouvre un mouvement rapproché ou ignoré.
     *
     * @param id UUID du mouvement à remettre en attente.
     * @param options Options d'idempotence de la transition.
     * @returns Mouvement après transition vers `unmatched`.
     */
    reopen(
      id: AccountTransactionsControllerReopenPathParams['id'],
      options: TreasuryMutationOptions = {},
    ): Promise<AccountTransactionsControllerReopenResponse> {
      return http.post<AccountTransactionsControllerReopenResponse>(
        TREASURY_BACKEND.accountTransactions.reopen(id),
        undefined,
        options,
      );
    },
  },

  /**
   * Soumission des relevés bancaires pour analyse et création d'un lot.
   */
  statementImports: {
    /**
     * Transmet un fichier base64 au parseur et crée les propositions du lot.
     *
     * Le serveur ne crée pas de mouvements avant l'application explicite du
     * lot; le navigateur ne persiste pas le fichier brut.
     *
     * @param body Compte de destination, fichier, MIME et ordre de date éventuel.
     * @param options Options d'idempotence de la soumission.
     * @returns Lot créé, format détecté, nombre de propositions et avertissements.
     */
    create(
      body: StatementImportControllerExecuteBody,
      options: TreasuryMutationOptions = {},
    ): Promise<StatementImportControllerExecuteResponse> {
      return http.post<StatementImportControllerExecuteResponse>(
        TREASURY_BACKEND.statementImports,
        body,
        options,
      );
    },
  },

  /**
   * Lots de propositions générés par les imports.
   */
  importBatches: {
    /**
     * Liste les lots filtrés et paginés de l'organisation active.
     *
     * @param query Filtres de type, statut et pagination keyset.
     * @returns Page de lots et curseur suivant éventuel.
     */
    list(
      query: ImportBatchesControllerListQuery = {},
    ): Promise<ImportBatchesControllerListResponse> {
      return http.get<ImportBatchesControllerListResponse>(
        TREASURY_BACKEND.importBatches.collection,
        { query: { ...query } },
      );
    },

    /**
     * Lit un lot et ses compteurs de traitement.
     *
     * @param id UUID du lot.
     * @returns Projection du lot dans le tenant actif.
     */
    getById(
      id: ImportBatchesControllerGetPathParams['id'],
    ): Promise<ImportBatchesControllerGetResponse> {
      return http.get<ImportBatchesControllerGetResponse>(TREASURY_BACKEND.importBatches.byId(id));
    },

    /**
     * Applique atomiquement les propositions sélectionnées d'un relevé.
     *
     * @param id UUID du lot à appliquer.
     * @param body Identifiants bigint décimaux des propositions à retenir.
     * @param options Options d'idempotence de l'application.
     * @returns Lot final et nombre de mouvements créés.
     */
    apply(
      id: ImportBatchesControllerApplyPathParams['id'],
      body: ImportBatchesControllerApplyBody,
      options: TreasuryMutationOptions = {},
    ): Promise<ImportBatchesControllerApplyResponse> {
      return http.post<ImportBatchesControllerApplyResponse>(
        TREASURY_BACKEND.importBatches.apply(id),
        body,
        options,
      );
    },

    /**
     * Annule un lot qui n'a pas encore été appliqué.
     *
     * @param id UUID du lot à annuler.
     * @param options Options d'idempotence de l'annulation.
     * @returns Lot après transition vers `cancelled`.
     */
    cancel(
      id: ImportBatchesControllerCancelPathParams['id'],
      options: TreasuryMutationOptions = {},
    ): Promise<ImportBatchesControllerCancelResponse> {
      return http.post<ImportBatchesControllerCancelResponse>(
        TREASURY_BACKEND.importBatches.cancel(id),
        undefined,
        options,
      );
    },
  },

  /**
   * Propositions individuelles, uniquement accessibles en lecture.
   *
   * Les identifiants `bigint` sont conservés comme chaînes décimales pour ne
   * pas perdre de précision au-delà de `Number.MAX_SAFE_INTEGER`.
   */
  importRows: {
    /**
     * Liste les propositions d'un lot avec pagination bigint keyset.
     *
     * @param query UUID parent obligatoire, état éventuel et pagination.
     * @returns Page de propositions et curseur de continuation éventuel.
     */
    list(query: ImportRowsControllerListQuery): Promise<ImportRowsControllerListResponse> {
      return http.get<ImportRowsControllerListResponse>(TREASURY_BACKEND.importRows.collection, {
        query: { ...query },
      });
    },

    /**
     * Lit une proposition par identifiant bigint décimal.
     *
     * @param id ID PostgreSQL bigint conservé sous forme de chaîne.
     * @returns Proposition normalisée, état, empreinte et éventuelle erreur.
     */
    getById(id: ImportRowsControllerGetPathParams['id']): Promise<ImportRowsControllerGetResponse> {
      return http.get<ImportRowsControllerGetResponse>(TREASURY_BACKEND.importRows.byId(id));
    },
  },
} as const;

/** Type public de la façade d'appels HTTP Treasury. */
export type TreasuryApi = typeof treasuryApi;
