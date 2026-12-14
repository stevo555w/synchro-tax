/**
 * Rôle : **Sidebar principale de l'app** — navigation complète
 * org-scoped, "me" et "admin", avec sous-panneaux de navigation,
 * gating par permissions (`PermissionGate` + `hasPermission`),
 * sections header (logo, sélection de pays fiscal ou sélecteur
 * d'organisation) / content (nav principale + secondaire) / footer
 * (user menu).
 *
 * **Structure shadcn Sidebar block** (navigation compacte) :
 *
 *   ```
 *     Sidebar variant="sidebar"
 *     ├── SidebarHeader (logo, sélecteur fiscal, retour au dashboard
 *     │                  depuis /me ou sélecteur d'organisation)
 *   ├── SidebarContent
 *   │   ├── NavGroup "Pilotage"
 *   │   │   ├── Tableau de bord (link)
 *   │   │   └── Rapports (link, permission: reports.read)
 *   │   ├── NavGroup "Opérations"
 *   │   │   ├── Comptabilité (collapsible)
 *   │   │   ├── Facturation (collapsible)
 *   │   │   ├── Déclarations (collapsible)
 *   │   │   └── Paiements (link)
 *   │   ├── NavGroup "Marketplace"
 *   │   │   └── Catalogue (collapsible)
 *   │   ├── NavGroup "Organisation" (settings)
 *   │   │   └── ... (membres, rôles, identifiants, branding)
 *   │   ├── NavGroup "Plateforme" (conditionnel — admins uniquement)
 *   │   └── NavSecondary (mt-auto — support, docs, feedback)
 *   └── SidebarFooter (p-2)
 *       └── UserMenu (size="md", side="right" desktop / "top" mobile)
 *   ```
 *
 * **Org context** — extrait `orgId` depuis `usePathname()`
 * (`/o/:orgId/...`) OU retombe sur `session.organizations[0].id`.
 * Tous les `url` de nav sont des templates `/o/:orgId/...` résolus
 * à l'org courante. Navigation cohérente qu'on soit en train de
 * consulter une org spécifique ou la racine.
 *
 * **Gating par permissions** — 2 niveaux :
 *
 *   1. **Pre-filter** — `filterNavByPermissions(items, perms)`
 *      supprime les items sans permission AVANT le rendu. Un groupe
 *      entièrement vide est supprimé. Effet : aucun DOM inutile,
 *      performance optimale. `perms = session.permissions` (union
 *      globale — suffisant pour cacher/montrer des entrées de menu).
 *
 *   2. **`<PermissionGate>`** — non utilisé ici, car le
 *      pre-filter couvre 100 % des cas nav statiques. `PermissionGate`
 *      reste nécessaire pour les boutons d'action dans les pages
 *      (write, issue, publish…), où la permission dépend du contexte
 *      org-spécifique (`getOrgPermissions(orgId)`).
 *
 * ⚠️ **Base-ui render pattern** — TOUS les `<SidebarMenuButton>`
 *    utilisent `render={<Link href="…" />}` pour la navigation.
 *    PAS de `asChild` (base-ui n'a pas cette API). Idem pour
 *    `<DropdownMenuTrigger>` (dans les composants enfants).
 *
 * ⚠️ **Groupes de navigation** — les entrées avec `items` ouvrent un
 *    panneau de sous-navigation latéral, de même largeur que la sidebar.
 *    Les groupes imbriqués s'affichent dans ce même panneau avec un retour
 *    vers leur parent. L'ouverture est animée et respecte la réduction
 *    des animations.
 *
 * ⚠️ **Fond des items** — les entrées inactives restent neutres.
 *    Le lien actif reprend le fond de surface `bg-background`; un groupe
 *    parent n'est actif que sur sa propre route ou lorsque sa sous-nav est fermée.
 *
 * ⚠️ **Active state** — détecté via `usePathname()`. Comparaison
 *    comparaison de route avec frontière de segment pour que les pages
 *    de détail restent rattachées à leur entrée de navigation.
 *
 * ⚠️ **Sidebar collapsed (icon-only)** — en mode `collapsible="icon"`,
 *    les libellés disparaissent, seuls les icônes restent.
 *    `tooltip={item.title}` sur chaque `SidebarMenuButton` affiche
 *    le libellé au hover. **Ne PAS retirer `tooltip`** — sans lui,
 *    l'utilisateur ne connaît pas la destination des icônes.
 *
 * ⚠️ **Mobile** — `SidebarProvider` (dans `app-shell.tsx`) transforme
 *    automatiquement la sidebar en Sheet overlay sur mobile. Les
 *    sélecteurs d'organisation et de pays fiscaux y sont aussi rendus.
 *
 * ⚠️ **`variant="sidebar"`** — sidebar pleine hauteur à gauche du
 *    contenu. Le `app-shell` utilise `<SidebarProvider>` et place le
 *    header de page dans `<SidebarInset>`.
 *
 * ⚠️ **`useAuth()` — session nullable** — pendant l'hydratation ou
 *    une 401, `session` peut être `null`. Le composant rend une
 *    sidebar vide (juste le brand + nav secondaire) sans crash. Les
 *    permissions sont traitées comme `new Set()` (aucun item gated
 *    ne s'affiche).
 *
 * ⚠️ **`useTranslations` — clés nav** — chaque libellé prédéfini est
 *    traduit par `navigation.sidebar.<key>`. Les configurations
 *    personnalisées sans `translationKey` gardent leur titre fourni.
 *
 * Dépend de :
 *   - `react` (`useMemo`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `framer-motion` (`AnimatePresence`, `motion`, `useReducedMotion`)
 *   - `@/i18n/navigation` (`Link`, `usePathname`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `@/lib/auth/permissions` (`hasPermission`, `hasAnyPermission`)
 *   - `@/lib/constants/permissions` (`PERMISSION`, `PermissionCode`)
 *   - `@/features/tax/scope/hooks` (`useTaxScope`)
 *   - `@/features/tax/scope/routes` (`getTaxScopeBasePath`)
 *   - `@/components/layout/site-logo` (`SiteLogo`)
 *   - `@/components/layout/organization-switcher`
 *     (`OrganizationSwitcher`)
 *   - `@/components/layout/tax-scope-switcher`
 *     (`TaxScopeSwitcher`, chargé uniquement pour les validateurs)
 *   - `@/components/layout/user-menu` (`UserMenu`)
 *   - `@workspace/ui/components/sidebar` (`Sidebar`,
 *     `SidebarContent`, `SidebarFooter`, `SidebarGroup`,
 *     `SidebarGroupContent`, `SidebarHeader`, `SidebarMenu`,
 *     `SidebarMenuButton`, `SidebarMenuItem`, `SidebarSeparator`)
 *   - `@hugeicons/core-free-icons` (`ArrowLeft01Icon`, `Home01Icon`, `ChartHistogramIcon`,
 *     `BookOpen01Icon`, `File02Icon`, `CheckmarkCircle02Icon`,
 *     `Wallet02Icon`, `Store01Icon`, `Building03Icon`,
 *     `UserMultiple02Icon`, `Shield01Icon`, `Settings01Icon`,
 *     `ChevronDownIcon`, `HelpCircleIcon`, `Message02Icon`,
 *     `Notification03Icon`, `CreditCardIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/app-shell.tsx` — `<AppSidebar />` dans un
 *     `<SidebarProvider>`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import { useLocale, useTranslations } from 'next-intl';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Activity01Icon,
  ArrowLeft01Icon,
  ArrowDataTransferHorizontalIcon,
  Audit01Icon,
  BookOpen01Icon,
  BrowserIcon,
  Building03Icon,
  CalculatorIcon,
  ChartHistogramIcon,
  CheckmarkCircle02Icon,
  ChevronDownIcon,
  CreditCardIcon,
  CubeIcon,
  FileClockIcon,
  File02Icon,
  FileCheckIcon,
  FileSpreadsheetIcon,
  FileVerifiedIcon,
  GaugeIcon,
  GitBranchIcon,
  Globe02Icon,
  HelpCircleIcon,
  Home01Icon,
  Key01Icon,
  Key02Icon,
  Layers01Icon,
  Mail01Icon,
  Message02Icon,
  Notification03Icon,
  Plug01Icon,
  PuzzleIcon,
  QrCode01Icon,
  Settings01Icon,
  Shield01Icon,
  Store01Icon,
  TestTubeIcon,
  Ticket01Icon,
  UserMultiple02Icon,
  Wallet02Icon,
  WebhookIcon,
  InboxIcon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { OrganizationSwitcher } from '@/components/layout/organization-switcher';
import { SiteLogo } from '@/components/layout/site-logo';
import { UserMenu } from '@/components/layout/user-menu';
import { AccountingSidebarNav } from '@/features/accounting/admin-sidebar-nav';
import { AccessControlSidebarNav } from '@/features/access/sidebar-nav';
import { IntegrationsSidebarNav } from '@/features/integrations/sidebar-nav';
import { MarketplaceSidebarNav } from '@/features/marketplace/sidebar-nav';
import { ReferenceSidebarNav } from '@/features/reference/sidebar-nav';
import { TaxSidebarNav } from '@/features/tax/admin-sidebar-nav';
import { PERMISSION, type PermissionCode } from '@/lib/constants/permissions';
import { useTaxScope } from '@/features/tax/scope/hooks';
import { getTaxScopeBasePath } from '@/features/tax/scope/routes';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { hasAnyPermission, hasPermission } from '@/lib/auth/permissions';
import {
  adminPaths,
  dashboardPaths,
  getAdminCountryCodeFromPathname,
  mePaths,
  orgPaths,
} from '@/lib/constants/routes';
import { useAuth } from '@/providers/auth-provider';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from '@workspace/ui/components/sidebar';
import { cn } from '@workspace/ui/lib/utils';

const TaxScopeSidebarSwitcher = dynamic(
  () => import('@/components/layout/tax-scope-switcher').then((module) => module.TaxScopeSwitcher),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center px-3 group-data-[collapsible=icon]:justify-center">
        <SiteLogo
          href={null}
          variant="default"
          size="sm"
          logoSrc="/icons/logo.png"
          darkLogoSrc="/icons/logo-dark.png"
        />
      </div>
    ),
  },
);

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Item de navigation — feuille (lien direct) ou groupe (collapsible).
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — la config est exposée
 *    via `navConfig` prop pour override par le caller.
 */
