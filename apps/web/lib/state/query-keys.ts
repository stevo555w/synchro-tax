/**
 * Rôle : **Clés TanStack Query centralisées** — source unique de vérité
 * pour toutes les `queryKey` du projet. Chaque feature expose un objet
 * de clés (`authKeys`, `invoicingKeys`, …) avec une convention uniforme :
 *
 *   - **`all`** — racine de la feature (invalide TOUTES ses queries).
 *   - **`<resource>.all()`** — racine d'une ressource (invalide list + detail).
 *   - **`<resource>.list(params?)`** — liste paginée/filtrée.
 *   - **`<resource>.detail(id)`** — fiche individuelle.
 *   - **`<singleton>()`** — ressource unique (ex. `me`, `me/organizations`).
 *
 * ⚠️ **Pourquoi centraliser** — la cohérence des clés entre
 *    `useQuery` et `queryClient.invalidateQueries` est CRITIQUE. Si
 *    `useSessions` utilise `['auth', 'sessions', 'list']` mais
 *    `useRevokeSession` invalide `['sessions']`, l'invalidation ne
 *    touchera PAS la liste (bug silencieux). Centraliser élimine
 *    cette classe de bug par construction.
 *
 * ⚠️ **Hiérarchie préfixe** — React Query invalide par **préfixe** :
 *    `invalidateQueries({ queryKey: authKeys.sessions.all() })` invalide
 *    `['auth', 'sessions']`, `['auth', 'sessions', 'list', …]` ET
 *    `['auth', 'sessions', 'detail', id]`. C'est le comportement
 *    voulu — un `revokeSession` invalide TOUTE la ressource sessions
 *    (liste ET détail).
 *
 * ⚠️ **Objet `params` — stabilité référentielle** — React Query compare
 *    les `queryKey` par **deep equality**, donc un objet `{ limit: 20 }`
 *    recréé à chaque rendu ne déclenche PAS de refetch. Mais pour
 *    éviter le coût CPU du hash à chaque rendu, préférer `useMemo` sur
 *    l'objet params au call site :
 *    ```ts
 *    const params = useMemo(() => ({ limit: 20, cursor }), [cursor]);
 *    useQuery({ queryKey: authKeys.users.list(params), … });
 *    ```
 *
 * ⚠️ **Pas de `mutationKey`** — les mutations TanStack Query v5 sont
 *    identifiées par leur `mutationFn`, pas par une clé globale.
 *    Seules les `queryKey` sont centralisées ici.
 *
 * ⚠️ **Valeurs par défaut des listes** — voir `PAGINATION` de
 *    `@/lib/constants/config` (`defaultPageSize=50`, `maxPageSize=200`,
 *    `pageSizeOptions=[10,20,50,100,200]`). Les hooks doivent utiliser
 *    `usePagination()` (`@/lib/hooks/use-pagination`) qui applique ces
 *    bornes automatiquement.
 *
 * ⚠️ **Features listées** — seules les features qui utilisent
 *    TanStack Query ont un export. Ajouter un nouveau feature = ajouter
 *    un objet `xxxKeys` + une entrée dans `keys` (namespace combiné).
 *
 * Dépend de : AUCUN (factory pure — pas d'import runtime).
 *
 * Utilisé par :
 *   - `features/auth/hooks/*.ts` (`use-profile`, `use-sessions`,
 *     `use-devices`, `use-mfa-factors`, `use-consents`, `use-users`,
 *     `use-oauth`, …)
 *   - `features/<feature>/hooks/*.ts` (même pattern que auth)
 *   - `providers/query-provider.tsx` (pour `queryClient.invalidateQueries`)
 *   - `lib/state/query-provider.tsx` (invalidation globale au logout)
 *
 * Migrations d'origine : aucune (module pur).
 */

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Paramètres génériques d'une liste (limit, cursor, filtres métier).
 *
 * ⚠️ **Volontairement permissif** — les hooks affinent le typage au
 *    call site. Exemple avec `useUsers` :
 *    ```ts
 *    useQuery({
 *      queryKey: authKeys.users.list({ q, limit, cursor }),
 *      queryFn: () => authApi.users.list({ q, limit, cursor }),
 *    });
 *    ```
 *
 * ⚠️ **`Record<string, unknown>` plutôt que `any`** — force un cast
 *    explicite si on lit les params, évite les `any` silencieux.
 */
export type QueryParams = Record<string, unknown>;

