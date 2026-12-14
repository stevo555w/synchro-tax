/**
 * Rôle : **Catalogue centralisé des routes de l'application** Next.js
 * (navigation UI), des routes BFF (`/app/api/*`), et des liens externes.
 * **Source de vérité unique** — aucun composant ne doit hardcoder un path
 * (`href="/login"`, `router.push('/dashboard')`), toujours importer depuis
 * ce fichier.
 *
 * ⚠️ **3 couches distinctes, NE PAS confondre** :
 *
 *    1. **Routes APP** (`authPaths`, `mePaths`, `orgPaths(orgId)`, …) —
 *       chemins **relatifs à la racine Next.js**, SANS préfixe locale.
 *       Utilisés avec `<Link>` / `redirect()` / `useRouter()` de
 *       `@/i18n/navigation` (qui ajoute automatiquement `/{locale}`).
 *       ⚠️ **Ne JAMAIS préfixer avec `/fr`** — next-intl le fait.
 *
 *    2. **Routes BFF** (`BFF.*`) — chemins **absolus** des route handlers
 *       Next.js dans `app/api/*`. Appelés par `fetch()` côté client
 *       (login/logout/refresh pour gérer le cookie httpOnly, health,
 *       webhooks). Hors `[locale]`.
 *
 *    3. **Routes backend API** (`/v1/*`) — **PAS dans ce fichier**.
 *       Chaque feature a ses propres constantes dans
 *       `features/{fk}/api/api.ts`. Ce fichier ne contient QUE
 *       l'UI + les rares routes BFF.
 *
 * ⚠️ **Cas particulier `oauthCallback`** — la route handler Next.js
 *    `app/auth/callback/route.ts` est **HORS `[locale]`** (le backend
 *    redirige vers `oauth.successRedirectUri` sans locale). Elle lit le
 *    cookie `guc_session`, récupère la locale du profil utilisateur,
 *    et redirige vers `/{locale}/dashboard`. Voir
 *    `BFF.oauthCallbackRoute` et `authPaths.oauthCallback` ci-dessous.
 *
 * Les routes self-service sont sous `/me`, les outils GUC réservés
 * aux administrateurs sous `/admin`, et les ressources d'organisation
 * sous `/o/:organizationId`.
 *
 * Dépend de :
 *   - rien (fichier pur de constantes)
 *
 * Utilisé par (liste non exhaustive) :
 *   - `components/layout/app-sidebar.tsx` — items de menu (org-scoped + me)
 *   - `components/layout/app-breadcrumb.tsx` — mapping path → label
 *   - `components/layout/user-menu.tsx` — liens `/me/profile`, `/logout`
 *   - `components/auth/login-form.tsx` — lien `/register`, redirection post-login
 *   - `components/auth/register-form.tsx` — lien `/login`, redirection post-register
 *   - `components/common/permission-gate.tsx` — non, n/a
 *   - `lib/api/client.ts` — `BFF.auth.logout` pour la déconnexion
 *   - `lib/auth/session.ts` — redirections post-auth
 *   - `proxy.ts` — `authPaths.login` (redirection si non authentifié)
 *   - `app/[locale]/(auth)/login/page.tsx` — `redirect(authPaths.mfa)` après MFA
 *   - `app/[locale]/(app)/layout.tsx` — redirection si non authentifié
 *   - `app/auth/callback/route.ts` — redirection vers `orgPaths(locale)` (imports)
 *   - `features/`*`/hooks/index.ts` — liens de détail pour optimistic navigation
 *
 * Migrations d'origine : aucune (frontend uniquement — les routes backend
 * sont dans `apps/api/src/features/*/ `*`; /*.controller.ts`).
 */

// ════════════════════════════════════════════════════════════════════════════
// AUTH — pages publiques du groupe `(auth)` (sans session)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Routes du groupe `[locale]/(auth)` — accessibles SANS session.
 *
 * ⚠️ **Toutes les routes sont des `href` relatifs** — préfixer par
 *    `/fr/...` casse le multi-locale. Utiliser avec `<Link>` de
 *    `@/i18n/navigation` (qui préfixe).
 *
 * ⚠️ **Routes avec `[slug]`** — login/register contextualisés par
 *    organisation (`<slug>.guc.cm/login`). Le slug est résolu en
 *    `organization_id` côté backend → restreint les comptes candidats
 *    aux membres actifs de l'org.
 */
export const authPaths = {
  /** Connexion générique (sans contexte org). */
  login: '/login',
  /** Écran transitoire affiché après la suppression du layout authentifié. */
  logout: '/logout',
  /** Connexion contextualisée par slug d'org. */
  loginByOrg: (slug: string) => `/login/${slug}`,
  /** Inscription générique. */
  register: '/register',
  /** Inscription contextualisée par slug d'org. */
  registerByOrg: (slug: string) => `/register/${slug}`,
  /** Vérification OTP (email/téléphone). */
  verify: '/verify',
  /** Demande de reset mot de passe. */
  resetPassword: '/password/reset',
  /** Confirmation reset (token en query). */
  resetPasswordConfirm: '/reset-password/confirm',
  /** Second facteur (TOTP ou recovery code). */
  mfa: '/mfa',
  /** Reprise automatique d'une session expirée mais récupérable. */
  sessionRecovery: '/session-recovery',

  /**
   * Landing OAuth — cible des redirections backend en cas d'erreur
   * `link_required` (`/login?oauth_link=<provider>&email=<masked>`) ou
   * `cancelled` (`/login?oauth_cancelled=<errorCode>`). Ces query
   * params sont lus par `<LoginForm />` (toasts).
   *
   * ⚠️ **Ce n'est PAS un `href`** — la page login gère les query params
   *    via `useSearchParams()`. Exposé ici pour documentation.
   */
  oauthLinkLanding: '/login', // ← même route que `login`, params différents
} as const;