export interface NavLeafItem {
  /** Discriminant — force la distinction avec `NavGroupItem`. */
  type: 'leaf';
  /** Titre affiché (traduit via `navigation.sidebar.<key>` si configuré). */
  title: string;
  /** Clé de traduction dans `navigation.sidebar`, si le libellé est prédéfini. */
  translationKey?: SidebarTranslationKey;
  /** Clé de traduction d'une courte description affichée sous le libellé. */
  descriptionTranslationKey?: SidebarTranslationKey;
  /** Icône hugeicons (rendue `size-5` en mode expanded). */
  icon: IconSvgElement;
  /**
   * Template d'URL. `:orgId` remplacé par l'org courante. Si l'URL
   * ne contient PAS `:orgId`, elle est utilisée telle quelle
   *    (routes globales comme `/dashboard`, `/me`, `/admin`).
   */
  url: string;
  /**
   * Permission unique requise pour afficher l'item.
   * `undefined` = toujours visible (ex. Tableau de bord).
   */
  permission?: PermissionCode;
  /** Toutes les permissions listées sont requises (ET logique). */
  allPermissions?: readonly PermissionCode[];
  /**
   * Permissions alternatives (OU logique). Si fourni, ignoré si
   * `permission` présent.
   */
  anyPermission?: readonly PermissionCode[];
  /** Ne marque l'item actif que lorsque son URL correspond exactement. */
  exact?: boolean;
  /**
   * Badge numérique (ex. compteur de tâches). Non implémenté en v1
   * — stub pour compat future.
   */
  badge?: number;
}

/**
 * Groupe de navigation — parent avec sous-items, éventuellement imbriqués.
 */
export interface NavGroupItem {
  /** Discriminant. */
  type: 'group';
  /** Titre du groupe (parent). */
  title: string;
  /** Clé de traduction dans `navigation.sidebar`, si le libellé est prédéfini. */
  translationKey?: SidebarTranslationKey;
  /** Clé de traduction d'une courte description affichée sous le libellé. */
  descriptionTranslationKey?: SidebarTranslationKey;
  /** Icône du groupe. */
  icon: IconSvgElement;
  /**
   * URL du premier écran du groupe. Elle sert aussi d'identifiant stable
   * pour le sous-panneau; les destinations restent celles des sous-items.
   */
  url?: string;
  /** Navigue vers `url` au clic du parent, tout en gardant son sous-menu. */
  navigateToUrlOnClick?: boolean;
  /**
   * Permission requise pour AFFICHER le groupe. Ignoré si
   * `items` contient au moins un item autorisé (le groupe est
   * visible si au moins un enfant l'est).
   */
  permission?: PermissionCode;
  /** Toutes les permissions listées sont requises (ET logique). */
  allPermissions?: readonly PermissionCode[];
  /** Sous-items, éventuellement groupés sur plusieurs niveaux. */
  items: NavItem[];
  /** Rendu spécialisé d'un panneau de navigation dynamique. */
  customContent?:
    | 'admin-access-control'
    | 'admin-accounting'
    | 'admin-integrations'
    | 'admin-marketplace'
    | 'admin-reference'
    | 'admin-tax';
}

/**
 * Union discriminée — item de nav (feuille ou groupe).
 */
export type NavItem = NavLeafItem | NavGroupItem;

/**
 * Section de navigation dont les items sont séparés visuellement.
 */
export interface NavSection {
  /**
   * Libellé de compatibilité et d'identification. Il n'est pas affiché;
   * les sections sont distinguées par un séparateur.
   */
  label?: string;
  /** Clé de traduction dans `navigation.sidebar`, si la section est prédéfinie. */
  labelTranslationKey?: SidebarTranslationKey;
  /** Items de la section. */
  items: NavItem[];
}

type SidebarTranslationKey =
  | 'dashboard'
  | 'reports'
  | 'sections.operations'
  | 'sections.management'
  | 'accounting'
  | 'entries'
  | 'categories'
  | 'businessParties'
  | 'periods'
  | 'documents'
  | 'treasury'
  | 'ledger'
  | 'payroll'
  | 'countries'
  | 'currencies'
  | 'locales'
  | 'exchangeRates'
  | 'identifierSchemes'
  | 'taxAuthorities'
  | 'permissions'
  | 'grants'
  | 'taxRules'
  | 'taxRegimes'
  | 'taxRuleSets'
  | 'taxObligationTypes'
  | 'taxRuleTestCases'
  | 'integrationsDescription'
  | 'organizationServices'
  | 'organizationServicesDescription'
  | 'organizationServicesOverview'
  | 'servicePriorities'
  | 'servicePrioritiesDescription'
  | 'serviceSubscriptions'
  | 'serviceSubscriptionsDescription'
  | 'integrationProviders'
  | 'integrationCapabilityTypes'
  | 'integrationConnections'
  | 'integrationCapabilities'
  | 'integrationHealth'
  | 'integrationExchanges'
  | 'integrationInboundEvents'
  | 'integrationPlans'
  | 'integrationSubscriptions'
  | 'appListings'
  | 'extensionPoints'
  | 'appPlans'
  | 'appVersions'
  | 'appCredentials'
  | 'apiScopes'
  | 'webhookTopics'
  | 'apiRateLimitPolicies'
  | 'supportTickets'
  | 'supportTicketMessages'
  | 'auditEvents'
  | 'retentionPolicies'
  | 'accountPlans'
  | 'adminAccountingCategories'
  | 'adminLedgerAccounts'
  | 'adminLedgerAccounts'
  | 'paymentProviders'
  | 'messageTemplates'
  | 'adminMarketplaceCategories'
  | 'adminMarketplaceProductTypes'
  | 'adminMarketplaceAttributes'
  | 'adminMarketplaceSuggestions'
  | 'adminMarketplacePublished'
  | 'taxRulesDescription'
  | 'taxRuleSetsDescription'
  | 'taxRegimesDescription'
  | 'taxObligationTypesDescription'
  | 'taxRuleTestCasesDescription'
  | 'integrationProvidersDescription'
  | 'integrationCapabilityTypesDescription'
  | 'integrationConnectionsDescription'
  | 'integrationCapabilitiesDescription'
  | 'integrationHealthDescription'
  | 'integrationExchangesDescription'
  | 'integrationInboundEventsDescription'
  | 'integrationPlansDescription'
  | 'integrationSubscriptionsDescription'
  | 'appListingsDescription'
  | 'extensionPointsDescription'
  | 'appPlansDescription'
  | 'appVersionsDescription'
  | 'appCredentialsDescription'
  | 'apiScopesDescription'
  | 'webhookTopicsDescription'
  | 'apiRateLimitPoliciesDescription'
  | 'supportTicketsDescription'
  | 'supportTicketMessagesDescription'
  | 'auditEventsDescription'
  | 'retentionPoliciesDescription'
  | 'paymentProvidersDescription'
  | 'accountPlansDescription'
  | 'adminAccountingCategoriesDescription'
  | 'adminLedgerAccountsDescription'
  | 'adminLedgerAccountsDescription'
  | 'supportDescription'
  | 'complianceDescription'
  | 'paymentsDescription'
  | 'accountingDescription'
  | 'marketplaceDescription'
  | 'messageTemplatesDescription'
  | 'adminMarketplaceCategoriesDescription'
  | 'adminMarketplaceProductTypesDescription'
  | 'adminMarketplaceAttributesDescription'
  | 'adminMarketplaceSuggestionsDescription'
  | 'adminMarketplacePublishedDescription'
  | 'invoicing'
  | 'invoices'
  | 'declarations'
  | 'cases'
  | 'payments'
  | 'sections.marketplace'
  | 'marketplace'
  | 'marketplaceHome'
  | 'catalog'
  | 'products'
  | 'sections.organization'
  | 'settings'
  | 'overview'
  | 'members'
  | 'roles'
  | 'identifiers'
  | 'branding'
  | 'sections.administration'
  | 'users'
  | 'usersDescription'
  | 'organizationsDescription'
  | 'accessControlDescription'
  | 'referenceDescription'
  | 'sessions'
  | 'consents'
  | 'organizations'
  | 'accessControl'
  | 'reference'
  | 'tax'
  | 'integrations'
  | 'applications'
  | 'support'
  | 'compliance'
  | 'notifications'
  | 'documentation'
  | 'whatsNew'
  | 'feedback'
  | 'sections.personal'
  | 'sections.security'
  | 'personalSpace'
  | 'personalSpaceDescription'
  | 'profile'
  | 'security'
  | 'securityDescription'
  | 'preferences'
  | 'preferencesDescription'
  | 'devices'
  | 'mfaFactors'
  | 'notificationPreferences'
  | 'dataRequests'
  | 'connectedAccounts'
  | 'sessionsDescription'
  | 'devicesDescription'
  | 'notificationsDescription'
  | 'privacyDescription'
  | 'accountsDescription'
  | 'profileDescription'
  | 'backToOrganizationDashboardDescription'
  | 'backToMainDashboardDescription'
  | 'email'
  | 'phone'
  | 'password'
  | 'account'
  | 'toggleGroup';

/**
 * Props du `<AppSidebar>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le composant expose
 *    une surface riche pour override côté caller.
 */
export interface AppSidebarProps extends ComponentProps<typeof Sidebar> {
  /**
   * Configuration de la navigation principale (override du défaut).
   * Permet à un caller (ex. layout d'une sous-section) de remplacer
   * entièrement le menu. Défaut : `DEFAULT_NAV_SECTIONS`.
   */
  navSections?: NavSection[];

  /**
   * Configuration de la navigation secondaire (bottom du content).
   * Défaut : `DEFAULT_SECONDARY_ITEMS`.
   */
  secondaryItems?: NavItem[];

  /** Afficher le logo de marque dans l'en-tête de la sidebar (défaut `false`). */
  showSiteLogo?: boolean;

  /**
   * Afficher le sélecteur d'organisation dans la sidebar (défaut `true`).
   */
  showOrgSwitcher?: boolean;

  /**
   * Réserver la hauteur de l'en-tête global avant le contenu de la sidebar.
   */
  showContentHeader?: boolean;

  /**
   * Afficher la nav secondaire en bottom (défaut `true`).
   */
  showSecondaryNav?: boolean;

  /**
   * Afficher le user menu en footer (défaut `true`).
   */
  showUserMenu?: boolean;