/**
 * Contrat d'un resource keys — `{ all, list, detail }`.
 *
 * ⚠️ **`T` est le préfixe tuple** (ex. `['auth', 'sessions']`). Les
 *    méthodes retournent des tuples étendus, ce qui permet l'invalidation
 *    par préfixe côté `queryClient.invalidateQueries`.
 */
export interface ResourceKeys<T extends readonly string[]> {
  /** Racine de la ressource — invalide list + detail (préfixe). */
  all: () => T;
  /** Liste paginée/filtrée — `params` deep-compared par React Query. */
  list: (params?: QueryParams) => readonly [...T, 'list', QueryParams];
  /** Fiche individuelle — `id` doit être stable (UUID ou clé naturelle). */
  detail: (id: string) => readonly [...T, 'detail', string];
}

/**
 * Factory d'un resource keys — évite la duplication sur ~20 features.
 *
 * @example
 *   const sessions = resource('auth', 'sessions');
 *   sessions.all();               // ['auth', 'sessions']
 *   sessions.list({ limit: 20 }); // ['auth', 'sessions', 'list', { limit: 20 }]
 *   sessions.detail('abc');       // ['auth', 'sessions', 'detail', 'abc']
 */
function resource<T extends readonly [string, ...string[]]>(...base: T): ResourceKeys<T> {
  return {
    all: () => base,
    list: (params = {}) => [...base, 'list', params] as const,
    detail: (id) => [...base, 'detail', id] as const,
  };
}

// ════════════════════════════════════════════════════════════════════════════
// AUTH — feature principale (login, MFA, sessions, devices, consents, users)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clés TanStack Query pour la feature **auth**.
 *
 * Couvre :
 *   - **`me`** — profil utilisateur courant (`GET /v1/me`).
 *   - **`sessions`** — sessions actives (`GET /v1/me/sessions`).
 *   - **`devices`** — appareils enregistrés (`GET /v1/me/devices`).
 *   - **`mfaFactors`** — facteurs MFA (`GET /v1/me/mfa/factors`).
 *   - **`recoveryCodes`** — codes de secours (`GET /v1/me/mfa/recovery-codes`).
 *   - **`consents`** — consentements RGPD (`GET /v1/me/consents`).
 *   - **`oauthIdentities`** — providers OAuth liés (`GET /v1/me/oauth/identities`).
 *   - **`users`** — utilisateurs plateforme (`GET /v1/platform/users` — admin).
 *
 * @example Charger les sessions actives
 *   ```tsx
 *   const { data } = useQuery({
 *     queryKey: authKeys.sessions.list({ limit: 20 }),
 *     queryFn: () => authApi.sessions.list({ limit: 20 }),
 *   });
 *   ```
 *
 * @example Invalider toutes les sessions après révocation
 *   ```ts
 *   queryClient.invalidateQueries({ queryKey: authKeys.sessions.all() });
 *   ```
 *
 * @example Charger le profil
 *   ```tsx
 *   const { data: me } = useQuery({
 *     queryKey: authKeys.me(),
 *     queryFn: () => authApi.me(),
 *   });
 *   ```
 */