// ════════════════════════════════════════════════════════════════════════════
// DASHBOARD — espace de travail (`[locale]/(app)/dashboard/*`)
// ════════════════════════════════════════════════════════════════════════════

/** Routes du tableau de bord global, avant sélection d'une organisation. */
export const dashboardPaths = {
  /** Sélecteur principal des organisations accessibles par l'utilisateur. */
  home: '/dashboard',
  /** Création d'une nouvelle organisation. */
  newOrganization: '/dashboard/new',
} as const;

// ════════════════════════════════════════════════════════════════════════════
// ME — self-service utilisateur (`[locale]/(app)/me/*`)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Routes du groupe `[locale]/(app)/me/*` — self-service utilisateur
 * authentifié (SessionGuard, PAS org-scoped).
 *
 * ⚠️ **Aucune n'exige de `organizationId`** — ces pages listent les
 *    données globales de l'utilisateur (ses sessions, ses devices, ses
 *    consentements, ses liens OAuth multi-orgs).
 */
export const mePaths = {
  /** Tableau de bord personnel et point d'entrée de l'espace utilisateur. */
  home: '/me',
  /** Profil utilisateur (nom, email, téléphone, locale, avatar). */
  profile: '/me/profile',
  /** Changement de l'adresse e-mail du compte. */
  securityEmail: '/me/security/email',
  /** Changement du numéro de téléphone du compte. */
  securityPhone: '/me/security/phone',
  /** Changement ou définition du mot de passe. */
  securityPassword: '/me/security/password',
  /** Enrôlement de l'authentification multifacteur. */
  securityMfa: '/me/security/mfa',
  /** Sessions actives (révocation ciblée ou globale). */
  sessions: '/me/sessions',
  /** Appareils enregistrés (push notifications, révocation). */
  devices: '/me/devices',
  /** Facteurs MFA (TOTP enrôlement, recovery codes). */
  mfaFactors: '/me/mfa-factors',
  /** Consentements RGPD (historique append-only). */
  userConsents: '/me/consents',
  /** Notifications in-app (listing + mark-as-read). */
  notifications: '/me/notifications',
  /** Préférences notifications (canal × événement). */
  notificationPreferences: '/me/notification-preferences',
  /** Historique d'envois notifications (email, SMS, push). */
  notificationDeliveries: '/me/notification-deliveries',
  /** Préférences utilisateur (thème, locale, timezone). */
  preferences: '/me/preferences',
  /** Demandes RGPD (accès, export, effacement). */
  dataRequests: '/me/data-requests',
  dataRequestDetail: (id: string) => `/me/data-requests/${id}`,
  dataRequestNew: '/me/data-requests/new',

  // ── OAuth ────────────────────────────────────────────────────────────
  /**
   * **NOUVEAU** — Gestion des liens OAuth (Google, Facebook, Apple).
   * Liste les providers liés, permet d'initier un lien (`POST /link` via
   * popup SPA) et de délier (`DELETE /unlink`).
   *
   * Consomme :
   *   - `GET /v1/me/oauth/identities` — liste
   *   - `POST /v1/auth/oauth/:provider/link` — ajout
   *   - `DELETE /v1/auth/oauth/:provider/unlink` — retrait
   */
  oauthIdentities: '/me/oauth-identities',
} as const;

// ════════════════════════════════════════════════════════════════════════════
// ORGANISATION — pages org-scoped (`[locale]/(app)/o/[organizationId]/*`)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Factory de routes org-scoped — **le pattern à utiliser** pour tous les
 * liens vers une organisation. Prend `organizationId` (UUID) en
 * paramètre et retourne un objet de routes préfixées.
 *
 * ⚠️ **Pattern d'usage** (Server Component / hook) :
 * ```typescript
 * const org = orgPaths(organizationId);
 * <Link href={org.dashboard}>Tableau de bord</Link>
 * <Link href={org.marketplace.catalogItems}>Catalogue</Link>
 * <Link href={org.marketplace.catalogItemDetail(itemId)}>Détail</Link>
 * ```
 *
 * ⚠️ **Ne PAS appeler `orgPaths()` plusieurs fois** — le résultat est
 *    un objet frais à chaque appel. Stocker `const org = orgPaths(id)`
 *    et réutiliser.
 */
