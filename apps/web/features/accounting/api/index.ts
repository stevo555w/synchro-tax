/**
 * Rôle : façade HTTP des ressources du module Accounting : opérations métier,
 * référentiels plateforme et plans comptables versionnés. Les plans restent
 * servis par les routes backend de préfixes `/v1/platform/ledger` et `/v1/ledger`,
 * mais leur API frontend appartient au
 * domaine Accounting. Les journaux, écritures de journal, lignes et comptes
 * du grand livre restent exposés par la feature `ledger`.
 *
 * **Périmètre couvert** :
 *
 *   **Org-scoped** (context posé par `OrganizationGuard` côté backend) :
 *
 *   - `businessParties` — tiers clients / fournisseurs.
 *      - `GET    /v1/accounting/business-parties` — liste paginée.
 *      - `GET    /v1/accounting/business-parties/:id` — détail.
 *      - `POST   /v1/accounting/business-parties` — création.
 *      - `PATCH  /v1/accounting/business-parties/:id` — mise à jour.
 *      - `DELETE /v1/accounting/business-parties/:id` — soft-disable.
 *
 *   - `categories` — catégories Accounting propres à l'organisation.
 *      - `GET    /v1/accounting/categories`
 *      - `GET    /v1/accounting/categories/:id`
 *      - `POST   /v1/accounting/categories`
 *      - `PATCH  /v1/accounting/categories/:id`
 *      - `DELETE /v1/accounting/categories/:id`
 *
 *   - `documentSequences` — aperçu d'une séquence documentaire.
 *      - `GET    /v1/accounting/document-sequences/peek`
 *
 *   - `entries` — écritures métier de recettes et dépenses.
 *      - `GET    /v1/accounting/entries` — liste paginée.
 *      - `GET    /v1/organizations/:organizationId/accounting/entries/dashboard` — agrégations.
 *      - `GET    /v1/accounting/entries/duplicates` — détection doublons.
 *      - `GET    /v1/accounting/entries/:id` — détail.
 *      - `POST   /v1/accounting/entries` — création (draft).
 *      - `POST   /v1/accounting/entries/:id/validate` — draft → validated.
 *      - `POST   /v1/accounting/entries/:id/correct` — validated → corrected.
 *      - `POST   /v1/accounting/entries/:id/cancel` — validation → cancelled.
 *
 *   - `periods` — périodes comptables.
 *      - `GET    /v1/accounting/periods`
 *      - `GET    /v1/accounting/periods/:id`
 *      - `POST   /v1/accounting/periods`
 *      - `POST   /v1/accounting/periods/:id/close`
 *
 *   **Plateforme** (contexte comptable, permission
 *   `platform.manage_references`) :
 *
 *   - `accountPlans` — référentiels comptables versionnés.
 *      - `GET/POST /v1/platform/ledger/accounts/plans`
 *      - `GET/PATCH/DELETE /v1/platform/ledger/accounts/plans/:id`
 *      - `POST /v1/platform/ledger/accounts/plans/:id/validate`
 *      - `GET /v1/ledger/accounts/plans` et `/current`
 *      - `GET /v1/ledger/accounts/plans/catalog`
 *      - `POST /v1/ledger/accounts/plans/:id/select`
 *
 *   - `platformCategories` — administration des catégories comptables.
 *      - `GET    /v1/platform/accounting/categories`
 *      - `GET    /v1/platform/accounting/categories/:id`
 *      - `POST   /v1/platform/accounting/categories`
 *      - `PATCH  /v1/platform/accounting/categories/:id`
 *      - `DELETE /v1/platform/accounting/categories/:id`
 *
 * Les opérations de cette façade portent les écritures métier de recettes et
 * dépenses (`/v1/accounting/entries`); elles ne couvrent pas les journaux
 * comptables (`/v1/ledger/journals/entries`), qui appartiennent à la feature
 * Ledger. Les plans comptables sont la seule ressource aux routes Ledger
 * volontairement détenue par cette façade Accounting.
 *
 * **Suppressions** — la sémantique dépend de la ressource : certaines
 *   routes désactivent logiquement, d'autres suppriment une ressource
 *   uniquement si elle est encore vide ou à l'état brouillon. Consulter la
 *   JSDoc de la méthode concernée avant d'exposer une action destructive.
 *
 * Dépend de :
 *   - `@/lib/api/client` (`http`)
 *   - `@workspace/contracts` (types OpenAPI)
 *
 * Utilisé par :
 *   - `features/accounting/hooks/index.ts`
 *   - `features/accounting/{business-parties,categories,entries,periods}/api.ts`
 *     (façades compatibles par ressource, si présentes)
 *
 * Migrations d'origine :
 *   - `0005_accounting` (business_parties, accounting_categories,
 *     accounting_entries, accounting_periods, document_sequences)
 *   - `0005_ledger` (account_plans)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 *   - `0035_platform_accounting_categories` (platform.manage_references)
 */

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

  // ─── Plans comptables versionnés (routes Ledger) ────────────────
  AccountPlansControllerCatalogQuery,
  AccountPlansControllerCatalogResponse,
  AccountPlansControllerCurrentResponse,
  AccountPlansControllerListQuery,
  AccountPlansControllerListResponse,
  AccountPlansControllerSelectResponse,
  CreateAccountPlanRequest,
  PlatformAccountPlansControllerCreateResponse,
  PlatformAccountPlansControllerFindByIdResponse,
  PlatformAccountPlansControllerListQuery,
  PlatformAccountPlansControllerListResponse,
  PlatformAccountPlansControllerUpdateResponse,
  PlatformAccountPlansControllerValidateResponse,
  UpdateAccountPlanRequest,
} from '@workspace/contracts';