export const authKeys = {
  /** Racine auth — `['auth']`. Invalide TOUTES les queries auth. */
  all: ['auth'] as const,

  /** Profil utilisateur courant — singleton (pas de list/detail). */
  me: () => ['auth', 'me'] as const,

  /** Sessions actives (`/v1/me/sessions`). */
  sessions: resource('auth', 'sessions'),

  /** Appareils enregistrés (`/v1/me/devices`). */
  devices: resource('auth', 'devices'),

  /** Facteurs MFA (`/v1/me/mfa/factors`). */
  mfaFactors: resource('auth', 'mfa-factors'),

  /** Codes de secours MFA (`/v1/me/mfa/recovery-codes`). */
  recoveryCodes: resource('auth', 'recovery-codes'),

  /** Consentements RGPD (`/v1/me/consents`). */
  consents: resource('auth', 'consents'),

  /** Providers OAuth liés (`/v1/me/oauth/identities`) — singleton liste. */
  oauthIdentities: resource('auth', 'oauth-identities'),

  /** Utilisateurs plateforme (`/v1/platform/users`) — admin only. */
  users: {
    ...resource('auth', 'users'),
    /** Permissions effectives du compte plateforme ciblé. */
    permissions: (userId: string) => ['auth', 'users', 'permissions', userId] as const,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// ME — self-service (profil, orgs, permissions)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clés pour la feature **me** (self-service : organisations accessibles,
 * permissions effectives par org).
 *
 * ⚠️ **Distinctes de `authKeys.me`** — `authKeys.me()` retourne le
 *    PROFIL (`/v1/me`), `meKeys.organizations()` retourne la LISTE
 *    des organisations (`/v1/me/organizations`). Deux queries
 *    différentes, deux caches.
 */
export const meKeys = {
  all: ['me'] as const,

  /** Organisations accessibles (`/v1/me/organizations`). */
  organizations: () => ['me', 'organizations'] as const,
  /** Permissions globales de plateforme (`/v1/me/platform-permissions`). */
  platformPermissions: () => ['me', 'platform-permissions'] as const,
  /** Périmètre fiscal actif de la session (`/v1/me/tax-scope`). */
  taxScope: () => ['me', 'tax-scope'] as const,

  /**
   * Permissions effectives pour une org (`/v1/me/permissions?organizationId=X`).
   *
   * ⚠️ **La clé inclut `organizationId`** — chaque org a ses propres
   *    permissions. `getOrgPermissions(orgA)` et `getOrgPermissions(orgB)`
   *    sont 2 queries distinctes, invalider l'une ne touche PAS l'autre.
   */
  permissions: (organizationId: string) => ['me', 'permissions', organizationId] as const,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// ACCESS-CONTROL — RBAC (rôles, permissions, grants)
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour rôles, catalogue de permissions et grants plateforme. */
export const accessControlKeys = {
  all: ['access-control'] as const,
  roles: {
    ...resource('access-control', 'roles'),
    /** Catalogue complet des modèles de rôles système. */
    system: () => ['access-control', 'roles', 'system'] as const,
    /** Permissions associées à un rôle précis. */
    permissions: {
      all: () => ['access-control', 'roles', 'permissions'] as const,
      byRole: (roleId: string) => ['access-control', 'roles', 'permissions', roleId] as const,
    },
  },
  permissions: {
    ...resource('access-control', 'permissions'),
    /** Catalogue complet utilisé par les sélecteurs de permissions. */
    catalog: () => ['access-control', 'permissions', 'catalog'] as const,
  },
  /** Grants de rôles plateforme, y compris leur historique révoqué. */
  grants: resource('access-control', 'grants'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// ACCOUNTING — trésorerie, plans comptables et partie double Ledger
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clés TanStack Query des ressources **accounting et Ledger**.
 *
 * Les référentiels plateforme et les données de l'organisation sont
 * distingués dès que leurs routes ou leur cycle de vie diffèrent. Les clés
 * spécialisées restent sous la racine de leur ressource afin qu'une
 * invalidation `all()` englobe aussi les caches dérivés.
 */
export const accountingKeys = {
  all: ['accounting'] as const,

  /** Tiers (clients / fournisseurs) — org-scoped. */
  businessParties: resource('accounting', 'business-parties'),

  /** Catégories comptables — org-scoped (création par l'admin org). */
  categories: resource('accounting', 'categories'),

  /** Séquences documentaires — org-scoped (peek uniquement). */
  documentSequences: {
    ...resource('accounting', 'document-sequences'),
    peek: (params: QueryParams = {}) =>
      ['accounting', 'document-sequences', 'peek', params] as const,
  },

  /** Écritures comptables — org-scoped. */
  entries: {
    ...resource('accounting', 'entries'),
    dashboard: (organizationId: string, params: QueryParams = {}) =>
      ['accounting', 'entries', 'dashboard', organizationId, params] as const,
    duplicates: (params: QueryParams = {}) =>
      ['accounting', 'entries', 'duplicates', params] as const,
  },

  /** Périodes comptables — org-scoped. */
  periods: resource('accounting', 'periods'),

  /** Catégories système + org — **plateforme** (admin plateforme). */
  platformCategories: resource('accounting', 'platform-categories'),

  /** Plans comptables versionnés gérés par l’administration plateforme. */
  accountPlans: resource('accounting', 'account-plans'),

  /**
   * Catalogue de plans validés, consulté avant qu'une organisation existe.
   *
   * Le pays fait partie de la clé : deux parcours d'onboarding qui ont choisi
   * des pays différents ne doivent jamais partager leur catalogue.
   */
  selectableAccountPlans: {
    all: () => ['accounting', 'selectable-account-plans'] as const,
    country: (countryCode: string) =>
      ['accounting', 'selectable-account-plans', countryCode] as const,
  },

  /**
   * Plans validés disponibles dans l'organisation active (`GET .../plans`).
   */
  organizationAccountPlans: resource('accounting', 'organization-account-plans'),

  /**
   * Plan actuellement affecté à l'organisation active (`GET .../plans/current`).
   * `current()` est le cache singleton; `all()` reste son préfixe d'invalidation.
   */
  organizationAccountPlan: {
    ...resource('accounting', 'organization-account-plan'),
    current: () => ['accounting', 'organization-account-plan', 'current'] as const,
  },

  /** Journaux organisationnels et caches de leurs détails. */
  journals: resource('accounting', 'journals'),

  /**
   * Écritures de journal et balance générale.
   *
   * Le cache de balance est rangé sous la racine des écritures : un posting
   * ou une extourne invalide donc en une fois listes, détails et agrégats.
   */
  journalEntries: {
    ...resource('accounting', 'journal-entries'),
    trialBalance: (params: QueryParams = {}) =>
      ['accounting', 'journal-entries', 'trial-balance', params] as const,
  },

  /**
   * Lignes immuables du grand livre.
   *
   * `forEntry` inclut l'UUID du parent dans la clé, même si les filtres de
   * pagination sont identiques, pour isoler les pages imbriquées.
   */
  journalLines: {
    ...resource('accounting', 'journal-lines'),
    forEntry: (entryId: string, params: QueryParams = {}) =>
      ['accounting', 'journal-lines', 'entry', entryId, params] as const,
  },

  /** Comptes globaux de plans — administration plateforme uniquement. */
  platformLedgerAccounts: resource('accounting', 'platform-ledger-accounts'),

  /** Comptes visibles/modifiables dans le plan de l'organisation courante. */
  ledgerAccounts: resource('accounting', 'ledger-accounts'),

  /**
   * Correspondances organisationnelles catégories → comptes du grand livre.
   *
   * Ce n'est pas une ressource plateforme : chaque organisation possède ses
   * propres liens pour les mêmes catégories système.
   */
  categoryAccounts: resource('accounting', 'category-accounts'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// APP-PLATFORM — admin plateforme GUC
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **app-platform** (admin plateforme : users, settings). */
export const appPlatformKeys = {
  all: ['app-platform'] as const,
  users: resource('app-platform', 'users'),
  settings: () => ['app-platform', 'settings'] as const,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// PLATFORM ORGANIZATIONS — listes globales d'audit en lecture seule
// ════════════════════════════════════════════════════════════════════════════

/** Clés des listes plateforme d'organisations et de leurs audits globaux. */
export const platformOrganizationsKeys = {
  all: ['platform', 'organizations'] as const,
  organizations: resource('platform', 'organizations', 'organizations'),
  verifications: resource('platform', 'organizations', 'verifications'),
  identifiers: resource('platform', 'organizations', 'identifiers'),
  memberships: resource('platform', 'organizations', 'memberships'),
  roles: resource('platform', 'organizations', 'roles'),
  invitations: resource('platform', 'organizations', 'invitations'),
  fiscalYears: resource('platform', 'organizations', 'fiscal-years'),
  authorities: {
    all: (organizationId: string) =>
      ['platform', 'organizations', 'authorities', organizationId] as const,
    list: (organizationId: string) =>
      ['platform', 'organizations', 'authorities', organizationId, 'list'] as const,
    detail: (organizationId: string, authorityId: string) =>
      ['platform', 'organizations', 'authorities', organizationId, 'detail', authorityId] as const,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// COMPLIANCE — RGPD (data requests, retention policies)
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **compliance** (RGPD : data requests, retention policies). */
export const complianceKeys = {
  all: ['compliance'] as const,
  dataRequests: resource('compliance', 'data-requests'),
  retentionPolicies: resource('compliance', 'retention-policies'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// DECLARATIONS — déclarations fiscales
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **declarations** (déclarations fiscales). */
export const declarationsKeys = {
  all: ['declarations'] as const,
  declarations: resource('declarations', 'declarations'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// DOCUMENTS — fichiers, PDFs, pièces jointes
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **documents** (fichiers, PDFs, pièces jointes). */
export const documentsKeys = {
  all: ['documents'] as const,
  documents: resource('documents', 'documents'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// INTEGRATIONS — webhooks, clés API, connecteurs
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **integrations** (webhooks, clés API, connecteurs). */
export const integrationsKeys = {
  all: ['integrations'] as const,
  integrations: resource('integrations', 'integrations'),
  webhooks: resource('integrations', 'webhooks'),
  apiKeys: resource('integrations', 'api-keys'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// INVOICING — factures, lignes, PDFs
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **invoicing** (factures, lignes). */
export const invoicingKeys = {
  all: ['invoicing'] as const,
  invoices: resource('invoicing', 'invoices'),
  invoiceLines: resource('invoicing', 'invoice-lines'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// MARKETPLACE — organisations publiques, catégories
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clés TanStack Query de la feature **marketplace** — attributs,
 * catalogue, catégories (org + plateforme), images, types de produit
 * (référentiel global), suggestions IA.
 *
 * ⚠️ **`marketplaceKeys.categories` reste rétro-compatible** — les
 *    helpers `all()`, `list()`, `detail()` existants sont préservés
 *    par le spread `...resource(...)`.
 */
export const marketplaceKeys = {
  all: ['marketplace'] as const,

  // ═══════════════════════════════════════════════════════════════════
  // ATTRIBUTS (définitions globales, valeurs organisationnelles)
  // ═══════════════════════════════════════════════════════════════════

  /** Définitions globales partagées par scope de type produit. */
  attributeDefinitions: {
    all: () => ['marketplace', 'attribute-definitions'] as const,
    list: (productTypeScope: string, params: QueryParams = {}) =>
      ['marketplace', 'attribute-definitions', productTypeScope, 'list', params] as const,
    listForScope: (productTypeScope: string, params: QueryParams = {}) =>
      ['marketplace', 'attribute-definitions', 'scope', productTypeScope, 'list', params] as const,
    detail: (productTypeScope: string, id: string) =>
      ['marketplace', 'attribute-definitions', productTypeScope, 'detail', id] as const,
  },

  /** Associations des définitions à un type de produit. */
  productTypeAttributeLinks: {
    byProductType: (productTypeCode: string) =>
      ['marketplace', 'product-type-attribute-links', productTypeCode] as const,
  },

  /** Valeurs d'attributs par article (catalog_item_attribute_values). */
  attributeValues: {
    all: () => ['marketplace', 'attribute-values'] as const,
    byItem: (catalogItemId: string) =>
      ['marketplace', 'attribute-values', 'item', catalogItemId] as const,
    byItemAndDefinition: (catalogItemId: string, definitionId: string) =>
      [
        'marketplace',
        'attribute-values',
        'item',
        catalogItemId,
        'definition',
        definitionId,
      ] as const,
  },

  // ═══════════════════════════════════════════════════════════════════
  // CATALOGUE (org-scoped + public)
  // ═══════════════════════════════════════════════════════════════════

  catalogItems: {
    ...resource('marketplace', 'catalog-items'),
    /** Liste publique par slug d'organisation. */
    public: (organizationSlug: string, params: QueryParams = {}) =>
      ['marketplace', 'catalog-items', 'public', organizationSlug, 'list', params] as const,
    /** Fiche publique par slug d'organisation + slug item. */
    publicDetail: (organizationSlug: string, itemSlug: string) =>
      ['marketplace', 'catalog-items', 'public', organizationSlug, 'detail', itemSlug] as const,
  },

  // ═══════════════════════════════════════════════════════════════════
  // CATÉGORIES (org-scoped)
  // ═══════════════════════════════════════════════════════════════════

  categories: {
    ...resource('marketplace', 'categories'),
    /** Arbre récursif (racines + descendants). */
    tree: (params: QueryParams = {}) => ['marketplace', 'categories', 'tree', params] as const,
    /** Catégories globales sélectionnables par l'org. */
    available: (params: QueryParams = {}) =>
      ['marketplace', 'categories', 'available', params] as const,
  },

  // ═══════════════════════════════════════════════════════════════════
  // CATÉGORIES DU RÉFÉRENTIEL GLOBAL
  // ═══════════════════════════════════════════════════════════════════

  globalCategories: {
    ...resource('marketplace', 'global-categories'),
    tree: (params: QueryParams = {}) =>
      ['marketplace', 'global-categories', 'tree', params] as const,
  },

  // ═══════════════════════════════════════════════════════════════════
  // IMAGES (sous-ressource de catalog-items)
  // ═══════════════════════════════════════════════════════════════════

  images: {
    all: () => ['marketplace', 'images'] as const,
    byItem: (catalogItemId: string) => ['marketplace', 'images', 'item', catalogItemId] as const,
    detail: (catalogItemId: string, imageId: string) =>
      ['marketplace', 'images', 'item', catalogItemId, 'detail', imageId] as const,
  },

  // ═══════════════════════════════════════════════════════════════════
  // TYPES DE PRODUIT (référentiel global)
  // ═══════════════════════════════════════════════════════════════════

  productTypes: resource('marketplace', 'product-types'),

  // ═══════════════════════════════════════════════════════════════════
  // SUGGESTIONS IA (org-scoped)
  // ═══════════════════════════════════════════════════════════════════

  suggestions: resource('marketplace', 'suggestions'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// NOTIFICATIONS — notifs utilisateur, préférences
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **notifications** (notifs utilisateur, préférences). */
export const notificationsKeys = {
  all: ['notifications'] as const,
  notifications: resource('notifications', 'notifications'),
  preferences: () => ['notifications', 'preferences'] as const,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// ORGANIZATIONS — CRUD org, membres, invitations
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **organizations** (CRUD org, membres, invitations). */
export const organizationsKeys = {
  all: ['organizations'] as const,
  organizationDetail: (organizationId: string) =>
    ['organizations', 'detail', organizationId] as const,
  organizations: resource('organizations', 'organizations'),
  identifiers: resource('organizations', 'identifiers'),
  authorities: {
    all: (organizationId: string) => ['organizations', 'authorities', organizationId] as const,
    list: (organizationId: string) =>
      ['organizations', 'authorities', organizationId, 'list'] as const,
    detail: (organizationId: string, organizationAuthorityId: string) =>
      ['organizations', 'authorities', organizationId, 'detail', organizationAuthorityId] as const,
  },
  memberships: resource('organizations', 'memberships'),
  invitations: resource('organizations', 'invitations'),
  verifications: resource('organizations', 'verifications'),
  fiscalYears: resource('organizations', 'fiscal-years'),
  grants: resource('organizations', 'grants'),
  roles: {
    all: () => ['organizations', 'roles'] as const,
    organization: (organizationId: string) => ['organizations', 'roles', organizationId] as const,
    list: (organizationId: string, params: QueryParams = {}) =>
      ['organizations', 'roles', organizationId, 'list', params] as const,
    detail: (organizationId: string, roleId: string) =>
      ['organizations', 'roles', organizationId, 'detail', roleId] as const,
    permissions: (organizationId: string, roleId: string) =>
      ['organizations', 'roles', organizationId, 'permissions', roleId] as const,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// PAYMENTS — paiements, transactions
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **payments** (paiements, transactions). */
export const paymentsKeys = {
  all: ['payments'] as const,
  payments: resource('payments', 'payments'),
  transactions: resource('payments', 'transactions'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// PAYROLL — employés, bulletins de paie
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **payroll** (employés, bulletins de paie). */
export const payrollKeys = {
  all: ['payroll'] as const,
  employees: resource('payroll', 'employees'),
  payslips: resource('payroll', 'payslips'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// REFERENCE — données de référence (devises, pays, locales, taux)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clés TanStack Query des ressources **reference**.
 *
 * Les listes conservent leurs filtres dans la clé; les routes auxiliaires
 * (`enabled`, `cemac`, `byCountry`, etc.) ont des clés dédiées sous la
 * racine de leur ressource afin que `all()` les invalide aussi.
 */
export const referenceKeys = {
  all: ['reference'] as const,
  countries: {
    ...resource('reference', 'countries'),
    enabled: () => ['reference', 'countries', 'enabled'] as const,
    cemac: () => ['reference', 'countries', 'cemac'] as const,
  },
  currencies: {
    ...resource('reference', 'currencies'),
    enabled: () => ['reference', 'currencies', 'enabled'] as const,
  },
  locales: {
    ...resource('reference', 'locales'),
    enabled: () => ['reference', 'locales', 'enabled'] as const,
  },
  taxAuthorities: {
    ...resource('reference', 'tax-authorities'),
    byCountry: (countryCode: string) =>
      ['reference', 'tax-authorities', 'country', countryCode] as const,
    byCode: (code: string) => ['reference', 'tax-authorities', 'code', code] as const,
  },
  platformOrganizations: {
    all: () => ['reference', 'platform-organizations'] as const,
    options: (params: QueryParams = {}) =>
      ['reference', 'platform-organizations', 'options', params] as const,
  },
  taxCentres: {
    ...resource('reference', 'tax-centres'),
    byAuthority: (
      authorityId: string,
      query: { q?: string; cursor?: string; limit?: number } = {},
    ) => ['reference', 'tax-centres', 'authority', authorityId, query] as const,
  },
  identifierSchemes: {
    ...resource('reference', 'identifier-schemes'),
    byCountry: (countryCode: string) =>
      ['reference', 'identifier-schemes', 'country', countryCode] as const,
  },
  exchangeRates: {
    ...resource('reference', 'exchange-rates'),
    detail: (id: string) => ['reference', 'exchange-rates', 'detail', id] as const,
    rate: (base: string, quote: string, date?: string) =>
      ['reference', 'exchange-rates', 'rate', base, quote, date ?? 'today'] as const,
    pairs: (date?: string) => ['reference', 'exchange-rates', 'pairs', date ?? 'today'] as const,
  },
  taxRates: resource('reference', 'tax-rates'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// SUPPORT — tickets, conversations
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **support** (tickets, conversations). */
export const supportKeys = {
  all: ['support'] as const,
  tickets: resource('support', 'tickets'),
  conversations: resource('support', 'conversations'),
} as const;

// ════════════════════════════════════════════════════════════════════════════
// TAX — taux de taxe, retours fiscaux
// ════════════════════════════════════════════════════════════════════════════

/** Clés pour **tax** (taux de taxe, retours fiscaux). */
export const taxKeys = {
  all: ['tax'] as const,
  taxRates: resource('tax', 'tax-rates'),
  taxReturns: resource('tax', 'tax-returns'),
  obligationTypes: {
    all: () => ['tax', 'obligation-types'] as const,
    list: (query: QueryParams = {}) => ['tax', 'obligation-types', 'list', query] as const,
    detail: (id: string) => ['tax', 'obligation-types', 'detail', id] as const,
    organizationList: (organizationId: string, query: QueryParams = {}) =>
      ['tax', 'obligation-types', 'organization', organizationId, 'list', query] as const,
    organizationDetail: (organizationId: string, id: string) =>
      ['tax', 'obligation-types', 'organization', organizationId, 'detail', id] as const,
  },
  regimes: {
    all: () => ['tax', 'regimes'] as const,
    list: (query: QueryParams = {}) => ['tax', 'regimes', 'platform', 'list', query] as const,
    detail: (id: string) => ['tax', 'regimes', 'platform', 'detail', id] as const,
    organizationList: (organizationId: string, query: QueryParams = {}) =>
      ['tax', 'regimes', 'organization', organizationId, 'list', query] as const,
    organizationDetail: (organizationId: string, id: string) =>
      ['tax', 'regimes', 'organization', organizationId, 'detail', id] as const,
    options: (query: QueryParams = {}) => ['tax', 'regimes', 'options', query] as const,
  },
  regimeAssignments: {
    all: () => ['tax', 'regime-assignments'] as const,
    list: (organizationId: string, query: QueryParams = {}) =>
      ['tax', 'regime-assignments', organizationId, 'list', query] as const,
    detail: (organizationId: string, id: string) =>
      ['tax', 'regime-assignments', organizationId, 'detail', id] as const,
  },
  ruleSets: resource('tax', 'rule-sets'),
  rules: resource('tax', 'rules'),
  ruleTestCases: {
    ...resource('tax', 'rule-test-cases'),
    preview: (ruleId: string, inputs: QueryParams) =>
      ['tax', 'rule-test-cases', 'preview', ruleId, inputs] as const,
  },
  obligations: {
    all: () => ['tax', 'obligations'] as const,
    organizationList: (organizationId: string, query: QueryParams = {}) =>
      ['tax', 'obligations', 'organization', organizationId, 'list', query] as const,
    organizationDetail: (organizationId: string, id: string) =>
      ['tax', 'obligations', 'organization', organizationId, 'detail', id] as const,
    platformList: (query: QueryParams = {}) =>
      ['tax', 'obligations', 'platform', 'list', query] as const,
    platformDetail: (id: string, query: QueryParams = {}) =>
      ['tax', 'obligations', 'platform', 'detail', id, query] as const,
  },
  calculations: {
    all: () => ['tax', 'calculations'] as const,
    list: (organizationId: string, query: QueryParams = {}) =>
      ['tax', 'calculations', organizationId, 'list', query] as const,
    detail: (organizationId: string, id: string) =>
      ['tax', 'calculations', organizationId, 'detail', id] as const,
  },
  calculationEntries: {
    all: () => ['tax', 'calculation-entries'] as const,
    list: (organizationId: string, calculationId: string, query: QueryParams = {}) =>
      ['tax', 'calculation-entries', organizationId, calculationId, 'list', query] as const,
    detail: (organizationId: string, calculationId: string, accountingEntryId: string) =>
      [
        'tax',
        'calculation-entries',
        organizationId,
        calculationId,
        'detail',
        accountingEntryId,
      ] as const,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// TREASURY — comptes financiers, mouvements et imports
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clés TanStack Query des ressources **Treasury** de l'organisation active.
 *
 * Les détails, listes paginées, soldes et ressources d'import ont des
 * préfixes distincts. Les sous-clés restent sous leur ressource afin qu'une
 * invalidation `all()` englobe ses listes, détails et agrégats dérivés.
 *
 * Les paramètres complets de chaque liste sont inclus dans la clé. Pour une
 * query paginée classique, un changement de curseur sélectionne donc une
 * entrée de cache distincte; les mutations invalidant la racine rafraîchissent
 * toutes les pages déjà consultées.
 */
const treasuryAccountResourceKeys = {
  ...resource('treasury', 'accounts'),
  /** Page de soldes filtrée, distincte de la liste de comptes standard. */
  balances: (params: QueryParams = {}) => ['treasury', 'accounts', 'balances', params] as const,
} as const;

const treasuryTransactionResourceKeys = resource('treasury', 'transactions');

export const treasuryKeys = {
  /** Racine Treasury — invalide tous les caches de la feature. */
  all: ['treasury'] as const,

  /**
   * Comptes financiers, détails et soldes affichés sur leurs projections.
   *
   * `balances(params)` partage le préfixe `accounts`, car toute mutation de
   * compte ou de mouvement peut modifier les montants présentés.
   */
  accounts: treasuryAccountResourceKeys,

  /** Alias métier explicite de `accounts`, conservant le préfixe historique. */
  financialAccounts: treasuryAccountResourceKeys,

  /**
   * Mouvements et caches de leur détail.
   *
   * Une mutation de rapprochement invalide cette ressource ainsi que les
   * comptes, car les soldes et compteurs non rapprochés peuvent changer.
   */
  transactions: treasuryTransactionResourceKeys,

  /** Alias métier explicite de `transactions`, sans rupture du préfixe existant. */
  accountTransactions: treasuryTransactionResourceKeys,

  /** Lots d'import, filtres d'état et détails de traitement. */
  importBatches: resource('treasury', 'import-batches'),

  /**
   * Lignes d'import immuables consultables par lot ou par identifiant bigint.
   *
   * Le parent fait partie de la clé de liste; deux lots ne partagent jamais
   * une page même lorsque les filtres et curseurs sont identiques.
   */
  importRows: {
    ...resource('treasury', 'import-rows'),
    /** Liste d'un lot déterminé, avec ses filtres et son curseur. */
    forBatch: (batchId: string, params: QueryParams = {}) =>
      ['treasury', 'import-rows', 'batch', batchId, params] as const,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// NAMESPACE COMBINÉ — accès dynamique + reset global
// ════════════════════════════════════════════════════════════════════════════

/**
 * Namespace combiné — permet `keys.auth.me()` au lieu de `authKeys.me()`.
 *
 * ⚠️ **Usage optionnel** — les exports individuels (`authKeys`,
 *    `meKeys`, …) suffisent pour 99 % des cas. Ce namespace est un
 *    raccourci pour les helpers dynamiques (ex. reset global au logout).
 *
 * @example Invalider TOUTES les queries (logout hard)
 *   ```ts
 *   Object.values(keys).forEach((k) => {
 *     queryClient.invalidateQueries({ queryKey: k.all });
 *   });
 *   ```
 *
 * @example Invalider une feature par nom
 *   ```ts
 *   const feature = 'invoicing' as const;
 *   queryClient.invalidateQueries({ queryKey: keys[feature].all });
 *   ```
 */
export const keys = {
  auth: authKeys,
  me: meKeys,
  accessControl: accessControlKeys,
  accounting: accountingKeys,
  appPlatform: appPlatformKeys,
  platformOrganizations: platformOrganizationsKeys,
  compliance: complianceKeys,
  declarations: declarationsKeys,
  documents: documentsKeys,
  integrations: integrationsKeys,
  invoicing: invoicingKeys,
  marketplace: marketplaceKeys,
  notifications: notificationsKeys,
  organizations: organizationsKeys,
  payments: paymentsKeys,
  payroll: payrollKeys,
  reference: referenceKeys,
  support: supportKeys,
  tax: taxKeys,
  treasury: treasuryKeys,
} as const;