export function orgPaths(organizationId: string) {
  const base = `/o/${organizationId}`;

  return {
    // ── Dashboard ──────────────────────────────────────────────────────
    dashboard: `${base}/dashboard`,
    settings: `${base}/settings`,
    roles: `${base}/settings/roles`,
    rolePermissionsForRole: (roleId: string) =>
      `${base}/settings/roles/${encodeURIComponent(roleId)}/permissions`,

    // ── Comptabilité ───────────────────────────────────────────────────
    accounting: `${base}/accounting`,
    accountingPlans: `${base}/accounting/plans`,
    accountingCategories: `${base}/accounting/accounting-categories`,
    accountingEntries: `${base}/accounting/accounting-entries`,
    accountingPeriods: `${base}/accounting/accounting-periods`,
    businessParties: `${base}/accounting/business-parties`,

    // ── Facturation ────────────────────────────────────────────────────
    invoicing: `${base}/invoicing`,
    invoices: `${base}/invoicing/invoices`,
    invoiceDetail: (id: string) => `${base}/invoicing/invoices/${id}`,
    invoiceNew: `${base}/invoicing/invoices/new`,
    quotes: `${base}/invoicing/quotes`,
    creditNotes: `${base}/invoicing/credit-notes`,

    // ── Déclarations ───────────────────────────────────────────────────
    declarations: `${base}/declarations`,
    declarationCases: `${base}/declarations/declaration-cases`,
    declarationCaseDetail: (id: string) => `${base}/declarations/declaration-cases/${id}`,

    // ── Fiscalité ──────────────────────────────────────────────────────
    tax: `${base}/tax`,
    taxObligationTypes: `${base}/tax/obligation-types`,
    taxObligations: `${base}/tax/organization-obligations`,
    taxCalculations: `${base}/tax/calculations`,
    taxRegimes: `${base}/tax/regimes`,
    taxRegimeDetail: (id: string) => `${base}/tax/regimes/${encodeURIComponent(id)}`,
    taxRegimeAssignments: `${base}/tax/regime-assignments`,
    taxRegimeAssignmentNew: `${base}/tax/regime-assignments/new`,
    taxRegimeAssignmentDetail: (id: string) =>
      `${base}/tax/regime-assignments/${encodeURIComponent(id)}`,

    // ── Paiements ──────────────────────────────────────────────────────
    payments: `${base}/payments`,
    paymentAttempts: `${base}/payments/payment-attempts`,
    paymentReceipts: `${base}/payments/payment-receipts`,

    // ── Documents ──────────────────────────────────────────────────────
    documents: `${base}/documents`,
    documentDetail: (id: string) => `${base}/documents/${id}`,

    // ── Grand livre ────────────────────────────────────────────────────
    ledger: `${base}/ledger`,
    journalEntries: `${base}/ledger/journal-entries`,
    journalEntryDetail: (id: string) => `${base}/ledger/journal-entries/${id}`,

    // ── Trésorerie ─────────────────────────────────────────────────────
    treasury: `${base}/treasury`,
    financialAccounts: `${base}/treasury/financial-accounts`,

    // ── Paie ───────────────────────────────────────────────────────────
    payroll: `${base}/payroll`,
    employees: `${base}/payroll/employees`,
    payrollRuns: `${base}/payroll/payroll-runs`,
    payrollRunDetail: (id: string) => `${base}/payroll/payroll-runs/${id}`,
    payrollRunNew: `${base}/payroll/payroll-runs/new`,
    payrollLines: `${base}/payroll/payroll-lines`,

    // ── Services externes (intégrations organisationnelles) ────────────
    services: `${base}/services`,
    servicePriorities: `${base}/services/priorities`,
    serviceSubscriptions: `${base}/services/subscriptions`,

    // ── App Platform (add-ons) ─────────────────────────────────────────
    appPlatform: `${base}/app-platform`,
    installedApps: `${base}/app-platform/app-installations`,

    // ── Marketplace (NOUVEAU — arbre entier) ───────────────────────────
    //
    // ⚠️ Le sous-arbre `marketplace` correspond aux 5 groupes
    //    d'endpoints `/v1/marketplace/*` (catalog-items, categories,
    //    attribute-definitions, product-types, suggestions) + les
    //    actions de publication (`POST /:orgId/publish`,
    //    `POST /:orgId/unpublish`).
    marketplace: {
      /** Dashboard marketplace (stats + actions rapides + état publication). */
      root: `${base}/marketplace`,

      // ── Catalogue ─────────────────────────────────────────────────────
      /** Liste paginée des articles (`GET /v1/marketplace/catalog-items`). */
      catalogItems: `${base}/marketplace/catalog-items`,
      /** Détail + galerie + attributs (`GET /:id`, `GET /:id/images`, `GET /:id/attributes`). */
      catalogItemDetail: (id: string) => `${base}/marketplace/catalog-items/${id}`,
      /** Création (`POST /catalog-items`). */
      catalogItemNew: `${base}/marketplace/catalog-items/new`,

      // ── Catégories ────────────────────────────────────────────────────
      /** Arbre + liste plate (`GET /categories/tree`, `GET /categories`). */
      categories: `${base}/marketplace/categories`,
      /** Détail + édition (`GET /:id`, `PATCH /:id`). */
      categoryDetail: (id: string) => `${base}/marketplace/categories/${id}`,
      /** Création (`POST /categories`). */
      categoryNew: `${base}/marketplace/categories/new`,

      // ── Types de produits (référentiel GLOBAL, read-only) ─────────────
      /** Liste (`GET /product-types` — `@Public()`). */
      productTypes: `${base}/marketplace/product-types`,
      /** Détail par code (`GET /product-types/:code`). */
      productTypeDetail: (code: string) => `${base}/marketplace/product-types/${code}`,

      // ── Suggestions IA ────────────────────────────────────────────────
      /** Historique (`GET /suggestions` — filtres accepted/hasSuggestion). */
      suggestions: `${base}/marketplace/suggestions`,
      /** Détail d'une suggestion (`POST /suggestions/:id/accept|reject`). */
      suggestionDetail: (id: string) => `${base}/marketplace/suggestions/${id}`,

      // ── Publication ───────────────────────────────────────────────────
      /** Settings publication (`POST /:orgId/publish`, `POST /:orgId/unpublish`). */
      publicationSettings: `${base}/marketplace/settings`,
    },
  } as const;
}