import { http } from '@/lib/api/client';

// ════════════════════════════════════════════════════════════════════════════
// CHEMINS BACKEND (constants privées)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Segments d'URL des endpoints Accounting et des plans comptables versionnés.
 * Ces derniers conservent les préfixes backend `/v1/platform/ledger` et
 * `/v1/ledger`.
 *
 * ⚠️ **`encodeURIComponent` systématique** — `:id` est un UUID, mais
 *    on encode par défense en profondeur (protection contre les IDs
 *    malformés fournis par un caller buggé).
 */
export const ACCOUNTING_BACKEND = {
  // ─── Plans comptables versionnés ─────────────────────────────────
  accountPlans: {
    /** Collection de plans globaux (GET liste, POST brouillon). */
    platform: '/v1/platform/ledger/accounts/plans',
    /** Collection des plans accessibles à l'organisation courante. */
    organization: '/v1/ledger/accounts/plans',
    /** Catalogue filtré par pays, disponible avant création d'organisation. */
    catalog: '/v1/ledger/accounts/plans/catalog',
    /** Plan actuellement affecté à l'organisation courante. */
    current: '/v1/ledger/accounts/plans/current',
    /** Affecte un plan validé à l'organisation courante. */
    select: (planId: string) => `/v1/ledger/accounts/plans/${encodeURIComponent(planId)}/select`,
    /** Détail ou mutation d'un plan plateforme. */
    platformById: (planId: string) =>
      `/v1/platform/ledger/accounts/plans/${encodeURIComponent(planId)}`,
    /** Valide un brouillon plateforme. */
    validate: (planId: string) =>
      `/v1/platform/ledger/accounts/plans/${encodeURIComponent(planId)}/validate`,
  },

  // ─── Tiers ────────────────────────────────────────────────────────
  businessParties: {
    /** `GET` (liste) / `POST` (création). */
    collection: '/v1/accounting/business-parties',
    /** `GET` / `PATCH` / `DELETE` par UUID. */
    byId: (id: string) => `/v1/accounting/business-parties/${encodeURIComponent(id)}`,
  },

  // ─── Catégories org-scoped ───────────────────────────────────────
  categories: {
    /** `GET` (liste) / `POST` (création). */
    collection: '/v1/accounting/categories',
    /** `GET` / `PATCH` / `DELETE` par UUID. */
    byId: (id: string) => `/v1/accounting/categories/${encodeURIComponent(id)}`,
  },

  // ─── Séquences documentaires ─────────────────────────────────────
  documentSequences: {
    /**
     * `GET /peek` — aperçu du prochain numéro sans incrémenter.
     *
     * ⚠️ Pas d'endpoint HTTP d'incrément : la fonction SQL
     *    `next_sequence_value` est appelée directement par le
     *    service métier dans sa propre transaction.
     */
    peek: '/v1/accounting/document-sequences/peek',
  },

  // ─── Écritures ───────────────────────────────────────────────────
  entries: {
    /** `GET` (liste) / `POST` (création draft). */
    collection: '/v1/accounting/entries',
    /** `GET` (détail) par UUID. */
    byId: (id: string) => `/v1/accounting/entries/${encodeURIComponent(id)}`,
    /** `GET` — agrégations avec contexte d’organisation explicite. */
    organizationDashboard: (organizationId: string) =>
      `/v1/organizations/${encodeURIComponent(organizationId)}/accounting/entries/dashboard`,
    /** `GET` — détection des écritures potentiellement dupliquées. */
    duplicates: '/v1/accounting/entries/duplicates',
    /** `POST` — draft → validated. */
    validate: (id: string) => `/v1/accounting/entries/${encodeURIComponent(id)}/validate`,
    /** `POST` — validated → corrected (crée une nouvelle ligne). */
    correct: (id: string) => `/v1/accounting/entries/${encodeURIComponent(id)}/correct`,
    /** `POST` — validated|corrected → cancelled. */
    cancel: (id: string) => `/v1/accounting/entries/${encodeURIComponent(id)}/cancel`,
  },

  // ─── Périodes ────────────────────────────────────────────────────
  periods: {
    /** `GET` (liste) / `POST` (ouverture). */
    collection: '/v1/accounting/periods',
    /** `GET` (détail) par UUID. */
    byId: (id: string) => `/v1/accounting/periods/${encodeURIComponent(id)}`,
    /** `POST` — open → closed (terminal). */
    close: (id: string) => `/v1/accounting/periods/${encodeURIComponent(id)}/close`,
  },

  // ─── Catégories plateforme ───────────────────────────────────────
  platformCategories: {
    /** `GET` (liste) / `POST` (création système ou org). */
    collection: '/v1/platform/accounting/categories',
    /** `GET` / `PATCH` / `DELETE` par UUID. */
    byId: (id: string) => `/v1/platform/accounting/categories/${encodeURIComponent(id)}`,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// FAÇADE API
// ════════════════════════════════════════════════════════════════════════════

/**
 * Façade API des opérations métier Accounting, des plans comptables
 * versionnés et des catégories gérées par la plateforme.
 *
 * Les méthodes de `accountPlans` appellent les routes Ledger de gestion des
 * référentiels; les journaux, comptes et écritures du grand livre restent
 * dans `features/ledger/api`.
 *
 * ⚠️ **Import recommandé** — `import { accountingApi } from
 *    '@/features/accounting/api'`. Ne PAS appeler `http` directement
 *    depuis les composants/hooks.
 *
 * @example Lister les tiers paginés
 *   ```ts
 *   const page = await accountingApi.businessParties.list({
 *     limit: 50,
 *     q: 'acme',
 *   });
 *   ```
 *
 * @example Valider une écriture
 *   ```ts
 *   const updated = await accountingApi.entries.validate(entryId, {});
 *   ```
 *
 * @example Lister le catalogue plateforme des plans
 *   ```ts
 *   const page = await accountingApi.accountPlans.platform.list({
 *     status: 'draft',
 *     limit: 25,
 *   });
 *   ```
 */
export const accountingApi = {
  // ══════════════════════════════════════════════════════════════════════════
  // TIERS (org-scoped)
  // ══════════════════════════════════════════════════════════════════════════

  businessParties: {
    /**
     * `GET /v1/accounting/business-parties` — liste paginée des tiers.
     *
     * Filtres supportés (query OpenAPI) :
     *   - `q` — recherche textuelle sur `name`, `email`, `tax_identifier` ;
     *   - `isCustomer` / `isSupplier` — filtre par flag ;
     *   - `isActive` — inclure les tiers archivés ;
     *   - `cursor`, `limit` — pagination keyset.
     *
     * @param query Filtres + pagination ; `{}` retourne la première page.
     * @returns `BusinessPartiesControllerListResponse` (`{ items, nextCursor }`).
     * @throws `ApiError` — 400 query invalide ; 401 sans session ; 403
     *   permission `accounting.read` requise.
     */
    list: (
      query: BusinessPartiesControllerListQuery = {},
    ): Promise<BusinessPartiesControllerListResponse> =>
      http.get<BusinessPartiesControllerListResponse>(
        ACCOUNTING_BACKEND.businessParties.collection,
        { query },
      ),

    /**
     * `GET /v1/accounting/business-parties/:id` — détail d'un tiers.
     *
     * @param id UUID du tiers.
     * @returns `BusinessPartyResponse`.
     * @throws `ApiError` — 401 ; 403 ; 404 si introuvable ou hors org.
     */
    getById: (id: string): Promise<BusinessPartyResponse> =>
      http.get<BusinessPartyResponse>(ACCOUNTING_BACKEND.businessParties.byId(id)),

    /**
     * `POST /v1/accounting/business-parties` — crée un tiers.
     *
     * ⚠️ `isCustomer` et `isSupplier` — au moins UN des deux doit être
     *    `true` (CHECK DB `business_parties_has_role`). Un tiers peut
     *    être les deux à la fois.
     *
     * ⚠️ `userId` optionnel — si renseigné, le tiers est lié à un
     *    compte utilisateur. Le user voit ses propres factures/paiements
     *    (via RLS), mais n'a AUCUN droit sur l'organisation.
     *
     * ⚠️ Unicité métier — `(organization_id, identifier_hash)` :
     *    un même NIU/RCCM ne peut pas être enregistré deux fois.
     *
     * @param body `CreateBusinessPartyRequest`.
     * @returns `BusinessPartyResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 body invalide ; 401 ; 403 ; 409 si un
     *   tiers avec le même identifiant existe déjà dans l'org.
     */
    create: (body: CreateBusinessPartyRequest): Promise<BusinessPartyResponse> =>
      http.post<BusinessPartyResponse>(ACCOUNTING_BACKEND.businessParties.collection, body),

    /**
     * `PATCH /v1/accounting/business-parties/:id` — mise à jour partielle.
     *
     * @param id   UUID du tiers.
     * @param body `UpdateBusinessPartyRequest` — champs modifiables.
     * @returns `BusinessPartyResponse` mis à jour.
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409 (conflit identifiant).
     */
    update: (id: string, body: UpdateBusinessPartyRequest): Promise<BusinessPartyResponse> =>
      http.patch<BusinessPartyResponse>(ACCOUNTING_BACKEND.businessParties.byId(id), body),

    /**
     * `DELETE /v1/accounting/business-parties/:id` — **soft-disable**.
     *
     * ⚠️ **Soft-delete uniquement** — le backend bascule `is_active =
     *    false` (jamais de suppression physique). Les factures
     *    référençantes restent lisibles (FK NO ACTION).
     *
     * ⚠️ **HTTP 204 No Content** — pas de body de réponse.
     *
     * @param id UUID du tiers.
     * @returns `void` (204).
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    delete: (id: string): Promise<void> =>
      http.delete<void>(ACCOUNTING_BACKEND.businessParties.byId(id)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // CATÉGORIES (org-scoped)
  // ══════════════════════════════════════════════════════════════════════════

  categories: {
    /**
     * `GET /v1/accounting/categories` — liste paginée des catégories
     * **accessibles** à l'organisation (système + propres à l'org).
     *
     * Filtres supportés :
     *   - `q` — recherche textuelle sur `code`, `label` ;
     *   - `kind` — `income` / `expense` ;
     *   - `isActive` — inclure les catégories désactivées ;
     *   - `includeSystem` — inclure les catégories système (défaut `true`) ;
     *   - `cursor`, `limit`.
     *
     * @param query Filtres + pagination ; `{}` = première page.
     * @returns `AccountingCategoriesControllerListResponse`.
     * @throws `ApiError` — 400 ; 401 ; 403 permission `accounting.read`.
     */
    list: (
      query: AccountingCategoriesControllerListQuery = {},
    ): Promise<AccountingCategoriesControllerListResponse> =>
      http.get<AccountingCategoriesControllerListResponse>(
        ACCOUNTING_BACKEND.categories.collection,
        { query },
      ),

    /**
     * `GET /v1/accounting/categories/:id` — détail d'une catégorie.
     *
     * @param id UUID de la catégorie.
     * @returns `AccountingCategoryResponse`.
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    getById: (id: string): Promise<AccountingCategoryResponse> =>
      http.get<AccountingCategoryResponse>(ACCOUNTING_BACKEND.categories.byId(id)),

    /**
     * `POST /v1/accounting/categories` — crée une catégorie **propre à
     * l'organisation** (pas système).
     *
     * ⚠️ **`kind` immuable** — `income` ou `expense`, une fois défini
     *    ne peut pas changer.
     *
     * ⚠️ **`code` immuable** — le code reste fixe (PK logique côté
     *    métier).
     *
     * ⚠️ Pour créer une catégorie **système** (partagée), utiliser
     *    `platformCategories.create` (permission
     *    `platform.manage_references`).
     *
     * @param body `CreateAccountingCategoryRequest`.
     * @returns `AccountingCategoryResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 body invalide ; 401 ; 403 ; 409 si
     *   `(organization_id, kind, code)` existe déjà.
     */
    create: (body: CreateAccountingCategoryRequest): Promise<AccountingCategoryResponse> =>
      http.post<AccountingCategoryResponse>(ACCOUNTING_BACKEND.categories.collection, body),

    /**
     * `PATCH /v1/accounting/categories/:id` — mise à jour partielle.
     *
     * ⚠️ Seuls `label` et `isActive` sont modifiables. `kind`, `code`
     *    et `isSystem` sont IMMUABLES.
     *
     * ⚠️ `isActive: false` désactive la catégorie sans effacer les
     *    écritures historiques.
     *
     * @param id   UUID de la catégorie.
     * @param body `UpdateAccountingCategoryRequest`.
     * @returns `AccountingCategoryResponse` mis à jour.
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409 si catégorie système.
     */
    update: (
      id: string,
      body: UpdateAccountingCategoryRequest,
    ): Promise<AccountingCategoryResponse> =>
      http.patch<AccountingCategoryResponse>(ACCOUNTING_BACKEND.categories.byId(id), body),

    /**
     * `DELETE /v1/accounting/categories/:id` — hard delete.
     *
     * ⚠️ **Refusé par le backend** si :
     *   - la catégorie est **système** (`isSystem = true`) → 409 ;
     *   - la catégorie est **référencée** par des écritures → 409.
     *
     * ⚠️ Préférer `update({ isActive: false })` pour un soft-disable.
     *
     * @param id UUID de la catégorie.
     * @returns `void` (204).
     * @throws `ApiError` — 401 ; 403 ; 404 ; 409 (système ou référencée).
     */
    delete: (id: string): Promise<void> =>
      http.delete<void>(ACCOUNTING_BACKEND.categories.byId(id)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // SÉQUENCES DOCUMENTAIRES (org-scoped)
  // ══════════════════════════════════════════════════════════════════════════

  documentSequences: {
    /**
     * `GET /v1/accounting/document-sequences/peek` — aperçu du
     * **prochain numéro** d'une séquence, SANS incrémenter.
     *
     * Cas d'usage — afficher le numéro qui sera attribué avant la
     * validation (preview dans un formulaire, preview dans une liste).
     *
     * ⚠️ **Pas d'incrément HTTP** — l'incrément est fait par le
     *    service métier via la fonction SQL `next_sequence_value`
     *    (SECURITY DEFINER, pas de trou même en cas d'échec de la
     *    transaction appelante).
     *
     * ⚠️ **Format configurable** — par `key` (`FA` pour factures,
     *    `EC` pour écritures, `DEC` pour déclarations…). La longueur
     *    du padding est paramétrable côté `document_sequences`.
     *
     * @param query `{ key: string; year?: number }` — `key` requis,
     *              `year` optionnel (défaut : année courante).
     * @returns `DocumentSequencesControllerPeekResponse` — contient
     *   le numéro formaté (`nextValue`), le `key`, et l'année.
     * @throws `ApiError` — 400 query invalide ; 401 ; 403.
     */
    peek: (
      query: DocumentSequencesControllerPeekQuery,
    ): Promise<DocumentSequencesControllerPeekResponse> =>
      http.get<DocumentSequencesControllerPeekResponse>(ACCOUNTING_BACKEND.documentSequences.peek, {
        query,
      }),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURES (org-scoped)
  // ══════════════════════════════════════════════════════════════════════════

  entries: {
    /**
     * `GET /v1/accounting/entries` — liste paginée des écritures.
     *
     * Filtres supportés :
     *   - `q` — recherche textuelle (`description`, `entryNumber`) ;
     *   - `kind` — `income` / `expense` ;
     *   - `status` — `draft` / `validated` / `corrected` / `cancelled` ;
     *   - `categoryId`, `partyId`, `financialAccountId` ;
     *   - `entryDateFrom`, `entryDateTo` (ISO date) ;
     *   - `amountMin`, `amountMax` (filtres montant) ;
     *   - `cursor`, `limit`.
     *
     * @param query Filtres + pagination ; `{}` = première page.
     * @returns `AccountingEntriesControllerListResponse`.
     * @throws `ApiError` — 400 ; 401 ; 403 permission `accounting.read`.
     */
    list: (
      query: AccountingEntriesControllerListQuery = {},
    ): Promise<AccountingEntriesControllerListResponse> =>
      http.get<AccountingEntriesControllerListResponse>(ACCOUNTING_BACKEND.entries.collection, {
        query,
      }),

    /**
     * `GET /v1/organizations/:organizationId/accounting/entries/dashboard` — agrégations pour le
     * tableau de bord (cashflow + balance).
     *
     * ⚠️ **Endpoint d'agrégation** — retourne des totaux et séries
     *    temporelles, pas des lignes individuelles. Utiliser
     *    `entries.list` pour la liste.
     *
     * Query requise :
     *   - `periodFrom`, `periodTo` — bornes inclusives (ISO date) ;
     *   - `categoryIds` — filtre facultatif par catégories.
     *
     * @param organizationId UUID de l’organisation ciblée par la route.
     * @param query `AccountingEntriesControllerDashboardQuery`.
     * @returns `AccountingEntriesControllerDashboardResponse`.
     * @throws `ApiError` — 400 ; 401 ; 403.
     */
    dashboard: (
      organizationId: string,
      query: AccountingEntriesControllerDashboardQuery,
    ): Promise<AccountingEntriesControllerDashboardResponse> =>
      http.get<AccountingEntriesControllerDashboardResponse>(
        ACCOUNTING_BACKEND.entries.organizationDashboard(organizationId),
        { query },
      ),

    /**
     * `GET /v1/accounting/entries/duplicates` — détecte les écritures
     * potentiellement dupliquées.
     *
     * ⚠️ **Détection heuristique** — le backend compare des
     *    combinaisons (`entryDate`, `amount`, `kind`, `partyId`) sur
     *    une fenêtre glissante. Chaque groupe retourné contient les
     *    IDs des écritures suspectes.
     *
     * Query requise :
     *   - `periodFrom`, `periodTo` — bornes inclusives (ISO date) ;
     *   - `minOccurrences` — taille minimale du groupe (défaut 2).
     *
     * @param query `AccountingEntriesControllerDuplicatesQuery`.
     * @returns `AccountingEntriesControllerDuplicatesResponse` — liste
     *   de groupes suspects.
     * @throws `ApiError` — 400 ; 401 ; 403.
     */
    duplicates: (
      query: AccountingEntriesControllerDuplicatesQuery,
    ): Promise<AccountingEntriesControllerDuplicatesResponse> =>
      http.get<AccountingEntriesControllerDuplicatesResponse>(
        ACCOUNTING_BACKEND.entries.duplicates,
        { query },
      ),

    /**
     * `GET /v1/accounting/entries/:id` — détail d'une écriture.
     *
     * @param id UUID de l'écriture.
     * @returns `AccountingEntryResponse`.
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    getById: (id: string): Promise<AccountingEntryResponse> =>
      http.get<AccountingEntryResponse>(ACCOUNTING_BACKEND.entries.byId(id)),

    /**
     * `POST /v1/accounting/entries` — crée une écriture en **draft**.
     *
     * ⚠️ **`Idempotency-Key`** — header supporté via
     *    `IdempotencyInterceptor` global. Un retry manuel avec la
     *    même clé évite les doublons.
     *
     * ⚠️ **Statut initial `draft`** — l'écriture n'est PAS comptabilisée
     *    tant qu'elle n'est pas validée via `entries.validate`.
     *
     * ⚠️ **Modifications post-draft** — une fois validée, l'écriture
     *    est immuable. Toute correction passe par `entries.correct`
     *    (crée une nouvelle ligne liée via `correctsEntryId`).
     *
     * @param body `CreateAccountingEntryRequest`.
     * @returns `AccountingEntryResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 body invalide ; 401 ; 403 ; 409 si
     *   période comptable clôturée pour `entryDate`.
     */
    create: (body: CreateAccountingEntryRequest): Promise<AccountingEntryResponse> =>
      http.post<AccountingEntryResponse>(ACCOUNTING_BACKEND.entries.collection, body),

    /**
     * `POST /v1/accounting/entries/:id/validate` — bascule
     * `draft → validated`.
     *
     * ⚠️ **Transition contrôlée** — le trigger DB
     *    `enforce_state_transition` refuse tout autre état de départ
     *    que `draft`. Un `validate` sur `validated` → 409.
     *
     * ⚠️ **Période clôturée** — la validation est refusée si
     *    `entryDate` appartient à une période `closed` (409).
     *
     * @param id   UUID de l'écriture.
     * @returns `AccountingEntryResponse` mis à jour.
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
     */
    validate: (id: string): Promise<AccountingEntryResponse> =>
      http.post<AccountingEntryResponse>(ACCOUNTING_BACKEND.entries.validate(id)),

    /**
     * `POST /v1/accounting/entries/:id/correct` — corrige une
     * écriture (`validated → corrected`).
     *
     * ⚠️ **Sémantique métier** — l'écriture originale passe à
     *    `corrected`, une NOUVELLE écriture est créée avec
     *    `correctsEntryId = <original>`. L'audit trail est préservé.
     *
     * ⚠️ **`correctionReason` OBLIGATOIRE** — motif ≥ 3 chars (CHECK
     *    DB `accounting_entries_correction_reason`). Un body vide
     *    est rejeté.
     *
     * @param id   UUID de l'écriture à corriger.
     * @param body `CorrectAccountingEntryRequest` — contient le motif
     *             + les champs corrigés (nouvelle ligne).
     * @returns `AccountingEntryResponse` — la NOUVELLE écriture
     *   (pas l'originale).
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
     */
    correct: (id: string, body: CorrectAccountingEntryRequest): Promise<AccountingEntryResponse> =>
      http.post<AccountingEntryResponse>(ACCOUNTING_BACKEND.entries.correct(id), body),

    /**
     * `POST /v1/accounting/entries/:id/cancel` — annule une écriture
     * (`validated|corrected → cancelled`).
     *
     * ⚠️ **`cancellationReason` OBLIGATOIRE** — motif ≥ 3 chars
     *    (CHECK DB `accounting_entries_cancelled_trace`).
     *
     * ⚠️ **Écriture utilisée dans une déclaration** — un trigger DB
     *    lève une alerte (`accounting_entries_flag_declarations`).
     *    La déclaration concernée doit être revue.
     *
     * @param id   UUID de l'écriture à annuler.
     * @param body `CancelAccountingEntryRequest` — motif obligatoire.
     * @returns `AccountingEntryResponse` — l'écriture annulée.
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409.
     */
    cancel: (id: string, body: CancelAccountingEntryRequest): Promise<AccountingEntryResponse> =>
      http.post<AccountingEntryResponse>(ACCOUNTING_BACKEND.entries.cancel(id), body),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // PÉRIODES (org-scoped)
  // ══════════════════════════════════════════════════════════════════════════

  periods: {
    /**
     * `GET /v1/accounting/periods` — liste paginée des périodes.
     *
     * Filtres supportés :
     *   - `status` — `open` / `closed` ;
     *   - `fromDate`, `toDate` — chevauchement avec une plage ;
     *   - `cursor`, `limit`.
     *
     * @param query Filtres + pagination.
     * @returns `AccountingPeriodsControllerListResponse`.
     * @throws `ApiError` — 400 ; 401 ; 403.
     */
    list: (
      query: AccountingPeriodsControllerListQuery = {},
    ): Promise<AccountingPeriodsControllerListResponse> =>
      http.get<AccountingPeriodsControllerListResponse>(ACCOUNTING_BACKEND.periods.collection, {
        query,
      }),

    /**
     * `GET /v1/accounting/periods/:id` — détail d'une période.
     *
     * @param id UUID de la période.
     * @returns `AccountingPeriodResponse`.
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    getById: (id: string): Promise<AccountingPeriodResponse> =>
      http.get<AccountingPeriodResponse>(ACCOUNTING_BACKEND.periods.byId(id)),

    /**
     * `POST /v1/accounting/periods` — ouvre une nouvelle période.
     *
     * ⚠️ **Chevauchement refusé** — contrainte EXCLUDE gist
     *    `accounting_periods_no_overlap` → 409 si la période
     *    chevauche une période existante.
     *
     * ⚠️ **Bornes [from, to)** — `to` est EXCLUSIF (sémantique
     *    daterange PostgreSQL).
     *
     * @param body `CreateAccountingPeriodRequest`.
     * @returns `AccountingPeriodResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 ; 401 ; 403 ; 409 si chevauchement.
     */
    create: (body: CreateAccountingPeriodRequest): Promise<AccountingPeriodResponse> =>
      http.post<AccountingPeriodResponse>(ACCOUNTING_BACKEND.periods.collection, body),

    /**
     * `POST /v1/accounting/periods/:id/close` — clôture une période
     * (`open → closed`).
     *
     * ⚠️ **Terminal et irréversible** — décision V1 : aucune
     *    réouverture possible. Toute correction post-clôture passe
     *    par une écriture de correction tracée sur une période
     *    suivante.
     *
     * ⚠️ **Conséquence** — toute écriture validée sur cette période
     *    est verrouillée (aucune nouvelle validation possible).
     *
     * @param id   UUID de la période.
     * @returns `AccountingPeriodResponse` mis à jour.
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404 ; 409 (déjà clôturée
     *   ou écritures draft en attente).
     */
    close: (id: string): Promise<AccountingPeriodResponse> =>
      http.post<AccountingPeriodResponse>(ACCOUNTING_BACKEND.periods.close(id)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // CATÉGORIES PLATEFORME (admin plateforme)
  // ══════════════════════════════════════════════════════════════════════════

  platformCategories: {
    /**
     * `GET /v1/platform/accounting/categories` — liste **toutes
     * portées** (système + org).
     *
     * ⚠️ **Permission `platform.manage_references`** requise.
     *
     * Filtres supportés :
     *   - `q` — recherche textuelle ;
     *   - `kind` — `income` / `expense` ;
     *   - `isSystem` — `true` (système) / `false` (org) ;
     *   - `organizationId` — filtrer par org propriétaire ;
     *   - `isActive`, `cursor`, `limit`.
     *
     * @param query Filtres + pagination.
     * @returns `PlatformAccountingCategoriesControllerListResponse`.
     * @throws `ApiError` — 401 ; 403 `platform.manage_references`.
     */
    list: (
      query: PlatformAccountingCategoriesControllerListQuery = {},
    ): Promise<PlatformAccountingCategoriesControllerListResponse> =>
      http.get<PlatformAccountingCategoriesControllerListResponse>(
        ACCOUNTING_BACKEND.platformCategories.collection,
        { query },
      ),

    /**
     * `GET /v1/platform/accounting/categories/:id` — détail cross-org.
     *
     * @param id UUID de la catégorie.
     * @returns `AccountingCategoryResponse`.
     * @throws `ApiError` — 401 ; 403 ; 404.
     */
    getById: (id: string): Promise<AccountingCategoryResponse> =>
      http.get<AccountingCategoryResponse>(ACCOUNTING_BACKEND.platformCategories.byId(id)),

    /**
     * `POST /v1/platform/accounting/categories` — crée une catégorie
     * **système** (`isSystem = true`, `organizationId = null`) OU
     * une catégorie **propre à une org** (délégation admin).
     *
     * ⚠️ **Différence avec `categories.create` (org-scoped)** — ici
     *    l'admin plateforme peut créer des catégories système
     *    partagées ET des catégories pour n'importe quelle org.
     *
     * @param body `CreatePlatformAccountingCategoryRequest`.
     * @returns `AccountingCategoryResponse` créé (HTTP 201).
     * @throws `ApiError` — 400 ; 401 ; 403 ; 409 (code dupliqué).
     */
    create: (body: CreatePlatformAccountingCategoryRequest): Promise<AccountingCategoryResponse> =>
      http.post<AccountingCategoryResponse>(ACCOUNTING_BACKEND.platformCategories.collection, body),

    /**
     * `PATCH /v1/platform/accounting/categories/:id` — mise à jour
     * (label, isActive). Les catégories système restent modifiables
     * (label uniquement) ; `kind` / `code` / `isSystem` immuables.
     *
     * @param id   UUID de la catégorie.
     * @param body `UpdateAccountingCategoryRequest`.
     * @returns `AccountingCategoryResponse` mis à jour.
     * @throws `ApiError` — 400 ; 401 ; 403 ; 404.
     */
    update: (
      id: string,
      body: UpdateAccountingCategoryRequest,
    ): Promise<AccountingCategoryResponse> =>
      http.patch<AccountingCategoryResponse>(ACCOUNTING_BACKEND.platformCategories.byId(id), body),

    /**
     * `DELETE /v1/platform/accounting/categories/:id` — suppression.
     *
     * ⚠️ **Refusé** si la catégorie est **système** OU **référencée**
     *    par des écritures (409).
     *
     * @param id UUID de la catégorie.
     * @returns `void` (204).
     * @throws `ApiError` — 401 ; 403 ; 404 ; 409.
     */
    delete: (id: string): Promise<void> =>
      http.delete<void>(ACCOUNTING_BACKEND.platformCategories.byId(id)),
  },

  // ══════════════════════════════════════════════════════════════════════════
  // PLANS COMPTABLES VERSIONNÉS (routes backend Ledger)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Gestion des plans globaux et affectation organisationnelle.
   *
   * Bien que les endpoints portent le préfixe backend `/ledger`, cette
   * ressource est exposée ici car le plan comptable configure le module
   * Accounting. L'affectation initiale et le bootstrap associé sont exécutés
   * atomiquement par l'API; le navigateur ne crée pas séparément les journaux
   * ou les correspondances de catégories.
   */
  accountPlans: {
    /** Opérations réservées à l'administration du référentiel plateforme. */
    platform: {
      /**
       * Liste les plans comptables globaux gérés par la plateforme.
       *
       * @param query Filtres de statut, pays, texte et pagination OpenAPI.
       * @returns Une page des plans et le curseur suivant éventuel.
       * @throws ApiError si la query est invalide, la session absente ou si
       *   le rôle plateforme / `platform.manage_references` manque.
       * @example
       *   const page = await accountingApi.accountPlans.platform.list({
       *     status: 'draft',
       *     limit: 25,
       *   });
       */
      list: (
        query: PlatformAccountPlansControllerListQuery = {},
      ): Promise<PlatformAccountPlansControllerListResponse> =>
        http.get(ACCOUNTING_BACKEND.accountPlans.platform, { query: { ...query } }),

      /**
       * Consulte un plan comptable plateforme par identifiant.
       *
       * @param planId UUID du plan.
       * @returns Le plan avec son statut et ses métadonnées de validation.
       * @throws ApiError si l'accès plateforme est refusé ou si le plan
       *   n'existe pas.
       * @example
       *   const plan = await accountingApi.accountPlans.platform.getById(planId);
       */
      getById: (planId: string): Promise<PlatformAccountPlansControllerFindByIdResponse> =>
        http.get(ACCOUNTING_BACKEND.accountPlans.platformById(planId)),

      /**
       * Crée un plan comptable global au statut brouillon.
       *
       * Le code et la version identifient durablement le référentiel.
       *
       * @param body Identité et métadonnées initiales du plan.
       * @returns Le plan créé.
       * @throws ApiError si le corps est invalide, si le couple code/version
       *   existe déjà ou si l'accès plateforme est refusé.
       * @example
       *   const draft = await accountingApi.accountPlans.platform.create({
       *     code: 'SYSCOHADA',
       *     version: '2026',
       *     name: 'SYSCOHADA révisé',
       *   });
       */
      create: (
        body: CreateAccountPlanRequest,
      ): Promise<PlatformAccountPlansControllerCreateResponse> =>
        http.post(ACCOUNTING_BACKEND.accountPlans.platform, body),

      /**
       * Met à jour les champs modifiables d'un plan brouillon.
       *
       * Le code et la version restent immuables après création.
       *
       * @param planId UUID du plan brouillon.
       * @param body Champs modifiables à mettre à jour.
       * @returns Le plan après mise à jour.
       * @throws ApiError si le plan n'existe pas, n'est plus un brouillon,
       *   si les champs sont invalides ou si l'accès plateforme est refusé.
       * @example
       *   const updated = await accountingApi.accountPlans.platform.update(planId, {
       *     name: 'SYSCOHADA révisé - édition 2026',
       *   });
       */
      update: (
        planId: string,
        body: UpdateAccountPlanRequest,
      ): Promise<PlatformAccountPlansControllerUpdateResponse> =>
        http.patch(ACCOUNTING_BACKEND.accountPlans.platformById(planId), body),

      /**
       * Valide et publie un plan comptable brouillon.
       *
       * Le backend impose une source officielle documentée et un validateur
       * distinct du créateur; le plan validé devient immuable.
       *
       * @param planId UUID du plan à valider.
       * @returns Le plan désormais validé.
       * @throws ApiError si une condition de validation manque, si le plan
       *   n'existe pas ou si l'accès plateforme est refusé.
       * @example
       *   const validated = await accountingApi.accountPlans.platform.validate(planId);
       */
      validate: (planId: string): Promise<PlatformAccountPlansControllerValidateResponse> =>
        http.post(ACCOUNTING_BACKEND.accountPlans.validate(planId)),

      /**
       * Supprime un plan encore au statut brouillon.
       *
       * La suppression est refusée si des enregistrements référencent déjà le
       * plan; un plan validé ne peut pas être supprimé.
       *
       * @param planId UUID du plan brouillon à supprimer.
       * @returns Promesse résolue après la réponse HTTP sans contenu.
       * @throws ApiError si le plan est introuvable, non supprimable ou si
       *   l'accès plateforme est refusé.
       * @example
       *   await accountingApi.accountPlans.platform.deleteDraft(planId);
       */
      deleteDraft: (planId: string): Promise<void> =>
        http.delete(ACCOUNTING_BACKEND.accountPlans.platformById(planId)),
    },

    /** Lectures et sélection dans le contexte de l'organisation active. */
    organization: {
      /**
       * Liste les plans validés accessibles à l'organisation courante.
       *
       * Seuls les plans supranationaux ou compatibles avec le pays de
       * l'organisation sont retournés.
       *
       * @param query Recherche textuelle et pagination keyset.
       * @returns Une page des plans accessibles et son curseur éventuel.
       * @throws ApiError si les filtres sont invalides, si le contexte
       *   d'organisation est absent ou si `accounting.read` manque.
       * @example
       *   const plans = await accountingApi.accountPlans.organization.list({
       *     q: 'OHADA',
       *     limit: 20,
       *   });
       */
      list: (
        query: AccountPlansControllerListQuery = {},
      ): Promise<AccountPlansControllerListResponse> =>
        http.get(ACCOUNTING_BACKEND.accountPlans.organization, { query: { ...query } }),

      /**
       * Lit l'affectation de plan actuellement enregistrée.
       *
       * L'absence d'affectation est retournée comme `accountPlan: null`,
       * sans réponse 404.
       *
       * @returns L'état courant de l'affectation comptable.
       * @throws ApiError si la session ou l'organisation est absente, ou si
       *   `accounting.read` manque.
       * @example
       *   const current = await accountingApi.accountPlans.organization.current();
       */
      current: (): Promise<AccountPlansControllerCurrentResponse> =>
        http.get(ACCOUNTING_BACKEND.accountPlans.current),

      /**
       * Liste les plans validés proposés avant la création d'une organisation.
       *
       * La query de pays inclut les plans de ce pays et les plans
       * supranationaux; cet appel n'affecte aucun plan.
       *
       * @param query Pays ISO-3166 alpha-2, filtres et pagination OpenAPI.
       * @returns Une page de plans sélectionnables.
       * @throws ApiError si la query est invalide ou si la session est absente.
       * @example
       *   const catalog = await accountingApi.accountPlans.organization.listSelectable({
       *     countryCode: 'CI',
       *     limit: 20,
       *   });
       */
      listSelectable: (
        query: AccountPlansControllerCatalogQuery,
      ): Promise<AccountPlansControllerCatalogResponse> =>
        http.get(ACCOUNTING_BACKEND.accountPlans.catalog, { query: { ...query } }),

      /**
       * Affecte un plan à l'organisation et lance son bootstrap serveur.
       *
       * L'API réalise l'affectation, l'initialisation des journaux standards
       * et les correspondances recommandées dans une seule transaction. Une
       * clé d'idempotence stable permet de reprendre une tentative réseau.
       *
       * @param planId UUID du plan validé à sélectionner.
       * @param idempotencyKey Clé facultative de déduplication.
       * @returns Le plan affecté et l'état de sélection.
       * @throws ApiError si le plan est introuvable, non validé, incompatible,
       *   si un autre plan est déjà affecté ou si `accounting.write` manque.
       * @example
       *   const selection = await accountingApi.accountPlans.organization.select(
       *     planId,
       *     crypto.randomUUID(),
       *   );
       */
      select: (
        planId: string,
        idempotencyKey?: string,
      ): Promise<AccountPlansControllerSelectResponse> =>
        http.post(ACCOUNTING_BACKEND.accountPlans.select(planId), undefined, { idempotencyKey }),
    },
  },
} as const;

/**
 * Type complet de la façade comptable — utile pour les tests et les
 * consommateurs typés.
 *
 * @example Mocker l'API dans un test
 *   ```ts
 *   const mockApi: AccountingApi = {
 *     businessParties: { list: vi.fn(), ... },
 *     entries: { ... },
 *     // ...
 *   };
 *   ```
 */
export type AccountingApi = typeof accountingApi;
