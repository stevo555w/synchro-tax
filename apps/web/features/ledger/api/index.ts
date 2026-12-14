/**
 * Façade HTTP de la feature Ledger.
 *
 * Cette façade expose les ressources du grand livre : comptes, journaux,
 * écritures, lignes, balance et correspondances de catégories. Les plans
 * comptables versionnés sont détenus par le module `accounting`, même si
 * leurs routes backend utilisent le préfixe `/ledger`.
 *
 * La génération des écritures depuis une recette ou une dépense n'est pas
 * exposée ici : `GenerateFromEntryUseCase` est appelé dans le flux interne de
 * validation Accounting et n'est pas un endpoint public du navigateur.
 *
 * Cette couche ne contient ni règles métier ni mise en cache. Les appels
 * utilisent les contrats OpenAPI générés dans `@workspace/contracts`; les
 * erreurs HTTP et les clés d'idempotence sont gérées par le client partagé.
 *
 * Dépendances :
 *   - `@workspace/contracts` pour les DTO et réponses OpenAPI;
 *   - `@/lib/api/client` pour l'authentification, les erreurs et l'idempotence.
 *
 * Portée des données :
 *   - `/v1/platform/ledger/...` est réservé à l'administration plateforme;
 *   - `/v1/ledger/...` utilise l'organisation active du contexte serveur;
 *   - `accounting-category-accounts` est exclusivement organisationnel.
 *
 * Ressources DB : aucune connexion directe; tous les accès passent par l'API.
 * Outil : TypeScript et contrats OpenAPI générés.
 *
 * @module features/ledger/api
 */