// ════════════════════════════════════════════════════════════════════════════
// ADMIN — pages administrateur GUC (`[locale]/(app)/admin/*`)
// ════════════════════════════════════════════════════════════════════════════

/** Ressources pouvant être consultées dans le contexte d'un compte utilisateur. */
export const ADMIN_USER_SCOPED_RESOURCES = [
  'permissions',
  'sessions',
  'consents',
  'devices',
  'mfa-factors',
  'oauth-identities',
] as const;

/** Ressource d'administration scoppée à un compte utilisateur. */
export type AdminUserScopedResource = (typeof ADMIN_USER_SCOPED_RESOURCES)[number];

/** Routes organisationnelles disposant déjà d'une lecture plateforme. */
export const ADMIN_ORGANIZATION_SCOPED_RESOURCES = [
  'authorities',
  'verifications',
  'identifiers',
  'memberships',
  'invitations',
  'fiscal-years',
  'roles',
  'grants',
] as const;

/** Ressource d'administration scoppée à une organisation précise. */
export type AdminOrganizationScopedResource = (typeof ADMIN_ORGANIZATION_SCOPED_RESOURCES)[number];

/**
 * Routes du groupe `[locale]/(app)/admin/*` — outils réservés aux
 * utilisateurs disposant d'un rôle plateforme actif.
 */