  /**
   * Classe CSS additionnelle sur `<Sidebar>` racine.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURATION DE NAVIGATION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sections de navigation principale par défaut.
 *
 * ⚠️ **Extensible** — passer `navSections` prop pour override.
 *
 * ⚠️ **URLs** — templates avec `:orgId`. Résolution via `buildUrl()`.
 */
const DEFAULT_NAV_SECTIONS: NavSection[] = [
  {
    label: '',
    items: [
      {
        type: 'leaf',
        title: 'Tableau de bord',
        translationKey: 'dashboard',
        icon: Home01Icon,
        url: '/o/:orgId/dashboard',
        exact: true,
        permission: PERMISSION.ORGANIZATION_READ,
      },
      {
        type: 'leaf',
        title: 'Rapports',
        translationKey: 'reports',
        icon: ChartHistogramIcon,
        url: '/o/:orgId/reports',
        permission: PERMISSION.AUDIT_READ,
      },
    ],
  },
  {
    label: 'Opérations',
    labelTranslationKey: 'sections.operations',
    items: [
      {
        type: 'group',
        title: 'Comptabilité',
        translationKey: 'accounting',
        icon: BookOpen01Icon,
        url: '/o/:orgId/accounting/accounting-entries',
        items: [
          {
            type: 'leaf',
            title: 'Écritures',
            translationKey: 'entries',
            icon: File02Icon,
            url: '/o/:orgId/accounting/accounting-entries',
            permission: PERMISSION.ACCOUNTING_READ,
          },
          {
            type: 'leaf',
            title: 'Catégories',
            translationKey: 'categories',
            icon: File02Icon,
            url: '/o/:orgId/accounting/accounting-categories',
            permission: PERMISSION.ACCOUNTING_READ,
          },
          {
            type: 'leaf',
            title: 'Plans comptables',
            translationKey: 'accountPlans',
            icon: File02Icon,
            url: '/o/:orgId/accounting/plans',
            permission: PERMISSION.ACCOUNTING_READ,
          },
          {
            type: 'leaf',
            title: 'Tiers',
            translationKey: 'businessParties',
            icon: UserMultiple02Icon,
            url: '/o/:orgId/accounting/business-parties',
            permission: PERMISSION.PARTIES_READ,
          },
          {
            type: 'leaf',
            title: 'Périodes',
            translationKey: 'periods',
            icon: File02Icon,
            url: '/o/:orgId/accounting/accounting-periods',
            permission: PERMISSION.ACCOUNTING_READ,
          },
        ],
      },
      {
        type: 'group',
        title: 'Facturation',
        translationKey: 'invoicing',
        icon: File02Icon,
        url: '/o/:orgId/invoicing',
        items: [
          {
            type: 'leaf',
            title: 'Factures',
            translationKey: 'invoices',
            icon: File02Icon,
            url: '/o/:orgId/invoicing/invoices',
            permission: PERMISSION.INVOICES_READ,
          },
        ],
      },
      {
        type: 'group',
        title: 'Déclarations',
        translationKey: 'declarations',
        icon: CheckmarkCircle02Icon,
        url: '/o/:orgId/declarations',
        items: [
          {
            type: 'leaf',
            title: 'Dossiers',
            translationKey: 'cases',
            icon: File02Icon,
            url: '/o/:orgId/declarations/declaration-cases',
            permission: PERMISSION.DECLARATIONS_READ,
          },
        ],
      },
      {
        type: 'leaf',
        title: 'Paiements',
        translationKey: 'payments',
        icon: Wallet02Icon,
        url: '/o/:orgId/payments',
        permission: PERMISSION.PAYMENTS_READ,
      },
    ],
  },

  {
    label: 'Marketplace',
    labelTranslationKey: 'sections.marketplace',
    items: [
      {
        type: 'leaf',
        title: 'Applications',
        translationKey: 'applications',
        icon: Store01Icon,
        url: '/o/:orgId/integrations',
        permission: PERMISSION.INTEGRATIONS_MANAGE,
      },
      {
        type: 'group',
        title: 'Catalogue',
        translationKey: 'catalog',
        icon: Store01Icon,
        url: '/o/:orgId/marketplace/catalog-items',
        items: [
          {
            type: 'leaf',
            title: 'Articles',
            translationKey: 'products',
            icon: Store01Icon,
            url: '/o/:orgId/marketplace/catalog-items',
            permission: PERMISSION.MARKETPLACE_READ,
          },
          {
            type: 'leaf',
            title: 'Catégories',
            translationKey: 'categories',
            icon: File02Icon,
            url: '/o/:orgId/marketplace/categories',
            permission: PERMISSION.MARKETPLACE_READ,
          },
        ],
      },
    ],
  },
  {
    label: 'Organisation',
    labelTranslationKey: 'sections.organization',
    items: [
      {
        type: 'group',
        title: 'Paramètres',
        translationKey: 'settings',
        icon: Settings01Icon,
        items: [
          {
            type: 'leaf',
            title: 'Vue d’ensemble',
            translationKey: 'overview',
            icon: Building03Icon,
            url: '/o/:orgId/settings',
            permission: PERMISSION.ORGANIZATION_READ,
          },
          {
            type: 'leaf',
            title: 'Membres',
            translationKey: 'members',
            icon: UserMultiple02Icon,
            url: '/o/:orgId/organizations/organization-memberships',
            permission: PERMISSION.MEMBERS_READ,
          },
          {
            type: 'leaf',
            title: 'Rôles',
            translationKey: 'roles',
            icon: Shield01Icon,
            url: '/o/:orgId/organizations/access-grants',
            permission: PERMISSION.MEMBERS_MANAGE,
          },
          {
            type: 'leaf',
            title: 'Identifiants',
            translationKey: 'identifiers',
            icon: File02Icon,
            url: '/o/:orgId/organizations/organization-identifiers',
            permission: PERMISSION.ORGANIZATION_READ,
          },
          {
            type: 'leaf',
            title: 'Branding',
            translationKey: 'branding',
            icon: Settings01Icon,
            url: '/o/:orgId/settings/branding',
            permission: PERMISSION.ORGANIZATION_UPDATE,
          },
        ],
      },
    ],
  },
  {
    label: 'Gestion',
    labelTranslationKey: 'sections.management',
    items: [
      {
        type: 'leaf',
        title: 'Documents',
        translationKey: 'documents',
        icon: File02Icon,
        url: '/o/:orgId/documents',
        permission: PERMISSION.DOCUMENTS_READ,
      },
      {
        type: 'leaf',
        title: 'Fiscalité',
        translationKey: 'tax',
        icon: CheckmarkCircle02Icon,
        url: '/o/:orgId/tax',
        permission: PERMISSION.TAX_READ,
      },
      {
        type: 'leaf',
        title: 'Trésorerie',
        translationKey: 'treasury',
        icon: Wallet02Icon,
        url: '/o/:orgId/treasury',
        permission: PERMISSION.PAYMENTS_READ,
      },
      {
        type: 'leaf',
        title: 'Grand livre',
        translationKey: 'ledger',
        icon: BookOpen01Icon,
        url: '/o/:orgId/ledger',
        permission: PERMISSION.ACCOUNTING_READ,
      },
      {
        type: 'leaf',
        title: 'Paie',
        translationKey: 'payroll',
        icon: UserMultiple02Icon,
        url: '/o/:orgId/payroll',
        permission: PERMISSION.PAYROLL_READ,
      },
      {
        type: 'leaf',
        title: 'Intégrations',
        translationKey: 'integrations',
        icon: Settings01Icon,
        url: '/o/:orgId/integrations',
        permission: PERMISSION.INTEGRATIONS_MANAGE,
      },
      {
        type: 'leaf',
        title: 'Applications',
        translationKey: 'applications',
        icon: Store01Icon,
        url: '/o/:orgId/app-platform',
        permission: PERMISSION.INTEGRATIONS_MANAGE,
      },
    ],
  },
];

const ADMIN_NAV_SECTIONS: NavSection[] = [
  {
    label: 'Administration',
    labelTranslationKey: 'sections.administration',
    items: [
      {
        type: 'leaf',
        title: 'Tableau de bord',
        translationKey: 'dashboard',
        icon: Home01Icon,
        url: adminPaths.home,
        anyPermission: [
          PERMISSION.PLATFORM_MANAGE_USERS,
          PERMISSION.PLATFORM_MANAGE_REFERENCES,
          PERMISSION.PLATFORM_VALIDATE_RULES,
          PERMISSION.PLATFORM_HANDLE_SUPPORT,
          PERMISSION.PLATFORM_READ_AUDIT,
          PERMISSION.PLATFORM_MANAGE_ANOMALIES,
          PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          PERMISSION.PLATFORM_REVIEW_APPS,
          PERMISSION.PLATFORM_MANAGE_MARKETPLACE,
        ],
        exact: true,
      },
      {
        type: 'group',
        title: 'Fiscalité',
        translationKey: 'tax',
        icon: FileVerifiedIcon,
        url: adminPaths.taxRules,
        permission: PERMISSION.PLATFORM_VALIDATE_RULES,
        customContent: 'admin-tax',
        items: [
          {
            type: 'leaf',
            title: 'Règles fiscales',
            translationKey: 'taxRules',
            descriptionTranslationKey: 'taxRulesDescription',
            icon: FileVerifiedIcon,
            url: adminPaths.taxRules,
            permission: PERMISSION.PLATFORM_VALIDATE_RULES,
          },
          {
            type: 'leaf',
            title: 'Régimes fiscaux',
            translationKey: 'taxRegimes',
            descriptionTranslationKey: 'taxRegimesDescription',
            icon: Globe02Icon,
            url: adminPaths.taxRegimes,
            permission: PERMISSION.PLATFORM_VALIDATE_RULES,
          },
          {
            type: 'leaf',
            title: 'Jeux de règles fiscales',
            translationKey: 'taxRuleSets',
            descriptionTranslationKey: 'taxRuleSetsDescription',
            icon: Layers01Icon,
            url: adminPaths.taxRuleSets,
            permission: PERMISSION.PLATFORM_VALIDATE_RULES,
          },
          {
            type: 'leaf',
            title: 'Types d’obligations fiscales',
            translationKey: 'taxObligationTypes',
            descriptionTranslationKey: 'taxObligationTypesDescription',
            icon: FileCheckIcon,
            url: adminPaths.taxObligationTypes,
            permission: PERMISSION.PLATFORM_VALIDATE_RULES,
          },
          {
            type: 'leaf',
            title: 'Cas de test fiscaux',
            translationKey: 'taxRuleTestCases',
            descriptionTranslationKey: 'taxRuleTestCasesDescription',
            icon: TestTubeIcon,
            url: adminPaths.taxRuleTestCases,
            permission: PERMISSION.PLATFORM_VALIDATE_RULES,
          },
        ],
      },
      {
        type: 'leaf',
        title: 'Utilisateurs',
        translationKey: 'users',
        descriptionTranslationKey: 'usersDescription',
        icon: UserMultiple02Icon,
        url: adminPaths.users,
        permission: PERMISSION.PLATFORM_MANAGE_USERS,
      },
      {
        type: 'leaf',
        title: 'Organisations',
        translationKey: 'organizations',
        descriptionTranslationKey: 'organizationsDescription',
        icon: Building03Icon,
        url: adminPaths.organizations,
        allPermissions: [PERMISSION.PLATFORM_MANAGE_USERS, PERMISSION.PLATFORM_MANAGE_MARKETPLACE],
      },
      {
        type: 'group',
        title: 'Contrôle d’accès',
        translationKey: 'accessControl',
        descriptionTranslationKey: 'accessControlDescription',
        icon: Shield01Icon,
        customContent: 'admin-access-control',
        permission: PERMISSION.PLATFORM_MANAGE_USERS,
        items: [
          {
            type: 'leaf',
            title: 'Rôles',
            translationKey: 'roles',
            icon: Shield01Icon,
            url: adminPaths.roles,
            permission: PERMISSION.PLATFORM_MANAGE_USERS,
          },
          {
            type: 'leaf',
            title: 'Permissions',
            translationKey: 'permissions',
            icon: Key01Icon,
            url: adminPaths.permissions,
            permission: PERMISSION.PLATFORM_MANAGE_USERS,
          },
          {
            type: 'leaf',
            title: 'Attributions plateforme',
            translationKey: 'grants',
            icon: UserMultiple02Icon,
            url: adminPaths.grants,
            permission: PERMISSION.PLATFORM_MANAGE_USERS,
          },
        ],
      },
      {
        type: 'group',
        title: 'Référentiels',
        translationKey: 'reference',
        descriptionTranslationKey: 'referenceDescription',
        icon: File02Icon,
        customContent: 'admin-reference',
        permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
        items: [
          {
            type: 'leaf',
            title: 'Pays',
            translationKey: 'countries',
            icon: Globe02Icon,
            url: adminPaths.referenceCountries,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
          {
            type: 'leaf',
            title: 'Devises',
            translationKey: 'currencies',
            icon: Wallet02Icon,
            url: adminPaths.referenceCurrencies,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
          {
            type: 'leaf',
            title: 'Langues',
            translationKey: 'locales',
            icon: BookOpen01Icon,
            url: adminPaths.referenceLocales,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
          {
            type: 'leaf',
            title: 'Taux de change',
            translationKey: 'exchangeRates',
            icon: ArrowDataTransferHorizontalIcon,
            url: adminPaths.referenceExchangeRates,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
          {
            type: 'leaf',
            title: 'Schémas d’identifiant',
            translationKey: 'identifierSchemes',
            icon: QrCode01Icon,
            url: adminPaths.referenceIdentifierSchemes,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
          {
            type: 'leaf',
            title: 'Administrations fiscales',
            translationKey: 'taxAuthorities',
            icon: Building03Icon,
            url: adminPaths.referenceTaxAuthorities,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
        ],
      },
      {
        type: 'group',
        title: 'Intégrations',
        translationKey: 'integrations',
        icon: Settings01Icon,
        descriptionTranslationKey: 'integrationsDescription',
        customContent: 'admin-integrations',
        permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
        items: [
          {
            type: 'leaf',
            title: 'Fournisseurs d’intégration',
            translationKey: 'integrationProviders',
            descriptionTranslationKey: 'integrationProvidersDescription',
            icon: Plug01Icon,
            url: adminPaths.integrationProviders,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
          {
            type: 'leaf',
            title: 'Capacités d’intégration',
            translationKey: 'integrationCapabilityTypes',
            descriptionTranslationKey: 'integrationCapabilityTypesDescription',
            icon: PuzzleIcon,
            url: adminPaths.integrationCapabilityTypes,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
          {
            type: 'leaf',
            title: 'Connexions plateforme',
            translationKey: 'integrationConnections',
            descriptionTranslationKey: 'integrationConnectionsDescription',
            icon: Plug01Icon,
            url: adminPaths.integrationConnections,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
          {
            type: 'leaf',
            title: 'Capacités configurées',
            translationKey: 'integrationCapabilities',
            descriptionTranslationKey: 'integrationCapabilitiesDescription',
            icon: PuzzleIcon,
            url: adminPaths.integrationCapabilities,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
          {
            type: 'leaf',
            title: 'État de santé',
            translationKey: 'integrationHealth',
            descriptionTranslationKey: 'integrationHealthDescription',
            icon: Activity01Icon,
            url: adminPaths.integrationHealth,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
          {
            type: 'leaf',
            title: 'Échanges',
            translationKey: 'integrationExchanges',
            descriptionTranslationKey: 'integrationExchangesDescription',
            icon: ArrowDataTransferHorizontalIcon,
            url: adminPaths.integrationExchanges,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
          {
            type: 'leaf',
            title: 'Événements entrants',
            translationKey: 'integrationInboundEvents',
            descriptionTranslationKey: 'integrationInboundEventsDescription',
            icon: InboxIcon,
            url: adminPaths.integrationInboundEvents,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
          {
            type: 'leaf',
            title: 'Offres d’intégration',
            translationKey: 'integrationPlans',
            descriptionTranslationKey: 'integrationPlansDescription',
            icon: Store01Icon,
            url: adminPaths.integrationPlans,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
        ],
      },
      {
        type: 'group',
        title: 'Applications',
        translationKey: 'applications',
        icon: Store01Icon,
        descriptionTranslationKey: 'appListingsDescription',
        permission: PERMISSION.PLATFORM_REVIEW_APPS,
        items: [
          {
            type: 'leaf',
            title: 'Applications',
            translationKey: 'appListings',
            descriptionTranslationKey: 'appListingsDescription',
            icon: BrowserIcon,
            url: adminPaths.appListings,
            permission: PERMISSION.PLATFORM_REVIEW_APPS,
          },
          {
            type: 'leaf',
            title: 'Points d’extension',
            translationKey: 'extensionPoints',
            descriptionTranslationKey: 'extensionPointsDescription',
            icon: PuzzleIcon,
            url: adminPaths.extensionPoints,
            permission: PERMISSION.PLATFORM_REVIEW_APPS,
          },
          {
            type: 'leaf',
            title: 'Offres d’application',
            translationKey: 'appPlans',
            descriptionTranslationKey: 'appPlansDescription',
            icon: CreditCardIcon,
            url: adminPaths.appPlans,
            permission: PERMISSION.PLATFORM_REVIEW_APPS,
          },
          {
            type: 'leaf',
            title: 'Versions d’application',
            translationKey: 'appVersions',
            descriptionTranslationKey: 'appVersionsDescription',
            icon: GitBranchIcon,
            url: adminPaths.appVersions,
            permission: PERMISSION.PLATFORM_REVIEW_APPS,
          },
          {
            type: 'leaf',
            title: 'Identifiants d’application',
            translationKey: 'appCredentials',
            descriptionTranslationKey: 'appCredentialsDescription',
            icon: Key01Icon,
            url: adminPaths.appCredentials,
            permission: PERMISSION.PLATFORM_REVIEW_APPS,
          },
          {
            type: 'leaf',
            title: 'Autorisations API',
            translationKey: 'apiScopes',
            descriptionTranslationKey: 'apiScopesDescription',
            icon: Key02Icon,
            url: adminPaths.apiScopes,
            permission: PERMISSION.PLATFORM_REVIEW_APPS,
          },
          {
            type: 'leaf',
            title: 'Événements webhook',
            translationKey: 'webhookTopics',
            descriptionTranslationKey: 'webhookTopicsDescription',
            icon: WebhookIcon,
            url: adminPaths.webhookTopics,
            permission: PERMISSION.PLATFORM_REVIEW_APPS,
          },
          {
            type: 'leaf',
            title: 'Limites de débit API',
            translationKey: 'apiRateLimitPolicies',
            descriptionTranslationKey: 'apiRateLimitPoliciesDescription',
            icon: GaugeIcon,
            url: adminPaths.apiRateLimitPolicies,
            permission: PERMISSION.PLATFORM_REVIEW_APPS,
          },
        ],
      },
      {
        type: 'group',
        title: 'Support',
        translationKey: 'support',
        icon: HelpCircleIcon,
        descriptionTranslationKey: 'supportDescription',
        permission: PERMISSION.PLATFORM_HANDLE_SUPPORT,
        items: [
          {
            type: 'leaf',
            title: 'Tickets d’assistance',
            translationKey: 'supportTickets',
            descriptionTranslationKey: 'supportTicketsDescription',
            icon: Ticket01Icon,
            url: adminPaths.supportTickets,
            permission: PERMISSION.PLATFORM_HANDLE_SUPPORT,
          },
          {
            type: 'leaf',
            title: 'Messages des tickets',
            translationKey: 'supportTicketMessages',
            descriptionTranslationKey: 'supportTicketMessagesDescription',
            icon: Message02Icon,
            url: adminPaths.supportTicketMessages,
            permission: PERMISSION.PLATFORM_HANDLE_SUPPORT,
          },
        ],
      },
      {
        type: 'group',
        title: 'Conformité',
        translationKey: 'compliance',
        icon: Shield01Icon,
        descriptionTranslationKey: 'complianceDescription',
        permission: PERMISSION.PLATFORM_READ_AUDIT,
        items: [
          {
            type: 'leaf',
            title: 'Événements d’audit',
            translationKey: 'auditEvents',
            descriptionTranslationKey: 'auditEventsDescription',
            icon: Audit01Icon,
            url: adminPaths.auditEvents,
            permission: PERMISSION.PLATFORM_READ_AUDIT,
          },
          {
            type: 'leaf',
            title: 'Politiques de conservation',
            translationKey: 'retentionPolicies',
            descriptionTranslationKey: 'retentionPoliciesDescription',
            icon: FileClockIcon,
            url: adminPaths.retentionPolicies,
            permission: PERMISSION.PLATFORM_READ_AUDIT,
          },
        ],
      },
      {
        type: 'group',
        title: 'Paiements',
        translationKey: 'payments',
        icon: Wallet02Icon,
        descriptionTranslationKey: 'paymentsDescription',
        permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
        items: [
          {
            type: 'leaf',
            title: 'Fournisseurs de paiement',
            translationKey: 'paymentProviders',
            descriptionTranslationKey: 'paymentProvidersDescription',
            icon: CreditCardIcon,
            url: adminPaths.paymentProviders,
            permission: PERMISSION.PLATFORM_MANAGE_INTEGRATIONS,
          },
        ],
      },
      {
        type: 'group',
        title: 'Comptabilité',
        translationKey: 'accounting',
        icon: BookOpen01Icon,
        descriptionTranslationKey: 'accountingDescription',
        customContent: 'admin-accounting',
        items: [
          {
            type: 'leaf',
            title: 'Plans comptables',
            translationKey: 'accountPlans',
            descriptionTranslationKey: 'accountPlansDescription',
            icon: FileSpreadsheetIcon,
            url: adminPaths.accountPlans,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
          {
            type: 'leaf',
            title: 'Catégories comptables',
            translationKey: 'adminAccountingCategories',
            descriptionTranslationKey: 'adminAccountingCategoriesDescription',
            icon: CalculatorIcon,
            url: adminPaths.accountingCategories,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
          {
            type: 'leaf',
            title: 'Comptes du grand livre',
            translationKey: 'adminLedgerAccounts',
            descriptionTranslationKey: 'adminLedgerAccountsDescription',
            icon: BookOpen01Icon,
            url: adminPaths.ledgerAccounts,
            permission: PERMISSION.PLATFORM_MANAGE_REFERENCES,
          },
        ],
      },
      {
        type: 'group',
        title: 'Notifications',
        translationKey: 'notifications',
        icon: Notification03Icon,
        permission: PERMISSION.PLATFORM_HANDLE_SUPPORT,
        items: [
          {
            type: 'leaf',
            title: 'Modèles de message',
            translationKey: 'messageTemplates',
            descriptionTranslationKey: 'messageTemplatesDescription',
            icon: Mail01Icon,
            url: adminPaths.messageTemplates,
            permission: PERMISSION.PLATFORM_HANDLE_SUPPORT,
          },
        ],
      },
      {
        type: 'group',
        title: 'Marketplace',
        translationKey: 'marketplace',
        icon: Store01Icon,
        descriptionTranslationKey: 'marketplaceDescription',
        customContent: 'admin-marketplace',
        permission: PERMISSION.PLATFORM_MANAGE_MARKETPLACE,
        items: [
          {
            type: 'leaf',
            title: 'Catégories de produits',
            translationKey: 'adminMarketplaceCategories',
            descriptionTranslationKey: 'adminMarketplaceCategoriesDescription',
            icon: CubeIcon,
            url: adminPaths.adminMarketplaceCategories,
            permission: PERMISSION.PLATFORM_MANAGE_MARKETPLACE,
          },
          {
            type: 'leaf',
            title: 'Types de produits',
            translationKey: 'adminMarketplaceProductTypes',
            descriptionTranslationKey: 'adminMarketplaceProductTypesDescription',
            icon: Layers01Icon,
            url: adminPaths.adminMarketplaceProductTypes,
            permission: PERMISSION.PLATFORM_MANAGE_MARKETPLACE,
          },
          {
            type: 'leaf',
            title: 'Attributs de produits',
            translationKey: 'adminMarketplaceAttributes',
            descriptionTranslationKey: 'adminMarketplaceAttributesDescription',
            icon: Tag01Icon,
            url: adminPaths.adminMarketplaceAttributes,
            permission: PERMISSION.PLATFORM_MANAGE_MARKETPLACE,
          },
          {
            type: 'leaf',
            title: 'Suggestions de types',
            translationKey: 'adminMarketplaceSuggestions',
            descriptionTranslationKey: 'adminMarketplaceSuggestionsDescription',
            icon: Activity01Icon,
            url: adminPaths.adminMarketplaceSuggestions,
            permission: PERMISSION.PLATFORM_MANAGE_MARKETPLACE,
          },
          {
            type: 'leaf',
            title: 'Marketplaces publiés',
            translationKey: 'adminMarketplacePublished',
            descriptionTranslationKey: 'adminMarketplacePublishedDescription',
            icon: Globe02Icon,
            url: adminPaths.adminMarketplacePublished,
            permission: PERMISSION.PLATFORM_MANAGE_MARKETPLACE,
          },
        ],
      },
    ],
  },
];

const ME_NAV_SECTIONS: NavSection[] = [
  {
    label: 'Espace personnel',
    labelTranslationKey: 'sections.personal',
    items: [
      {
        type: 'leaf',
        title: 'Mon espace',
        translationKey: 'personalSpace',
        descriptionTranslationKey: 'personalSpaceDescription',
        icon: Home01Icon,
        url: mePaths.home,
      },
      {
        type: 'leaf',
        title: 'Profil',
        translationKey: 'profile',
        descriptionTranslationKey: 'profileDescription',
        icon: UserMultiple02Icon,
        url: mePaths.profile,
      },
      {
        type: 'leaf',
        title: 'Préférences',
        translationKey: 'preferences',
        descriptionTranslationKey: 'preferencesDescription',
        icon: Settings01Icon,
        url: mePaths.preferences,
      },
      {
        type: 'leaf',
        title: 'Notifications',
        translationKey: 'notifications',
        descriptionTranslationKey: 'notificationsDescription',
        icon: Notification03Icon,
        url: mePaths.notifications,
      },
      {
        type: 'leaf',
        title: 'Préférences de notification',
        translationKey: 'notificationPreferences',
        icon: Notification03Icon,
        url: mePaths.notificationPreferences,
      },
    ],
  },
  {
    label: 'Sécurité et confidentialité',
    labelTranslationKey: 'sections.security',
    items: [
      {
        type: 'group',
        title: 'Sécurité',
        translationKey: 'security',
        descriptionTranslationKey: 'securityDescription',
        icon: Shield01Icon,
        items: [
          {
            type: 'leaf',
            title: 'E-mail',
            translationKey: 'email',
            icon: File02Icon,
            url: mePaths.securityEmail,
          },
          {
            type: 'leaf',
            title: 'Téléphone',
            translationKey: 'phone',
            icon: File02Icon,
            url: mePaths.securityPhone,
          },
          {
            type: 'leaf',
            title: 'Mot de passe',
            translationKey: 'password',
            icon: Shield01Icon,
            url: mePaths.securityPassword,
          },
          {
            type: 'leaf',
            title: 'Authentification multifacteur',
            translationKey: 'mfaFactors',
            icon: Shield01Icon,
            url: mePaths.mfaFactors,
          },
        ],
      },
      {
        type: 'leaf',
        title: 'Sessions actives',
        translationKey: 'sessions',
        icon: UserMultiple02Icon,
        url: mePaths.sessions,
      },
      {
        type: 'leaf',
        title: 'Appareils',
        translationKey: 'devices',
        icon: UserMultiple02Icon,
        url: mePaths.devices,
      },
      {
        type: 'leaf',
        title: 'Consentements',
        translationKey: 'consents',
        icon: CheckmarkCircle02Icon,
        url: mePaths.userConsents,
      },
      {
        type: 'leaf',
        title: 'Demandes de données',
        translationKey: 'dataRequests',
        icon: File02Icon,
        url: mePaths.dataRequests,
      },
      {
        type: 'leaf',
        title: 'Comptes connectés',
        translationKey: 'connectedAccounts',
        icon: UserMultiple02Icon,
        url: mePaths.oauthIdentities,
      },
    ],
  },
];

/**
 * Items de navigation secondaire (bottom du content).
 */
const DEFAULT_SECONDARY_ITEMS: NavItem[] = [
  {
    type: 'leaf',
    title: 'Support',
    translationKey: 'support',
    icon: HelpCircleIcon,
    url: '/support',
  },
  {
    type: 'leaf',
    title: 'Documentation',
    translationKey: 'documentation',
    icon: BookOpen01Icon,
    url: '/docs',
  },
  {
    type: 'leaf',
    title: 'Nouveautés',
    translationKey: 'whatsNew',
    icon: Notification03Icon,
    url: '/changelog',
  },
  {
    type: 'leaf',
    title: 'Feedback',
    translationKey: 'feedback',
    icon: Message02Icon,
    url: '/feedback',
  },
];

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Remplace `:orgId` dans un template d'URL par l'orgId courant.
 *
 * ⚠️ **Pas de template** — si l'URL ne contient pas `:orgId` (routes
 *    globales `/dashboard`, `/me`, `/admin`), elle est retournée telle quelle.
 *
 * @internal
 */
function buildUrl(template: string, orgId: string, taxCountryCode?: string): string {
  const url = template.includes(':orgId') ? template.replace(/:orgId/g, orgId) : template;
  if (taxCountryCode && url === adminPaths.home) {
    return adminPaths.countryHome(taxCountryCode);
  }
  if (taxCountryCode && url.startsWith(`${adminPaths.tax}/`)) {
    return `${adminPaths.taxCountry(taxCountryCode)}${url.slice(adminPaths.tax.length)}`;
  }
  return url;
}

/**
 * Vérifie qu'un item est autorisé selon ses `permission` /
 * `anyPermission`.
 *
 * ⚠️ **Aucune permission** → toujours autorisé (routes publiques
 *    comme Tableau de bord, Marketplace, Support).
 *
 * @internal
 */
function isItemAllowed(item: NavItem | NavLeafItem, perms: ReadonlySet<PermissionCode>): boolean {
  if ('anyPermission' in item && item.anyPermission) {
    return hasAnyPermission(perms, item.anyPermission);
  }
  if ('allPermissions' in item && item.allPermissions) {
    return item.allPermissions.every((permission) => hasPermission(perms, permission));
  }
  if ('permission' in item && item.permission) {
    return hasPermission(perms, item.permission);
  }
  return true;
}

/**
 * Filtre récursif d'une section : garde uniquement les items (et
 * sous-items) autorisés. Un groupe dont TOUS les enfants sont
 * interdits est supprimé.
 *
 * @internal
 */
function filterNavSections(
  sections: NavSection[],
  perms: ReadonlySet<PermissionCode>,
): NavSection[] {
  return sections.flatMap((section) => {
    const items = filterNavItems(section.items, perms);
    return items.length > 0 ? [{ ...section, items }] : [];
  });
}

/**
 * Filtre une liste plate d'items (nav secondaire).
 *
 * @internal
 */
function filterNavItems(items: NavItem[], perms: ReadonlySet<PermissionCode>): NavItem[] {
  return items.flatMap<NavItem>((item) => {
    if (item.type === 'leaf') {
      return isItemAllowed(item, perms) ? [item] : [];
    }

    if (!isItemAllowed(item, perms)) return [];
    const children = filterNavItems(item.items, perms);
    return children.length > 0 ? [{ ...item, items: children }] : [];
  });
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANTS INTERNES — NAV
// ════════════════════════════════════════════════════════════════════════════

/**
 * Rendu d'un item feuille (lien direct avec icône + label).
 *
 */
function NavLeaf({
  item,
  orgId,
  validatorHomeHref,
}: {
  item: NavLeafItem;
  orgId: string;
  validatorHomeHref?: string;
}) {
  const pathname = usePathname();
  const tSidebar = useTranslations('navigation.sidebar');
  const { isMobile, setOpenMobile } = useSidebar();
  const taxCountryCode = getAdminCountryCodeFromPathname(pathname) ?? undefined;
  const href =
    item.url === adminPaths.home && validatorHomeHref
      ? validatorHomeHref
      : buildUrl(item.url, orgId, taxCountryCode);
  const isActive = pathname === href || (!item.exact && pathname.startsWith(`${href}/`));
  const title = item.translationKey ? tSidebar(item.translationKey) : item.title;
  const description = item.descriptionTranslationKey
    ? tSidebar(item.descriptionTranslationKey)
    : null;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isActive}
        tooltip={title}
        render={<Link href={href} />}
        onClick={() => {
          if (isMobile) setOpenMobile(false);
        }}
        className={cn(
          'data-active:bg-background data-active:text-foreground gap-2.5 px-2.5 text-sm font-medium',
          description ? 'h-auto min-h-12 py-1.5 group-data-[collapsible=icon]:min-h-0' : 'h-9',
        )}
      >
        <HugeiconsIcon
          icon={item.icon}
          className={cn(
            'size-4 shrink-0',
            description && 'mt-0.5 group-data-[collapsible=icon]:mt-0',
          )}
          aria-hidden
        />
        <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
          <span className="block truncate">{title}</span>
          {description && (
            <span className="text-muted-foreground mt-0.5 block truncate text-xs leading-4 group-data-[collapsible=icon]:hidden">
              {description}
            </span>
          )}
        </span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/**
 * Identifiant stable utilisé pour retrouver un groupe après le filtrage
 * des permissions.
 */
function groupIdentity(item: NavGroupItem): string {
  return item.url ?? item.translationKey ?? item.title;
}

/**
 * Vérifie récursivement si un item contient la route courante.
 */
function isNavigationItemActive(item: NavItem, pathname: string, orgId: string): boolean {
  const taxCountryCode = getAdminCountryCodeFromPathname(pathname) ?? undefined;
  if (item.type === 'group') {
    const groupHref = item.url ? buildUrl(item.url, orgId, taxCountryCode) : null;
    return (
      Boolean(groupHref && (pathname === groupHref || pathname.startsWith(`${groupHref}/`))) ||
      item.items.some((child) => isNavigationItemActive(child, pathname, orgId))
    );
  }

  const href = buildUrl(item.url, orgId, taxCountryCode);
  return pathname === href || (!item.exact && pathname.startsWith(`${href}/`));
}

/**
 * Renvoie le chemin de groupes contenant la route courante.
 */
function findActiveGroupPath(items: NavItem[], pathname: string, orgId: string): string[] | null {
  for (const item of items) {
    if (item.type !== 'group' || !isNavigationItemActive(item, pathname, orgId)) continue;

    const nestedPath = findActiveGroupPath(item.items, pathname, orgId);
    return [groupIdentity(item), ...(nestedPath ?? [])];
  }

  return null;
}

/**
 * Résout le chemin de groupes actuellement affiché en respectant les
 * items filtrés par permission.
 */
function resolveGroupPath(items: NavItem[], path: string[]): NavGroupItem[] {
  if (path.length === 0) return [];

  const groups: NavGroupItem[] = [];
  let candidates = items;

  for (const identity of path) {
    const group = candidates.find(
      (item): item is NavGroupItem => item.type === 'group' && groupIdentity(item) === identity,
    );
    if (!group) return [];

    groups.push(group);
    candidates = group.items;
  }

  return groups;
}

function readStoredGroupPath(): string[] | null {
  const cookie = document.cookie
    .split('; ')
    .find((item) => item.startsWith('guc_sidebar_subnav='))
    ?.slice('guc_sidebar_subnav='.length);
  if (!cookie) return null;

  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(cookie));
    return Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function storeGroupPath(path: string[] | null): void {
  const value = path?.length ? encodeURIComponent(JSON.stringify(path)) : '';
  document.cookie = `guc_sidebar_subnav=${value}; path=/; max-age=${path?.length ? 604800 : 0}; samesite=lax`;
}

/**
 * Bouton parent qui ouvre la sous-navigation latérale.
 */
function NavGroupButton({
  item,
  orgId,
  isOpen,
  onClick,
}: {
  item: NavGroupItem;
  orgId: string;
  isOpen: boolean;
  onClick: () => void;
}) {
  const pathname = usePathname();
  const tSidebar = useTranslations('navigation.sidebar');
  const title = item.translationKey ? tSidebar(item.translationKey) : item.title;
  const description = item.descriptionTranslationKey
    ? tSidebar(item.descriptionTranslationKey)
    : null;
  const isCurrentRoute = isNavigationItemActive(item, pathname, orgId);
  const isActive = isCurrentRoute && !(item.customContent && isOpen);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        aria-expanded={isOpen}
        aria-haspopup="true"
        isActive={isActive}
        tooltip={title}
        onClick={onClick}
        className={cn(
          'data-active:bg-background data-active:text-foreground gap-2.5 px-2.5 text-sm font-medium',
          description ? 'h-auto min-h-12 py-1.5 group-data-[collapsible=icon]:min-h-0' : 'h-9',
        )}
      >
        <HugeiconsIcon
          icon={item.icon}
          className={cn(
            'size-4 shrink-0',
            description && 'mt-0.5 group-data-[collapsible=icon]:mt-0',
          )}
          aria-hidden
        />
        <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
          <span className="block truncate">{title}</span>
          {description && (
            <span className="text-muted-foreground mt-0.5 block truncate text-xs leading-4 group-data-[collapsible=icon]:hidden">
              {description}
            </span>
          )}
        </span>
        <HugeiconsIcon
          icon={ChevronDownIcon}
          className={cn(
            'ms-auto size-3 shrink-0 -rotate-90 transition-transform duration-200 rtl:rotate-90',
            description && 'mt-1',
            'group-data-[collapsible=icon]:hidden',
          )}
          strokeWidth={2.5}
          aria-hidden
        />
        <span className="sr-only">{tSidebar('toggleGroup', { title })}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function NavigationMenu({
  items,
  orgId,
  validatorHomeHref,
  groupPath,
  onOpenGroup,
}: {
  items: NavItem[];
  orgId: string;
  validatorHomeHref?: string;
  groupPath: string[];
  onOpenGroup: (item: NavGroupItem) => void;
}) {
  return (
    <SidebarMenu className="gap-1">
      {items.map((item) =>
        item.type === 'leaf' ? (
          <NavLeaf
            key={item.title}
            item={item}
            orgId={orgId}
            validatorHomeHref={validatorHomeHref}
          />
        ) : (
          <NavGroupButton
            key={groupIdentity(item)}
            item={item}
            orgId={orgId}
            isOpen={groupPath.includes(groupIdentity(item))}
            onClick={() => onOpenGroup(item)}
          />
        ),
      )}
    </SidebarMenu>
  );
}

function SidebarScrollContent({ children }: { children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });

  useEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    const updateEdges = () => {
      const maxScrollTop = viewport.scrollHeight - viewport.clientHeight;
      setEdges((current) => {
        const next = {
          top: viewport.scrollTop > 1,
          bottom: maxScrollTop - viewport.scrollTop > 1,
        };
        return current.top === next.top && current.bottom === next.bottom ? current : next;
      });
    };

    updateEdges();
    viewport.addEventListener('scroll', updateEdges, { passive: true });

    const resizeObserver = new ResizeObserver(updateEdges);
    resizeObserver.observe(viewport);
    resizeObserver.observe(content);

    return () => {
      viewport.removeEventListener('scroll', updateEdges);
      resizeObserver.disconnect();
    };
  }, []);

  return (
    <div className="relative min-h-0 min-w-0 flex-1">
      <SidebarContent ref={viewportRef} className="h-full flex-1 gap-1 py-1">
        <div ref={contentRef}>{children}</div>
      </SidebarContent>
      <div
        aria-hidden="true"
        className={cn(
          'from-sidebar bg-linear-to-b pointer-events-none absolute inset-x-0 top-0 z-10 h-5 to-transparent transition-opacity duration-200 group-data-[collapsible=icon]:hidden motion-reduce:transition-none',
          edges.top ? 'opacity-100' : 'opacity-0',
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          'from-sidebar bg-linear-to-t pointer-events-none absolute inset-x-0 bottom-0 z-10 h-7 to-transparent transition-opacity duration-200 group-data-[collapsible=icon]:hidden motion-reduce:transition-none',
          edges.bottom ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sidebar principale — navigation complète org/me/admin.
 *
 * @example Dans `app-shell.tsx`
 *   ```tsx
 *   <SidebarProvider>
 *     <AppSidebar variant="sidebar" />
 *     <SidebarInset>…</SidebarInset>
 *   </SidebarProvider>
 *   ```
 *
 * @example Override la nav pour un layout spécifique
 *   ```tsx
 *   <AppSidebar
 *     navSections={[
 *       { label: 'Audit', items: [{ type: 'leaf', title: 'Logs', icon: File02Icon, url: '/admin/compliance/audit-events' }] }
 *     ]}
 *   />
 *   ```
 */
export function AppSidebar({
  navSections,
  secondaryItems,
  showSiteLogo = false,
  showOrgSwitcher = true,
  showContentHeader = true,
  showSecondaryNav = true,
  showUserMenu = true,
  className,
  ...sidebarProps
}: AppSidebarProps) {
  const { session } = useAuth();
  const router = useRouter();
  const { state, isMobile, setOpen, setOpenMobile } = useSidebar();
  const pathname = usePathname();
  const locale = useLocale();
  const prefersReducedMotion = useReducedMotion();
  const tSidebar = useTranslations('navigation.sidebar');
  const tCommon = useTranslations('common');
  const [requestedGroupPath, setRequestedGroupPath] = useState<string[] | null | undefined>(
    undefined,
  );
  const hasRestoredGroupPath = useRef(false);
  const previousPathname = useRef(pathname);
  const isRtl = locale === 'ar';
  const isAdminRoute = pathname === adminPaths.home || pathname.startsWith(`${adminPaths.home}/`);
  const isMeRoute = pathname === mePaths.home || pathname.startsWith(`${mePaths.home}/`);
  const hasTaxValidationPermission = Boolean(
    session?.platformPermissions.has(PERMISSION.PLATFORM_VALIDATE_RULES),
  );
  const adminCountryCode = getAdminCountryCodeFromPathname(pathname);
  const taxScope = useTaxScope({
    enabled: hasTaxValidationPermission && (isAdminRoute || isMeRoute),
  });
  const isTaxValidator =
    hasTaxValidationPermission && taxScope.data?.roleCode === 'rules_validator';
  const validatorHomeHref = isTaxValidator
    ? getTaxScopeBasePath(taxScope.data ? taxScope.data.countryCode : adminCountryCode)
    : undefined;
  const isOrganizationDirectory =
    pathname === dashboardPaths.home || pathname === dashboardPaths.newOrganization;

  const staffOrganization = useMemo(() => {
    if (!session) return undefined;

    return (
      session.organizations.find(
        (organization) =>
          organization.kind === 'staff' && organization.id === session.currentOrganizationId,
      ) ?? session.organizations.find((organization) => organization.kind === 'staff')
    );
  }, [session]);
  const personalOrganizationId = staffOrganization?.id;
  const showBrandLogo = isAdminRoute || showSiteLogo || isOrganizationDirectory;
  const showSidebarHeader =
    showBrandLogo || isAdminRoute || isMeRoute || (showOrgSwitcher && !isAdminRoute && !isMeRoute);
  const personalDashboardHref = isTaxValidator
    ? (validatorHomeHref ?? adminPaths.tax)
    : personalOrganizationId
      ? orgPaths(personalOrganizationId).dashboard
      : session?.platformPermissions.size
        ? adminPaths.home
        : dashboardPaths.home;
  const siteLogoHref = isAdminRoute
    ? adminCountryCode
      ? adminPaths.countryHome(adminCountryCode)
      : adminPaths.home
    : isMeRoute
      ? personalDashboardHref
      : dashboardPaths.home;
  const sidebarHeaderHeight = '3.5rem';

  // ── orgId courant (depuis pathname ou organisation staff active) ──
  const orgId = useMemo(() => {
    const fromPath = pathname.match(/^\/o\/([^/]+)/)?.[1];
    return fromPath ?? personalOrganizationId ?? session?.organizations?.[0]?.id ?? '';
  }, [pathname, personalOrganizationId, session?.organizations]);

  // ── Permissions (fallback Set vide si session absente) ──────────
  const perms = useMemo(() => {
    if (!session) return new Set<PermissionCode>();
    if (isAdminRoute) return session.platformPermissions;
    if (isMeRoute) return new Set<PermissionCode>();
    return new Set(session.organizationPermissions[orgId] ?? []);
  }, [isAdminRoute, isMeRoute, orgId, session]);

  // ── Pre-filter des sections et items ────────────────────────────
  const navigationPermissions = useMemo(() => {
    if (!isAdminRoute || isTaxValidator) return perms;
    const filteredPermissions = new Set(perms);
    filteredPermissions.delete(PERMISSION.PLATFORM_VALIDATE_RULES);
    return filteredPermissions;
  }, [isAdminRoute, isTaxValidator, perms]);
  const sections = useMemo(() => {
    const visibleNavigation =
      navSections ??
      (isAdminRoute
        ? ADMIN_NAV_SECTIONS
        : isMeRoute
          ? ME_NAV_SECTIONS
          : isOrganizationDirectory
            ? []
            : DEFAULT_NAV_SECTIONS);

    return filterNavSections(visibleNavigation, navigationPermissions);
  }, [isAdminRoute, isMeRoute, isOrganizationDirectory, navSections, navigationPermissions]);
  const secondary = useMemo(
    () => filterNavItems(secondaryItems ?? DEFAULT_SECONDARY_ITEMS, perms),
    [secondaryItems, perms],
  );
  const navigationItems = useMemo(
    () => [...sections.flatMap((section) => section.items), ...secondary],
    [sections, secondary],
  );
  const activeGroupPath = useMemo(
    () => findActiveGroupPath(navigationItems, pathname, orgId),
    [navigationItems, orgId, pathname],
  );
  const groupPath = requestedGroupPath === undefined ? (activeGroupPath ?? []) : requestedGroupPath;
  const resolvedGroupPath = resolveGroupPath(navigationItems, groupPath ?? []);
  const resolvedGroupIds = resolvedGroupPath.map(groupIdentity);
  const activeGroup = resolvedGroupPath.at(-1);
  const activeGroupTitle = activeGroup
    ? activeGroup.translationKey
      ? tSidebar(activeGroup.translationKey)
      : activeGroup.title
    : '';
  const subnavPanelWidth = '15.5rem';
  const animationDuration = prefersReducedMotion ? 0 : 0.2;
  const desktopSubnavOpen =
    !isTaxValidator && !isMobile && state !== 'collapsed' && Boolean(activeGroup);
  const subnavTopOffset =
    showSidebarHeader || showContentHeader
      ? showSidebarHeader
        ? sidebarHeaderHeight
        : '3.5rem'
      : '0px';
  const updateGroupPath = useCallback((path: string[] | null) => {
    setRequestedGroupPath(path);
    storeGroupPath(path);
  }, []);

  const openTopLevelGroup = useCallback(
    (item: NavGroupItem) => {
      const identity = groupIdentity(item);
      if ((item.customContent || item.navigateToUrlOnClick) && item.url) {
        const taxCountryCode =
          getAdminCountryCodeFromPathname(pathname) ?? taxScope.data?.countryCode ?? undefined;
        const href = buildUrl(item.url, orgId, taxCountryCode);
        const isCurrentGroupRoute = item.navigateToUrlOnClick
          ? pathname === href
          : pathname === href || pathname.startsWith(`${href}/`);
        if (!isMobile && state === 'collapsed') setOpen(true);
        if (!isCurrentGroupRoute) router.push(href);
        updateGroupPath([identity]);
        return;
      }
      if (!isMobile && state === 'collapsed') {
        setOpen(true);
        updateGroupPath([identity]);
        return;
      }

      updateGroupPath(resolvedGroupIds[0] === identity ? null : [identity]);
    },
    [
      isMobile,
      orgId,
      pathname,
      resolvedGroupIds,
      router,
      setOpen,
      state,
      taxScope.data?.countryCode,
      updateGroupPath,
    ],
  );

  const openNestedGroup = useCallback(
    (item: NavGroupItem) => {
      if (!isMobile && state === 'collapsed') setOpen(true);
      if (item.customContent && item.url) {
        const taxCountryCode =
          getAdminCountryCodeFromPathname(pathname) ?? taxScope.data?.countryCode ?? undefined;
        const href = buildUrl(item.url, orgId, taxCountryCode);
        const isCurrentGroupRoute = pathname === href || pathname.startsWith(`${href}/`);
        if (!isCurrentGroupRoute) router.push(href);
      }
      updateGroupPath([...resolvedGroupIds, groupIdentity(item)]);
    },
    [
      isMobile,
      orgId,
      pathname,
      resolvedGroupIds,
      router,
      setOpen,
      state,
      taxScope.data?.countryCode,
      updateGroupPath,
    ],
  );

  const activeGroupContent =
    activeGroup?.customContent === 'admin-access-control' ? (
      <AccessControlSidebarNav
        onNavigate={() => {
          if (isMobile) setOpenMobile(false);
        }}
      />
    ) : activeGroup?.customContent === 'admin-reference' ? (
      <ReferenceSidebarNav
        onNavigate={() => {
          if (isMobile) setOpenMobile(false);
        }}
      />
    ) : activeGroup?.customContent === 'admin-integrations' ? (
      <IntegrationsSidebarNav
        onNavigate={() => {
          if (isMobile) setOpenMobile(false);
        }}
      />
    ) : activeGroup?.customContent === 'admin-marketplace' ? (
      <MarketplaceSidebarNav
        onNavigate={() => {
          if (isMobile) setOpenMobile(false);
        }}
      />
    ) : activeGroup?.customContent === 'admin-accounting' ? (
      <AccountingSidebarNav
        onNavigate={() => {
          if (isMobile) setOpenMobile(false);
        }}
      />
    ) : activeGroup?.customContent === 'admin-tax' ? (
      <TaxSidebarNav
        onNavigate={() => {
          if (isMobile) setOpenMobile(false);
        }}
      />
    ) : activeGroup ? (
      <NavigationMenu
        items={activeGroup.items}
        orgId={orgId}
        validatorHomeHref={validatorHomeHref}
        groupPath={resolvedGroupIds}
        onOpenGroup={openNestedGroup}
      />
    ) : null;

  useEffect(() => {
    if (hasRestoredGroupPath.current) return;
    hasRestoredGroupPath.current = true;

    const storedPath = readStoredGroupPath();
    const initialPath = activeGroupPath ?? (pathname === adminPaths.home ? null : storedPath);
    const resolvedPath = initialPath ? resolveGroupPath(navigationItems, initialPath) : [];
    const validPath =
      initialPath && resolvedPath.length === initialPath.length ? initialPath : null;

    setRequestedGroupPath(validPath);
    storeGroupPath(validPath);
  }, [activeGroupPath, navigationItems, pathname, state]);

  useEffect(() => {
    if (previousPathname.current === pathname) return;
    previousPathname.current = pathname;
    updateGroupPath(activeGroupPath);
  }, [activeGroupPath, pathname, updateGroupPath]);

  useEffect(() => {
    if (!activeGroup) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') updateGroupPath(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeGroup, updateGroupPath]);

  return (
    <Sidebar
      {...sidebarProps}
      variant="sidebar"
      collapsible="icon"
      extensionOpen={desktopSubnavOpen}
      extensionWidth={subnavPanelWidth}
      className={cn(className)}
    >
      <div className="flex h-full min-h-0 flex-row">
        <div
          className={cn(
            'bg-sidebar pointer-events-auto relative z-10 flex h-full min-h-0 shrink-0 flex-col',
            isMobile
              ? 'w-full'
              : 'w-(--sidebar-width) group-data-[collapsible=icon]:w-(--sidebar-width-icon)',
          )}
        >
          {/* ════════════════════════════════════════════════════════════
           *  HEADER — Brand, navigation context, or organization switcher
           * ════════════════════════════════════════════════════════════ */}
          {showSidebarHeader && (
            <SidebarHeader className={cn('border-sidebar-border h-14 shrink-0 gap-0 border-b p-0')}>
              {isMeRoute ? (
                <SidebarMenu className="h-full w-full gap-0">
                  <SidebarMenuItem className="flex h-full items-center group-data-[collapsible=icon]:justify-center">
                    <SidebarMenuButton
                      tooltip={tSidebar('dashboard')}
                      render={<Link href={personalDashboardHref} />}
                      className="h-full gap-2.5 rounded-none px-3 text-left group-data-[collapsible=icon]:justify-center"
                    >
                      <HugeiconsIcon
                        icon={ArrowLeft01Icon}
                        className={cn('size-4 shrink-0', isRtl && 'rotate-180')}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 group-data-[collapsible=icon]:hidden">
                        <span className="block truncate text-sm font-medium">
                          {tSidebar('dashboard')}
                        </span>
                        <span className="text-muted-foreground block truncate text-xs">
                          {tSidebar(
                            isTaxValidator
                              ? 'backToDashboardDescription'
                              : personalOrganizationId
                                ? 'backToOrganizationDashboardDescription'
                                : session?.platformPermissions.size
                                  ? 'backToDashboardDescription'
                                  : 'backToMainDashboardDescription',
                          )}
                        </span>
                      </span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              ) : isAdminRoute ? (
                isTaxValidator ? (
                  <TaxScopeSidebarSwitcher collapsed={!isMobile && state === 'collapsed'} />
                ) : (
                  <Link
                    href={siteLogoHref}
                    aria-label={tCommon('appName')}
                    className="flex h-full w-full items-center px-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
                  >
                    <span className="group-data-[collapsible=icon]:hidden">
                      <SiteLogo
                        href={null}
                        variant="default"
                        size="sm"
                        logoSrc="/icons/logo.png"
                        darkLogoSrc="/icons/logo-dark.png"
                        markClassName="group-data-[collapsible=icon]:!size-9"
                      />
                    </span>
                    <span
                      className="text-sidebar-foreground hidden size-9 items-center justify-center rounded-md group-data-[collapsible=icon]:flex"
                      aria-hidden
                    >
                      <HugeiconsIcon icon={Building03Icon} className="size-5" />
                    </span>
                  </Link>
                )
              ) : (
                <>
                  {showBrandLogo && (
                    <Link
                      href={siteLogoHref}
                      aria-label={tCommon('appName')}
                      className={cn(
                        'flex w-full items-center gap-2 px-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0',
                        'h-full',
                      )}
                    >
                      <span className="group-data-[collapsible=icon]:hidden">
                        <SiteLogo
                          href={null}
                          variant="default"
                          size="sm"
                          logoSrc="/icons/logo.png"
                          darkLogoSrc="/icons/logo-dark.png"
                          markClassName="group-data-[collapsible=icon]:!size-9"
                        />
                      </span>
                      <span
                        className="text-sidebar-foreground hidden size-9 items-center justify-center rounded-md group-data-[collapsible=icon]:flex"
                        aria-hidden
                      >
                        <HugeiconsIcon icon={Building03Icon} className="size-5" />
                      </span>
                    </Link>
                  )}
                </>
              )}
              {showOrgSwitcher && !isAdminRoute && !isMeRoute && !isOrganizationDirectory && (
                <SidebarMenu className="h-full w-full">
                  <SidebarMenuItem className="flex h-full items-center justify-center">
                    <OrganizationSwitcher
                      variant={!isMobile && state === 'collapsed' ? 'minimal' : 'default'}
                    />
                  </SidebarMenuItem>
                </SidebarMenu>
              )}
            </SidebarHeader>
          )}

          {!showSidebarHeader && showContentHeader && (
            <div aria-hidden="true" className="h-14 shrink-0" />
          )}

          {/* ════════════════════════════════════════════════════════════
           *  CONTENT — Nav sections + secondary
           * ════════════════════════════════════════════════════════════ */}
          <div className="flex min-h-0 flex-1">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">
              <SidebarScrollContent>
                {isMobile && activeGroup && !isTaxValidator ? (
                  <>
                    <header className="border-sidebar-border bg-sidebar sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b px-2.5">
                      <button
                        type="button"
                        aria-label={tCommon('actions.back')}
                        onClick={() =>
                          updateGroupPath(
                            resolvedGroupIds.length > 1 ? resolvedGroupIds.slice(0, -1) : null,
                          )
                        }
                        className="hover:bg-sidebar-accent focus-visible:ring-ring flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2"
                      >
                        <HugeiconsIcon
                          icon={ArrowLeft01Icon}
                          className={cn('size-4', isRtl && 'rotate-180')}
                          aria-hidden
                        />
                      </button>
                      <h2 className="min-w-0 truncate text-sm font-semibold">{activeGroupTitle}</h2>
                    </header>
                    <SidebarGroup className="py-1">
                      <SidebarGroupContent>{activeGroupContent}</SidebarGroupContent>
                    </SidebarGroup>
                  </>
                ) : isTaxValidator ? (
                  <>
                    {sections.map((section, i) => {
                      const regularItems = section.items.filter(
                        (item) => item.type !== 'group' || item.customContent !== 'admin-tax',
                      );
                      if (regularItems.length === 0) return null;

                      return (
                        <div key={section.labelTranslationKey ?? section.label ?? `section-${i}`}>
                          {i > 0 && <SidebarSeparator className="mx-3 my-1 opacity-70" />}
                          <SidebarGroup className="py-1">
                            <SidebarGroupContent>
                              <NavigationMenu
                                items={regularItems}
                                orgId={orgId}
                                validatorHomeHref={validatorHomeHref}
                                groupPath={resolvedGroupIds}
                                onOpenGroup={openTopLevelGroup}
                              />
                            </SidebarGroupContent>
                          </SidebarGroup>
                        </div>
                      );
                    })}
                    <SidebarGroup className="py-1">
                      <SidebarGroupContent>
                        <TaxSidebarNav
                          onNavigate={() => {
                            if (isMobile) setOpenMobile(false);
                          }}
                        />
                      </SidebarGroupContent>
                    </SidebarGroup>
                  </>
                ) : (
                  sections.map((section, i) => (
                    <div key={section.labelTranslationKey ?? section.label ?? `section-${i}`}>
                      {i > 0 && <SidebarSeparator className="mx-3 my-1 opacity-70" />}
                      <SidebarGroup className="py-1">
                        <SidebarGroupContent>
                          <NavigationMenu
                            items={section.items}
                            orgId={orgId}
                            validatorHomeHref={validatorHomeHref}
                            groupPath={resolvedGroupIds}
                            onOpenGroup={openTopLevelGroup}
                          />
                        </SidebarGroupContent>
                      </SidebarGroup>
                    </div>
                  ))
                )}
              </SidebarScrollContent>
            </div>
          </div>

          {/* ════════════════════════════════════════════════════════════
           *  FOOTER — User menu
           * ════════════════════════════════════════════════════════════ */}
          {showUserMenu && (
            <SidebarFooter className="border-t-sidebar-border border-t">
              {/* Nav secondaire (mt-auto pour coller en bas) */}
              {showSecondaryNav &&
                secondary.length > 0 &&
                !desktopSubnavOpen &&
                !(isMobile && activeGroup && !isTaxValidator) && (
                  <SidebarGroup className="mt-auto px-0 py-0.5">
                    <SidebarGroupContent>
                      <NavigationMenu
                        items={secondary}
                        orgId={orgId}
                        groupPath={resolvedGroupIds}
                        onOpenGroup={openTopLevelGroup}
                      />
                    </SidebarGroupContent>
                  </SidebarGroup>
                )}
              <UserMenu
                variant={state === 'collapsed' ? 'compact' : 'default'}
                size="md"
                side={isMobile ? 'top' : 'right'}
                align={isMobile ? 'start' : 'end'}
                className="hover:text-foreground p-0! hover:bg-transparent"
              />
            </SidebarFooter>
          )}
        </div>
        {!isTaxValidator && !isMobile && state !== 'collapsed' && (
          <AnimatePresence initial={false}>
            {activeGroup && (
              <motion.aside
                key="sidebar-subnavigation"
                aria-label={activeGroupTitle}
                className="bg-sidebar border-l! rounded-none! text-sidebar-foreground -z-1000 pointer-events-auto relative mt-14 flex min-h-0 w-0 min-w-0 shrink-0 flex-col overflow-hidden"
                style={{
                  marginTop: subnavTopOffset,
                  height: `calc(100% - ${subnavTopOffset})`,
                }}
                initial={{ width: 0 }}
                animate={{ width: subnavPanelWidth }}
                exit={{ width: 0 }}
                transition={{ duration: animationDuration, ease: 'linear' }}
              >
                <header className="flex h-12 shrink-0 items-center gap-2 border-b px-1">
                  <button
                    type="button"
                    aria-label={tCommon('actions.back')}
                    onClick={() =>
                      updateGroupPath(
                        resolvedGroupIds.length > 1 ? resolvedGroupIds.slice(0, -1) : null,
                      )
                    }
                    className="hover:bg-sidebar-accent focus-visible:ring-ring flex size-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2"
                  >
                    <HugeiconsIcon
                      icon={ArrowLeft01Icon}
                      className={cn('size-4', isRtl && 'rotate-180')}
                      aria-hidden
                    />
                  </button>
                  <h2 className="min-w-0 truncate text-sm font-semibold">{activeGroupTitle}</h2>
                </header>
                <SidebarScrollContent>
                  <SidebarGroup className="py-1">
                    <SidebarGroupContent>{activeGroupContent}</SidebarGroupContent>
                  </SidebarGroup>
                </SidebarScrollContent>
                {showUserMenu && showSecondaryNav && secondary.length > 0 && (
                  <div className="border-t p-2">
                    <SidebarGroup className="px-0 py-0.5">
                      <SidebarGroupContent>
                        <NavigationMenu
                          items={secondary}
                          orgId={orgId}
                          groupPath={resolvedGroupIds}
                          onOpenGroup={openTopLevelGroup}
                        />
                      </SidebarGroupContent>
                    </SidebarGroup>
                  </div>
                )}
              </motion.aside>
            )}
          </AnimatePresence>
        )}
      </div>
    </Sidebar>
  );
}

AppSidebar.displayName = 'AppSidebar';