import type {
  AccountingCategoryAccountsControllerFindByCategoryIdResponse,
  AccountingCategoryAccountsControllerListQuery,
  AccountingCategoryAccountsControllerListResponse,
  AccountingCategoryAccountsControllerSetResponse,
  CreateJournalEntryRequest,
  CreateJournalRequest,
  CreateOrganizationLedgerAccountRequest,
  CreatePlatformLedgerAccountRequest,
  JournalEntriesControllerCreateResponse,
  JournalEntriesControllerFindByIdResponse,
  JournalEntriesControllerGetTrialBalanceQuery,
  JournalEntriesControllerGetTrialBalanceResponse,
  JournalEntriesControllerListQuery,
  JournalEntriesControllerListResponse,
  JournalEntriesControllerPostResponse,
  JournalEntriesControllerReverseResponse,
  JournalLinesControllerListForEntryQuery,
  JournalLinesControllerListForEntryResponse,
  JournalLinesControllerListQuery,
  JournalLinesControllerListResponse,
  JournalsControllerCreateResponse,
  JournalsControllerFindByIdResponse,
  JournalsControllerListQuery,
  JournalsControllerListResponse,
  JournalsControllerUpdateResponse,
  LedgerAccountsControllerCreateResponse,
  LedgerAccountsControllerDisableResponse,
  LedgerAccountsControllerFindByIdResponse,
  LedgerAccountsControllerListQuery,
  LedgerAccountsControllerListResponse,
  LedgerAccountsControllerUpdateResponse,
  PlatformLedgerAccountsControllerCreateResponse,
  PlatformLedgerAccountsControllerFindByIdResponse,
  PlatformLedgerAccountsControllerListQuery,
  PlatformLedgerAccountsControllerListResponse,
  PlatformLedgerAccountsControllerUpdateResponse,
  ReverseJournalEntryRequest,
  SetAccountingCategoryAccountRequest,
  UpdateJournalRequest,
  UpdateLedgerAccountRequest,
  UpdatePlatformLedgerAccountRequest,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';

/**
 * Chemins canoniques des routes Ledger.
 *
 * Les fonctions qui reçoivent un identifiant encodent chaque segment avec
 * `encodeURIComponent` avant de construire l'URL; les identifiants ne peuvent
 * donc pas modifier la structure du chemin.
 */
export const LEDGER_BACKEND = {
  ledgerAccounts: {
    platform: '/v1/platform/ledger/accounts',
    organization: '/v1/ledger/accounts',
    platformById: (accountId: string) =>
      `/v1/platform/ledger/accounts/${encodeURIComponent(accountId)}`,
    organizationById: (accountId: string) => `/v1/ledger/accounts/${encodeURIComponent(accountId)}`,
    disable: (accountId: string) => `/v1/ledger/accounts/${encodeURIComponent(accountId)}`,
  },
  categoryAccounts: {
    collection: '/v1/ledger/accounting-category-accounts',
    byCategory: (categoryId: string) =>
      `/v1/ledger/accounting-category-accounts/${encodeURIComponent(categoryId)}`,
  },
  journals: {
    collection: '/v1/ledger/journals',
    byId: (journalId: string) => `/v1/ledger/journals/${encodeURIComponent(journalId)}`,
  },
  journalEntries: {
    collection: '/v1/ledger/journals/entries',
    byId: (entryId: string) => `/v1/ledger/journals/entries/${encodeURIComponent(entryId)}`,
    post: (entryId: string) => `/v1/ledger/journals/entries/${encodeURIComponent(entryId)}/post`,
    reverse: (entryId: string) =>
      `/v1/ledger/journals/entries/${encodeURIComponent(entryId)}/reverse`,
    trialBalance: '/v1/ledger/trial-balance',
  },
  journalLines: {
    collection: '/v1/ledger/journals/lines',
    forEntry: (entryId: string) =>
      `/v1/ledger/journals/entries/${encodeURIComponent(entryId)}/lines`,
  },
} as const;

/**
 * Regroupe les appels HTTP Ledger par ressource et par portée d'accès.
 *
 * Les noms `platform` et `organization` sont intentionnels : ils rendent
 * visibles les deux contextes d'autorisation au point d'appel et empêchent de
 * confondre les comptes globaux avec les comptes d'un plan sélectionné.
 */
export const ledgerApi = {
  /**
   * Comptes du grand livre.
   *
   * Les comptes plateforme constituent le référentiel global des plans;
   * l'organisation consulte et ajuste uniquement les comptes de son plan.
   */
  ledgerAccounts: {
    platform: {
      /**
       * Liste les comptes globaux et leur plan parent.
       *
       * @param query Filtre éventuel par plan, recherche et pagination.
       * @returns La page de comptes plateforme.
       * @throws ApiError si la query est invalide ou si le rôle plateforme /
       *   `platform.manage_references` est absent.
       * @example
       *   const page = await ledgerApi.ledgerAccounts.platform.list({
       *     planId,
       *     limit: 50,
       *   });
       */
      list: (
        query: PlatformLedgerAccountsControllerListQuery = {},
      ): Promise<PlatformLedgerAccountsControllerListResponse> =>
        http.get(LEDGER_BACKEND.ledgerAccounts.platform, { query: { ...query } }),

      /**
       * Consulte un compte global avec les métadonnées de son plan.
       *
       * @param accountId UUID du compte global.
       * @returns Le compte et son plan parent.
       * @throws ApiError si le compte est introuvable ou si l'accès plateforme
       *   est refusé.
       * @example
       *   const account = await ledgerApi.ledgerAccounts.platform.getById(accountId);
       */
      getById: (accountId: string): Promise<PlatformLedgerAccountsControllerFindByIdResponse> =>
        http.get(LEDGER_BACKEND.ledgerAccounts.platformById(accountId)),

      /**
       * Crée un compte global dans un plan comptable encore en brouillon.
       *
       * Le compte parent, le numéro, la classe et le plan sont validés par
       * l'API; un plan publié est immuable.
       *
       * @param body Champs du compte global à créer.
       * @returns Le compte nouvellement créé.
       * @throws ApiError si le plan n'est pas modifiable, si le compte est
       *   invalide ou si l'accès plateforme est refusé.
       * @example
       *   const account = await ledgerApi.ledgerAccounts.platform.create({
       *     planId,
       *     number: '411000',
       *     label: 'Clients',
       *     kind: 'asset',
       *     isPostable: true,
       *   });
       */
      create: (
        body: CreatePlatformLedgerAccountRequest,
      ): Promise<PlatformLedgerAccountsControllerCreateResponse> =>
        http.post(LEDGER_BACKEND.ledgerAccounts.platform, body),

      /**
       * Modifie un compte global appartenant à un plan en brouillon.
       *
       * @param accountId UUID du compte global à modifier.
       * @param body Champs partiels à mettre à jour.
       * @returns Le compte après mise à jour.
       * @throws ApiError si le compte est introuvable, si son plan est validé,
       *   si les champs sont incohérents ou si l'accès plateforme est refusé.
       * @example
       *   const updated = await ledgerApi.ledgerAccounts.platform.update(accountId, {
       *     label: 'Clients locaux',
       *   });
       */
      update: (
        accountId: string,
        body: UpdatePlatformLedgerAccountRequest,
      ): Promise<PlatformLedgerAccountsControllerUpdateResponse> =>
        http.patch(LEDGER_BACKEND.ledgerAccounts.platformById(accountId), body),

      /**
       * Supprime un compte global d'un plan en brouillon.
       *
       * La base refuse la suppression lorsqu'un autre enregistrement référence
       * le compte.
       *
       * @param accountId UUID du compte global à supprimer.
       * @returns Une promesse résolue après la réponse HTTP sans contenu.
       * @throws ApiError si le compte est introuvable, utilisé, associé à un
       *   plan immuable ou si l'accès plateforme est refusé.
       * @example
       *   await ledgerApi.ledgerAccounts.platform.delete(accountId);
       */
      delete: (accountId: string): Promise<void> =>
        http.delete(LEDGER_BACKEND.ledgerAccounts.platformById(accountId)),
    },

    organization: {
      /**
       * Liste les comptes globaux du plan sélectionné et les sous-comptes
       * propres à l'organisation courante.
       *
       * @param query Filtres de compte et paramètres de pagination.
       * @returns La page fusionnée des comptes visibles dans l'organisation.
       * @throws ApiError si les filtres sont invalides, si le plan n'est pas
       *   sélectionné ou si `accounting.read` est absent.
       * @example
       *   const page = await ledgerApi.ledgerAccounts.organization.list({
       *     limit: 50,
       *     q: 'client',
       *   });
       */
      list: (
        query: LedgerAccountsControllerListQuery = {},
      ): Promise<LedgerAccountsControllerListResponse> =>
        http.get(LEDGER_BACKEND.ledgerAccounts.organization, { query: { ...query } }),

      /**
       * Consulte un compte du plan courant visible par l'organisation.
       *
       * @param accountId UUID du compte système ou organisationnel.
       * @returns Le compte accessible dans le plan sélectionné.
       * @throws ApiError si le compte est introuvable ou hors de portée, ou
       *   si `accounting.read` est absent.
       * @example
       *   const account = await ledgerApi.ledgerAccounts.organization.getById(accountId);
       */
      getById: (accountId: string): Promise<LedgerAccountsControllerFindByIdResponse> =>
        http.get(LEDGER_BACKEND.ledgerAccounts.organizationById(accountId)),

      /**
       * Crée un sous-compte propre à l'organisation dans son plan sélectionné.
       *
       * Le compte parent doit appartenir au même plan; les comptes globaux
       * restent en lecture seule.
       *
       * @param body Données du nouveau compte auxiliaire organisationnel.
       * @returns Le compte créé.
       * @throws ApiError si le parent ou le plan est invalide, si le numéro
       *   existe déjà ou si `accounting.write` est absent.
       * @example
       *   const account = await ledgerApi.ledgerAccounts.organization.create({
       *     number: '411001',
       *     label: 'Clients particuliers',
       *     parentId,
       *     kind: 'asset',
       *     isPostable: true,
       *   });
       */
      create: (
        body: CreateOrganizationLedgerAccountRequest,
      ): Promise<LedgerAccountsControllerCreateResponse> =>
        http.post(LEDGER_BACKEND.ledgerAccounts.organization, body),

      /**
       * Modifie un sous-compte appartenant à l'organisation courante.
       *
       * Les comptes système ne sont pas modifiables par cette route.
       *
       * @param accountId UUID du compte auxiliaire.
       * @param body Champs du compte à modifier.
       * @returns Le compte organisationnel après mise à jour.
       * @throws ApiError si le compte est introuvable, non modifiable, si les
       *   données sont invalides ou si `accounting.write` est absent.
       * @example
       *   const updated = await ledgerApi.ledgerAccounts.organization.update(accountId, {
       *     label: 'Clients professionnels',
       *   });
       */
      update: (
        accountId: string,
        body: UpdateLedgerAccountRequest,
      ): Promise<LedgerAccountsControllerUpdateResponse> =>
        http.patch(LEDGER_BACKEND.ledgerAccounts.organizationById(accountId), body),

      /**
       * Désactive logiquement un compte auxiliaire organisationnel.
       *
       * Le compte et son historique ne sont pas supprimés; les règles métier
       * peuvent empêcher la désactivation d'un compte encore utilisé.
       *
       * @param accountId UUID du compte à désactiver.
       * @returns Le compte avec son nouvel état d'activation.
       * @throws ApiError si le compte est introuvable, déjà utilisé d'une
       *   manière incompatible avec la désactivation ou si `accounting.write`
       *   est absent.
       * @example
       *   const disabled = await ledgerApi.ledgerAccounts.organization.disable(accountId);
       */
      disable: (accountId: string): Promise<LedgerAccountsControllerDisableResponse> =>
        http.delete(LEDGER_BACKEND.ledgerAccounts.disable(accountId)),
    },
  },

  /**
   * Association propre à une organisation entre catégories de saisie et
   * comptes du grand livre.
   *
   * Il n'existe volontairement aucune méthode plateforme pour cette table :
   * sa clé et son usage sont organisationnels. Les mappings auto-créés lors
   * du choix d'un plan sont initialisés côté serveur.
   */
  categoryAccounts: {
    /**
     * Liste les catégories visibles et leurs comptes associés ou suggérés.
     *
     * Les catégories système et celles de l'organisation courante peuvent
     * apparaître dans les résultats; les suggestions de référence ne sont pas
     * nécessairement des mappings effectivement enregistrés.
     *
     * @param query Filtres et pagination définis par le contrat OpenAPI.
     * @returns Les catégories accompagnées des données de mapping disponibles.
     * @throws ApiError si la query est invalide ou si `accounting.read` est absent.
     * @example
     *   const mappings = await ledgerApi.categoryAccounts.list({ limit: 50 });
     */
    list: (
      query: AccountingCategoryAccountsControllerListQuery = {},
    ): Promise<AccountingCategoryAccountsControllerListResponse> =>
      http.get(LEDGER_BACKEND.categoryAccounts.collection, { query: { ...query } }),

    /**
     * Consulte les détails de mapping d'une catégorie visible dans
     * l'organisation courante.
     *
     * La réponse distingue la suggestion de référence de la personnalisation
     * enregistrée; une absence de mapping personnalisé n'est pas une erreur.
     *
     * @param categoryId UUID de la catégorie système ou locale.
     * @returns La catégorie, sa suggestion et le mapping enregistré éventuel.
     * @throws ApiError si la catégorie est introuvable/hors portée ou si
     *   `accounting.read` est absent.
     * @example
     *   const mapping = await ledgerApi.categoryAccounts.getByCategoryId(categoryId);
     */
    getByCategoryId: (
      categoryId: string,
    ): Promise<AccountingCategoryAccountsControllerFindByCategoryIdResponse> =>
      http.get(LEDGER_BACKEND.categoryAccounts.byCategory(categoryId)),

    /**
     * Crée ou remplace la personnalisation de mapping d'une catégorie.
     *
     * Le compte cible doit être actif, imputable et appartenir au plan
     * sélectionné par l'organisation.
     *
     * @param categoryId UUID de la catégorie à associer.
     * @param body Identifiant du compte du plan à utiliser.
     * @returns La correspondance nouvellement enregistrée.
     * @throws ApiError si la catégorie ou le compte est invalide/inaccessible,
     *   ou si `accounting.write` est absent.
     * @example
     *   const mapping = await ledgerApi.categoryAccounts.set(categoryId, {
     *     ledgerAccountId,
     *   });
     */
    set: (
      categoryId: string,
      body: SetAccountingCategoryAccountRequest,
    ): Promise<AccountingCategoryAccountsControllerSetResponse> =>
      http.put(LEDGER_BACKEND.categoryAccounts.byCategory(categoryId), body),

    /**
     * Retire uniquement la personnalisation organisationnelle d'une catégorie.
     *
     * La catégorie et ses écritures ne sont pas supprimées; une suggestion
     * système peut rester disponible après le retrait.
     *
     * @param categoryId UUID de la catégorie dont le mapping est retiré.
     * @returns Une promesse résolue après la réponse HTTP sans contenu.
     * @throws ApiError si la catégorie n'est pas accessible ou si
     *   `accounting.write` est absent.
     * @example
     *   await ledgerApi.categoryAccounts.clear(categoryId);
     */
    clear: (categoryId: string): Promise<void> =>
      http.delete(LEDGER_BACKEND.categoryAccounts.byCategory(categoryId)),
  },

  /** Journaux organisationnels utilisés pour classer les écritures. */
  journals: {
    /**
     * Liste les journaux de l'organisation courante.
     *
     * @param query Filtres par type/état et curseur de pagination facultatifs.
     * @returns La page de journaux et le curseur éventuel.
     * @throws ApiError si la query est invalide ou si `accounting.read` est absent.
     * @example
     *   const page = await ledgerApi.journals.list({ limit: 25, isActive: true });
     */
    list: (query: JournalsControllerListQuery = {}): Promise<JournalsControllerListResponse> =>
      http.get(LEDGER_BACKEND.journals.collection, { query: { ...query } }),

    /**
     * Consulte un journal appartenant à l'organisation courante.
     *
     * @param journalId UUID du journal.
     * @returns Les métadonnées du journal.
     * @throws ApiError si le journal est introuvable/hors portée ou si
     *   `accounting.read` est absent.
     * @example
     *   const journal = await ledgerApi.journals.getById(journalId);
     */
    getById: (journalId: string): Promise<JournalsControllerFindByIdResponse> =>
      http.get(LEDGER_BACKEND.journals.byId(journalId)),

    /**
     * Crée un journal dans le plan sélectionné par l'organisation.
     *
     * Le code doit être unique dans l'organisation; la validation du DTO et
     * la clé d'idempotence sont prises en charge par le client partagé.
     *
     * @param body Code, libellé et type fonctionnel du journal.
     * @returns Le journal créé.
     * @throws ApiError si les données sont invalides, si le code existe déjà
     *   ou si `accounting.write` est absent.
     * @example
     *   const journal = await ledgerApi.journals.create({
     *     code: 'OD',
     *     label: 'Opérations diverses',
     *     kind: 'general',
     *   });
     */
    create: (body: CreateJournalRequest): Promise<JournalsControllerCreateResponse> =>
      http.post(LEDGER_BACKEND.journals.collection, body),

    /**
     * Met à jour les champs modifiables d'un journal.
     *
     * Le type fonctionnel ne peut pas changer après la première écriture;
     * l'état actif peut être ajusté selon les règles du backend.
     *
     * @param journalId UUID du journal à modifier.
     * @param body Champs partiels du journal.
     * @returns Le journal mis à jour.
     * @throws ApiError si le journal est introuvable, si une règle d'intégrité
     *   bloque la modification ou si `accounting.write` est absent.
     * @example
     *   const updated = await ledgerApi.journals.update(journalId, {
     *     label: 'Opérations diverses',
     *   });
     */
    update: (
      journalId: string,
      body: UpdateJournalRequest,
    ): Promise<JournalsControllerUpdateResponse> =>
      http.patch(LEDGER_BACKEND.journals.byId(journalId), body),

    /**
     * Supprime un journal uniquement lorsqu'aucune écriture ne le référence.
     *
     * @param journalId UUID du journal vide à supprimer.
     * @returns Une promesse résolue après la réponse HTTP sans contenu.
     * @throws ApiError si le journal est introuvable, utilisé par une écriture
     *   ou si `accounting.write` est absent.
     * @example
     *   await ledgerApi.journals.delete(journalId);
     */
    delete: (journalId: string): Promise<void> =>
      http.delete(LEDGER_BACKEND.journals.byId(journalId)),
  },

  /**
   * Écritures de journal organisationnelles.
   *
   * Les méthodes de mutation correspondent au flux de cycle de vie explicite :
   * création en brouillon, validation/posting, extourne et suppression du
   * brouillon. La génération depuis Accounting n'est pas une méthode API.
   */
  journalEntries: {
    /**
     * Liste les écritures de journal de l'organisation, avec leurs lignes.
     *
     * @param query Filtres de statut, journal, dates et pagination.
     * @returns La page d'écritures de journal et son curseur éventuel.
     * @throws ApiError si les filtres sont invalides ou si `accounting.read`
     *   est absent.
     * @example
     *   const page = await ledgerApi.journalEntries.list({
     *     status: 'posted',
     *     limit: 25,
     *   });
     */
    list: (
      query: JournalEntriesControllerListQuery = {},
    ): Promise<JournalEntriesControllerListResponse> =>
      http.get(LEDGER_BACKEND.journalEntries.collection, { query: { ...query } }),

    /**
     * Consulte une écriture de journal et toutes ses lignes.
     *
     * @param entryId UUID de l'écriture.
     * @returns L'écriture et ses lignes ordonnées.
     * @throws ApiError si l'écriture est introuvable/hors organisation ou si
     *   `accounting.read` est absent.
     * @example
     *   const entry = await ledgerApi.journalEntries.getById(entryId);
     */
    getById: (entryId: string): Promise<JournalEntriesControllerFindByIdResponse> =>
      http.get(LEDGER_BACKEND.journalEntries.byId(entryId)),

    /**
     * Crée atomiquement une écriture manuelle et ses lignes au statut brouillon.
     *
     * Chaque ligne doit comporter un débit ou un crédit non nul, mais pas les
     * deux. L'équilibre et la période ouverte sont vérifiés lors du posting.
     *
     * @param body En-tête et lignes de l'écriture à créer.
     * @returns L'écriture brouillon créée avec ses lignes.
     * @throws ApiError si le journal, les comptes, les montants ou les lignes
     *   sont invalides, ou si `accounting.write` est absent.
     * @example
     *   const draft = await ledgerApi.journalEntries.create({
     *     journalId,
     *     entryDate: '2026-12-05',
     *     description: 'Constatation comptable',
     *     lines,
     *   });
     */
    create: (body: CreateJournalEntryRequest): Promise<JournalEntriesControllerCreateResponse> =>
      http.post(LEDGER_BACKEND.journalEntries.collection, body),

    /**
     * Poste une écriture brouillon dans le grand livre.
     *
     * L'API vérifie l'équilibre, la période ouverte et l'état des comptes;
     * après le posting, l'écriture et ses lignes sont immuables.
     *
     * @param entryId UUID de l'écriture brouillon.
     * @returns L'écriture postée.
     * @throws ApiError si l'écriture n'est pas postable, déséquilibrée, dans
     *   une période fermée ou si `accounting.validate` est absent.
     * @example
     *   const posted = await ledgerApi.journalEntries.post(entryId);
     */
    post: (entryId: string): Promise<JournalEntriesControllerPostResponse> =>
      http.post(LEDGER_BACKEND.journalEntries.post(entryId)),

    /**
     * Crée et poste la contrepassation d'une écriture déjà postée.
     *
     * L'écriture source est marquée comme extournée; les écritures provenant
     * d'une source métier suivent plutôt le flux de correction de cette source.
     *
     * @param entryId UUID de l'écriture postée à extourner.
     * @param body Motif et données demandées par le contrat d'extourne.
     * @returns L'écriture de contrepassation créée.
     * @throws ApiError si l'écriture source n'est pas extournable, si sa
     *   période ou ses données l'interdisent, ou si `accounting.validate`
     *   est absent.
     * @example
     *   const reversal = await ledgerApi.journalEntries.reverse(entryId, {
     *     reversalDate: '2026-12-05',
     *     reason: 'Correction d’imputation',
     *   });
     */
    reverse: (
      entryId: string,
      body: ReverseJournalEntryRequest,
    ): Promise<JournalEntriesControllerReverseResponse> =>
      http.post(LEDGER_BACKEND.journalEntries.reverse(entryId), body),

    /**
     * Supprime un brouillon saisi manuellement et non comptabilisé.
     *
     * Une écriture postée ou reliée à une source métier n'est pas supprimable.
     *
     * @param entryId UUID du brouillon à supprimer.
     * @returns Une promesse résolue après la réponse HTTP sans contenu.
     * @throws ApiError si l'écriture est introuvable, non supprimable ou si
     *   `accounting.write` est absent.
     * @example
     *   await ledgerApi.journalEntries.deleteDraft(entryId);
     */
    deleteDraft: (entryId: string): Promise<void> =>
      http.delete(LEDGER_BACKEND.journalEntries.byId(entryId)),

    /**
     * Consulte la balance générale du plan comptable sélectionné.
     *
     * Les montants agrègent les écritures postées et extournées en devise de
     * base. Les bornes de dates fournies sont inclusives.
     *
     * @param query Filtres de date facultatifs définis par OpenAPI.
     * @returns Soldes débiteurs/créditeurs par compte et totaux de balance.
     * @throws ApiError si les dates sont invalides, si aucun plan n'est
     *   sélectionné ou si `accounting.read` est absent.
     * @example
     *   const balance = await ledgerApi.journalEntries.trialBalance({
     *     from: '2026-01-01',
     *     to: '2026-12-31',
     *   });
     */
    trialBalance: (
      query: JournalEntriesControllerGetTrialBalanceQuery = {},
    ): Promise<JournalEntriesControllerGetTrialBalanceResponse> =>
      http.get(LEDGER_BACKEND.journalEntries.trialBalance, { query: { ...query } }),
  },

  /**
   * Lignes du grand livre.
   *
   * Les routes sont en lecture seule : les lignes sont produites par le
   * posting des écritures afin de préserver l'intégrité de la partie double.
   */
  journalLines: {
    /**
     * Liste les lignes de journal visibles par l'organisation courante.
     *
     * Les lignes sont en lecture seule et peuvent être filtrées par écriture;
     * la pagination suit le curseur fourni par le serveur.
     *
     * @param query Filtre facultatif par écriture et paramètres de pagination.
     * @returns La page de lignes de journal et son curseur éventuel.
     * @throws ApiError si le filtre est invalide ou si `accounting.read` est absent.
     * @example
     *   const page = await ledgerApi.journalLines.list({
     *     journalEntryId: entryId,
     *     limit: 100,
     *   });
     */
    list: (
      query: JournalLinesControllerListQuery = {},
    ): Promise<JournalLinesControllerListResponse> =>
      http.get(LEDGER_BACKEND.journalLines.collection, { query: { ...query } }),

    /**
     * Liste les lignes d'une écriture de journal précise.
     *
     * Le serveur vérifie que l'écriture appartient à l'organisation active.
     *
     * @param entryId UUID de l'écriture dont les lignes sont demandées.
     * @param query Paramètres de pagination définis par le contrat OpenAPI.
     * @returns La page de lignes de cette écriture.
     * @throws ApiError si l'écriture n'existe pas dans l'organisation, si la
     *   query est invalide ou si `accounting.read` est absent.
     * @example
     *   const lines = await ledgerApi.journalLines.listForEntry(entryId, {
     *     limit: 100,
     *   });
     */
    listForEntry: (
      entryId: string,
      query: JournalLinesControllerListForEntryQuery = {},
    ): Promise<JournalLinesControllerListForEntryResponse> =>
      http.get(LEDGER_BACKEND.journalLines.forEntry(entryId), { query: { ...query } }),
  },
} as const;

/** Type public de la façade, utile aux adaptateurs et tests consommateurs. */
export type LedgerApi = typeof ledgerApi;