export const adminPaths = {
  /** Tableau de bord général de l'administration GUC. */
  home: '/admin',
  /** Tableau de bord administratif d'un pays fiscal précis. */
  countryHome: (countryCode: string) => `/admin/${encodeURIComponent(countryCode.toUpperCase())}`,
  /** Organisations (listing, curation marketplace). */
  organizations: '/admin/organizations',
  organizationDetail: (id: string) => `/admin/organizations/${id}`,
  /** Route d'une ressource associée à une organisation précise. */
  organizationResourceForOrganization: (id: string, resource: AdminOrganizationScopedResource) =>
    `/admin/organizations/${encodeURIComponent(id)}/${resource}`,
  organizationRolePermissionsForRole: (organizationId: string, roleId: string) =>
    `/admin/organizations/${encodeURIComponent(organizationId)}/roles/${encodeURIComponent(roleId)}/permissions`,
  /** Utilisateurs (liste et overlays de consultation, statut, anonymisation). */
  users: '/admin/users',
  /** Racine des vues d'administration scoppées à un compte. */
  userScope: (id: string) => `/admin/users/${id}`,
  userScopeRoot: '/admin/user',
  /** Route d'une ressource associée à un compte précis. */
  userResourceForUser: (id: string, resource: AdminUserScopedResource) =>
    `/admin/users/${id}/${resource}`,
  /** Permissions effectives agrégées pour un compte précis. */
  userPermissionsForUser: (id: string) => `/admin/users/${id}/permissions`,
  /** Sessions associées à un compte précis. */
  userSessionsForUser: (id: string) => `/admin/users/${id}/sessions`,
  /** Consentements associés à un compte précis. */
  userConsentsForUser: (id: string) => `/admin/users/${id}/consents`,
  /** Appareils associés à un compte précis. */
  userDevicesForUser: (id: string) => `/admin/users/${id}/devices`,
  /** Facteurs MFA associés à un compte précis. */
  userMfaFactorsForUser: (id: string) => `/admin/users/${id}/mfa-factors`,
  /** Identités OAuth associées à un compte précis. */
  userOAuthIdentitiesForUser: (id: string) => `/admin/users/${id}/oauth-identities`,
  /** Préfixe technique des routes de référentiels (pas une page d’accueil). */
  referenceBase: '/admin/reference',
  referenceCountries: '/admin/reference/countries',
  referenceTaxAuthoritiesForCountry: (countryCode: string) =>
    `/admin/reference/countries/${encodeURIComponent(countryCode)}/tax-authorities`,
  referenceIdentifierSchemesForCountry: (countryCode: string) =>
    `/admin/reference/countries/${encodeURIComponent(countryCode)}/identifier-schemes`,
  referenceCurrencies: '/admin/reference/currencies',
  referenceExchangeRatesForCurrency: (currencyCode: string, side: 'base' | 'quote') =>
    `/admin/reference/currencies/${encodeURIComponent(currencyCode)}/exchange-rates/${side}`,
  referenceLocales: '/admin/reference/locales',
  referenceExchangeRates: '/admin/reference/exchange-rates',
  referenceIdentifierSchemes: '/admin/reference/identifier-schemes',
  referenceTaxAuthorities: '/admin/reference/tax-authorities',
  /** Liste des centres sous l’UUID de leur administration parente. */
  referenceTaxCentresForAuthority: (authorityId: string) =>
    `/admin/reference/tax-authorities/${encodeURIComponent(authorityId)}/tax-centres`,
  referenceTaxCentreDetail: (authorityId: string, centreId: string) =>
    `/admin/reference/tax-authorities/${encodeURIComponent(authorityId)}/tax-centres/${encodeURIComponent(centreId)}`,
  /** Contrôle d’accès (rôles, catalogue de permissions et grants). */
  permissions: '/admin/access/permissions',
  roles: '/admin/access/roles',
  rolePermissionsForRole: (roleId: string) =>
    `/admin/access/roles/${encodeURIComponent(roleId)}/permissions`,
  grants: '/admin/access/grants',
  /** Support (tickets masqués via `v_support_tickets_masked`). */
  supportTickets: '/admin/support/tickets',
  supportTicketMessages: '/admin/support/messages',
  /** Référentiels globaux du catalogue marketplace. */
  marketplace: '/admin/marketplace',
  marketplaceCategories: '/admin/marketplace/categories',
  marketplaceProductTypes: '/admin/marketplace/product-types',
  /** Audit, anomalies, conformité. */
  auditEvents: '/admin/compliance/audit-events',
  retentionPolicies: '/admin/compliance/retention-policies',
  /** Intégrations plateforme. Les ressources enfants gardent les identifiants de leurs parents. */
  integrations: '/admin/integrations',
  integrationProviders: '/admin/integrations/providers',
  integrationProviderConnections: (providerId: string) =>
    `/admin/integrations/providers/${encodeURIComponent(providerId)}/connections`,
  integrationConnectionCapabilities: (providerId: string, connectionId: string) =>
    `/admin/integrations/providers/${encodeURIComponent(providerId)}/connections/${encodeURIComponent(connectionId)}/capabilities`,
  integrationCapabilityHealth: (providerId: string, connectionId: string, capabilityId: string) =>
    `/admin/integrations/providers/${encodeURIComponent(providerId)}/connections/${encodeURIComponent(connectionId)}/capabilities/${encodeURIComponent(capabilityId)}/health`,
  integrationConnectionExchanges: (providerId: string, connectionId: string) =>
    `/admin/integrations/providers/${encodeURIComponent(providerId)}/connections/${encodeURIComponent(connectionId)}/exchanges`,
  integrationConnectionInboundEvents: (providerId: string, connectionId: string) =>
    `/admin/integrations/providers/${encodeURIComponent(providerId)}/connections/${encodeURIComponent(connectionId)}/inbound-events`,
  integrationProviderPlans: (providerId: string) =>
    `/admin/integrations/providers/${encodeURIComponent(providerId)}/plans`,
  integrationConnections: '/admin/integrations/connections',
  integrationCapabilities: '/admin/integrations/capabilities',
  integrationHealth: '/admin/integrations/health',
  integrationExchanges: '/admin/integrations/exchanges',
  integrationInboundEvents: '/admin/integrations/inbound-events',
  integrationPlans: '/admin/integrations/plans',
  integrationCapabilityTypes: '/admin/integrations/capability-types',
  /** Notifications plateforme (templates, deliveries). */
  messageTemplates: '/admin/notifications/message-templates',
  /** App Platform (apps, installations, webhooks). */
  appListings: '/admin/app-platform/app-listings',
  extensionPoints: '/admin/app-platform/extension-points',
  appPlans: '/admin/app-platform/app-plans',
  appVersions: '/admin/app-platform/app-versions',
  appCredentials: '/admin/app-platform/app-credentials',
  apiScopes: '/admin/app-platform/api-scopes',
  webhookTopics: '/admin/app-platform/webhook-topics',
  apiRateLimitPolicies: '/admin/app-platform/api-rate-limit-policies',
  /** Ressources comptables administrées par la plateforme. */
  accounting: '/admin/accounting',
  accountPlans: '/admin/accounting/plans',
  accountPlanDetail: (id: string) => overlayPath('/admin/accounting/plans', { mode: 'view', id }),
  accountingCategories: '/admin/accounting/categories',
  ledgerAccounts: '/admin/accounting/accounts',
  planLedgerAccounts: (planId: string) =>
    `/admin/accounting/plans/${encodeURIComponent(planId)}/accounts`,
  /** Paiements plateforme (providers, attempts). */
  paymentProviders: '/admin/payments/providers',
  /** Marketplace plateforme (référentiels globaux et curation). */
  adminMarketplaceCategories: '/admin/marketplace/categories',
  adminMarketplaceProductTypes: '/admin/marketplace/product-types',
  adminMarketplaceAttributes: '/admin/marketplace/attributes',
  adminMarketplaceSuggestions: '/admin/marketplace/suggestions',
  adminMarketplacePublished: '/admin/marketplace/published',
  /** Entrée de la fiscalité plateforme, globale ou sélectionnée par pays. */
  tax: '/admin/tax',
  /** Base de route fiscale d’un pays ISO alpha-2 sous `/admin/:countryCode/tax`. */
  taxCountry: (countryCode: string) => `${adminPaths.countryHome(countryCode)}/tax`,
  /** Liste des règles fiscales d’un pays. */
  taxRulesForCountry: (countryCode: string) => `${adminPaths.taxCountry(countryCode)}/rules`,
  /** Fiscalité plateforme (rules, rule sets). */
  taxRules: '/admin/tax/rules',
  taxRegimes: '/admin/tax/regimes',
  taxRuleSets: '/admin/tax/rule-sets',
  taxObligationTypes: '/admin/tax/obligation-types',
  taxRuleTestCases: '/admin/tax/rule-test-cases',
} as const;

/**
 * Lit le code pays présent dans une route admin canonique ou fiscale historique.
 *
 * @param pathname Chemin sans préfixe locale.
 * @returns Code ISO alpha-2 normalisé, ou `null` hors route pays.
 */
export function getAdminCountryCodeFromPathname(pathname: string): string | null {
  const countryHomeMatch = pathname.match(/^\/admin\/([A-Za-z]{2})(?=\/|$)/);
  const legacyTaxMatch = pathname.match(/^\/admin\/tax\/([A-Za-z]{2})(?=\/|$)/);
  const countryCode = countryHomeMatch?.[1] ?? legacyTaxMatch?.[1];
  return countryCode?.toUpperCase() ?? null;
}

// ════════════════════════════════════════════════════════════════════════════
// OVERLAY — URL builders
// ════════════════════════════════════════════════════════════════════════════

/**
 * Cible d'ouverture d'un overlay de ressource.
 *
 *   - `{ mode: 'create' }` → `?create`
 *   - `{ mode: 'create', formView: 'fashion' }` → `?create&form=fashion`
 *   - `{ mode: 'view', id }` → `?view=<id>`
 *   - `{ mode: 'edit', id }` → `?edit=<id>`
 *   - `{ mode: 'edit', id, formView: 'status' }` → `?edit=<id>&form=status`
 */
export type OverlayTarget =
  | { mode: 'create'; parentId?: string; formView?: string }
  | { mode: 'view'; id: string }
  | { mode: 'edit'; id: string; formView?: string }
  | {
      mode: 'foreign-view';
      resource: string;
      id: string;
      parentId?: string;
    }
  | {
      mode: 'foreign-create';
      resource: string;
      parentId?: string;
      formView?: string;
    }
  | {
      mode: 'foreign-edit';
      resource: string;
      id: string;
      parentId?: string;
      formView?: string;
    };

const FOREIGN_OVERLAY_RESOURCES: Record<string, string> = {
  '/admin/access/grants': 'access.grants',
  '/admin/access/permissions': 'access.permissions',
  '/admin/access/roles': 'access.roles',
  '/admin/accounting/categories': 'accounting.categories',
  '/admin/accounting/plans': 'accounting.plans',
  '/admin/organizations': 'organizations.organizations',
  '/admin/reference/countries': 'reference.countries',
  '/admin/reference/currencies': 'reference.currencies',
  '/admin/reference/exchange-rates': 'reference.exchange-rates',
  '/admin/reference/identifier-schemes': 'reference.identifier-schemes',
  '/admin/reference/locales': 'reference.locales',
  '/admin/reference/tax-authorities': 'reference.tax-authorities',
  '/admin/users': 'auth.users',
};

/**
 * Construit l'URL d'ouverture d'un overlay.
 *
 * @param resourcePath — chemin de base locale-free (ex. `adminPaths.referenceCountries`).
 * @param target       — cible (create / view / edit).
 * Les ressources du registre transversal restent sur la route courante.
 * Les autres conservent la navigation historique vers leur route dédiée.
 *
 * @example
 *   overlayPath(adminPaths.referenceCountries, { mode: 'view', id: 'CM' })
 *   // → '?ref=reference.countries&view=CM'
 *
 *   overlayPath(adminPaths.referenceCountries, { mode: 'create' })
 *   // → '?ref=reference.countries&create='
 */
export function overlayPath(resourcePath: string, target: OverlayTarget): string {
  if (target.mode === 'foreign-create') {
    return resourceOverlayPath(target.resource, {
      mode: 'create',
      parentId: target.parentId,
      formView: target.formView,
    });
  }
  if (target.mode === 'foreign-view') {
    return resourceOverlayPath(target.resource, {
      mode: 'view',
      id: target.id,
      parentId: target.parentId,
    });
  }
  if (target.mode === 'foreign-edit') {
    return resourceOverlayPath(target.resource, {
      mode: 'edit',
      id: target.id,
      parentId: target.parentId,
      formView: target.formView,
    });
  }
  const foreignResource = FOREIGN_OVERLAY_RESOURCES[resourcePath];
  if (foreignResource) return resourceOverlayPath(foreignResource, target);

  if (target.mode === 'create') {
    const query = new URLSearchParams({ create: '' });
    if (target.parentId) query.set('parentId', target.parentId);
    if (target.formView) query.set('form', target.formView);
    return `${resourcePath}?${query.toString()}`;
  }
  const query = new URLSearchParams({ [target.mode]: target.id });
  if (target.mode === 'edit' && target.formView) {
    query.set('form', target.formView);
  }
  return `${resourcePath}?${query.toString()}`;
}

/**
 * Construit une cible d'overlay qualifiée sans changer la route courante.
 *
 * Le marqueur `ref` permet au registre global de résoudre une
 * ressource d'une autre feature; `overlayParent` conserve son contexte
 * lorsqu'elle est scoppée à un parent.
 */
export function resourceOverlayPath(
  resource: string,
  target:
    | { mode: 'view' | 'edit'; id: string; parentId?: string; formView?: string }
    | { mode: 'create'; parentId?: string; formView?: string },
  parentId = target.parentId,
): string {
  const query = new URLSearchParams({ ref: resource });
  if (target.mode === 'create') {
    query.set('create', '');
    if (target.formView) query.set('form', target.formView);
  } else {
    query.set(target.mode, target.id);
    if (target.mode === 'edit' && target.formView) {
      query.set('form', target.formView);
    }
  }
  if (parentId) query.set('overlayParent', parentId);
  return `?${query.toString()}`;
}

/**
 * Change l'état de l'overlay sans relancer la navigation Next.js de la page.
 * La route et les autres paramètres restent inchangés.
 */
export function setOverlayTarget(target: OverlayTarget | null, replace = false): void {
  if (typeof window === 'undefined') return;

  const url = new URL(window.location.href);
  url.searchParams.delete('view');
  url.searchParams.delete('edit');
  url.searchParams.delete('create');
  url.searchParams.delete('form');
  url.searchParams.delete('ref');
  url.searchParams.delete('overlayParent');
  url.searchParams.delete('parentId');

  if (target?.mode === 'create') {
    url.searchParams.set('create', '');
    if (target.parentId) url.searchParams.set('parentId', target.parentId);
    if (target.formView) url.searchParams.set('form', target.formView);
  } else if (
    target?.mode === 'foreign-create' ||
    target?.mode === 'foreign-view' ||
    target?.mode === 'foreign-edit'
  ) {
    const foreignTarget =
      target.mode === 'foreign-create'
        ? {
            mode: 'create' as const,
            parentId: target.parentId,
            formView: target.formView,
          }
        : target.mode === 'foreign-view'
          ? { mode: 'view' as const, id: target.id, parentId: target.parentId }
          : {
              mode: 'edit' as const,
              id: target.id,
              parentId: target.parentId,
              formView: target.formView,
            };
    const foreignQuery = new URLSearchParams(
      resourceOverlayPath(target.resource, foreignTarget).slice(1),
    );
    foreignQuery.forEach((value, key) => url.searchParams.set(key, value));
  } else if (target) {
    url.searchParams.set(target.mode, target.id);
    if (target.mode === 'edit' && target.formView) {
      url.searchParams.set('form', target.formView);
    }
  }

  const nextUrl = `${url.pathname}${url.search}${url.hash}`;
  if (replace) {
    window.history.replaceState(null, '', nextUrl);
  } else {
    window.history.pushState(null, '', nextUrl);
  }
}

export type AdminPath = (typeof adminPaths)[keyof typeof adminPaths];

// ════════════════════════════════════════════════════════════════════════════
// PUBLIC — pages accessibles SANS session (`[locale]/(public)/*` + `(portal)`)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Routes publiques (marketplace, portail client).
 *
 * ⚠️ **Marketplace publique** — annuaire des organisations publiées, PAS
 *    un catalogue global. Chaque org a sa propre page
 *    (`/marketplace/:slug`) avec son catalogue filtré.
 *
 * ⚠️ **Portail client** — landing d'une organisation pour ses clients
 *    (`<slug>.guc.cm/portal`). Sert aux paiements de factures, aux
 *    commandes marketplace, etc.
 */
export const publicPaths = {
  /** Landing principale. */
  home: '/',
  /** Présentation du GUC. */
  about: '/about',
  /** Fonctionnalités de la plateforme. */
  features: '/features',
  /** Centre d'assistance public. */
  support: '/support',
  /** Landing marketplace (liste des orgs publiées). */
  marketplace: '/marketplace',
  /** Page publique d'une org (`GET /v1/organizations/marketplace/:slug`). */
  marketplaceOrg: (slug: string) => `/marketplace/${slug}`,
  /** Lookup léger branding (utilisé pour `<link rel="preload">`). */
  marketplaceOrgLookup: (slug: string) => `/marketplace/${slug}/lookup`,
  /** Portail client d'une org (`<slug>.guc.cm/portal`). */
  portalOrg: (slug: string) => `/portal/${slug}`,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// BFF — Next.js route handlers (`app/api/*` + `app/api/auth/callback`)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Routes BFF (Backend For Frontend) — route handlers Next.js.
 *
 * ⚠️ **Chemins ABSOLUS** — appelés par `fetch()` côté client ou par le
 *    navigateur. **Hors `[locale]`** (pas de préfixe next-intl).
 *
 * ⚠️ **Périmètre strict — UNIQUEMENT les routes qui posent/effacent un
 *    cookie httpOnly `guc_session`** (le navigateur ne peut pas le faire
 *    cross-domain) :
 *      - `login` / `loginByOrg` — pose le cookie après credentials OK ;
 *      - `register` / `registerByOrg` — pose le cookie à la création ;
 *      - `mfaChallenge` — pose le cookie au 2ᵉ facteur validé ;
 *      - `logout` — efface le cookie (`Max-Age=0`) ;
 *      - `refresh` — rotation silencieuse du token ;
 *      - `callback` — cible OAuth (cookie déjà posé par le backend) ;
 *      - `health` / `webhooks` — monitoring, callbacks externes.
 *
 * ⚠️ **NON-BFF — appels DIRECTS client → backend** via `lib/api/client.ts`
 *    (pas de cookie à manipuler) :
 *      - `POST /v1/auth/verify`     — valide un OTP, pas de session ;
 *      - `POST /v1/auth/password-reset/*`   — flow reset, pas de session.
 *    Ces endpoints vivent dans `features/auth/api/api.ts` (constantes
 *    backend), **PAS dans `BFF`**. Le client fetch `API.url/v1/auth/...`
 *    directement (CORS backend autorise `CORS_ORIGINS`).
 *
 * ⚠️ **Routes à slug** (`loginByOrg`, `registerByOrg`) — servies par UN
 *    SEUL fichier `login/[[...slug]]/route.ts` (optional catch-all) qui
 *    matche `/api/auth/login` ET `/api/auth/login/:slug`. Voir le handler.
 *
 * Cf. `app/api/.help` pour le rationnel complet « pourquoi un BFF ».
 */
export const BFF = {
  auth: {
    // ── Login (email + password) ──────────────────────────────────────
    /** `POST /api/auth/login` — pose le cookie `guc_session`. */
    login: '/api/auth/login',
    /** `POST /api/auth/login/{slug}` — login org-scoped. */
    loginByOrg: (slug: string) => `/api/auth/login/${slug}`,

    // ── MFA (2ᵉ facteur) ───────────────────────────────────────────────
    /** `POST /api/auth/mfa/challenge` — pose le cookie si challenge OK. */
    mfaChallenge: '/api/auth/mfa/challenge',
    /** `GET /api/auth/oauth/{provider}` — démarre OAuth avec l'identifiant d'appareil. */
    oauthAuthorize: (provider: string) => `/api/auth/oauth/${provider}`,

    // ── Session ────────────────────────────────────────────────────────
    /** `POST /api/auth/logout` — efface le cookie (`Max-Age=0`). */
    logout: '/api/auth/logout',
    /** `POST /api/auth/refresh` — rotation silencieuse du token. */
    refresh: '/api/auth/refresh',

    // ── OAuth callback ─────────────────────────────────────────────────
    /**
     * Cible de `OAUTH_SUCCESS_REDIRECT_URI` — le backend redirige ici
     * après login OAuth réussi (302). Lit le cookie (déjà posé par le
     * backend), résout locale + org, redirige vers `/{locale}/o/{orgId}/dashboard`.
     */
    callback: '/api/auth/callback',
  },

  /** `GET /api/health` — health check (`{status, version, uptime}`). */
  health: '/api/health',

  /** `POST /api/webhooks/{provider}` — webhooks entrants. */
  webhooks: (provider: string) => `/api/webhooks/${provider}`,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// EXTERNAL LINKS — URLs stables hors app
// ════════════════════════════════════════════════════════════════════════════

/**
 * Liens externes (documentation, support, pages légales).
 *
 * ⚠️ **Stables** — ces URLs sont référencées dans les emails, les
 *    CGU, les métadonnées SEO. Un changement casse les liens existants.
 */
export const EXTERNAL_LINKS = {
  docs: 'https://docs.guc.cm',
  support: 'mailto:support@guc.cm',
  privacy: 'https://guc.cm/privacy',
  terms: 'https://guc.cm/terms',
  status: 'https://status.guc.cm',
} as const;

// ════════════════════════════════════════════════════════════════════════════
// TYPE UNIONS (utiles pour breadcrumbs, guards, etc.)
// ════════════════════════════════════════════════════════════════════════════

/** Toutes les routes auth (`href` attendus par `<Link>`) — matcher `proxy.ts`. */
export type AuthPath = (typeof authPaths)[keyof typeof authPaths];

/** Toutes les routes me self-service. */
export type MePath = (typeof mePaths)[keyof typeof mePaths];

/** Sous-ensemble public (`/marketplace`, `/portal/:slug`). */
export type PublicPath =
  | (typeof publicPaths)['marketplace']
  | ReturnType<typeof publicPaths.marketplaceOrg>
  | ReturnType<typeof publicPaths.portalOrg>;

/** Toutes les routes plateforme. */

/**
 * Check helper — path appartient-il à un groupe ?
 *
 * Utile pour `proxy.ts` (skip next-intl sur `/api/*` et `/auth/callback`)
 * et pour `<AppBreadcrumb />` (détermine le label de section).
 */
export function isAuthPath(path: string): boolean {
  return (
    path === authPaths.login ||
    path.startsWith('/login/') ||
    path === authPaths.register ||
    path.startsWith('/register/') ||
    path === authPaths.verify ||
    path === authPaths.resetPassword ||
    path.startsWith('/reset-password/') ||
    path === authPaths.mfa
  );
}
