/**
 * Rôle : **Palette de commandes (Cmd+K / Ctrl+K)** — navigation
 * rapide dans le shell. Un seul point d'entrée clavier ouvre un
 * dialogue composé de `Dialog` et `Command`, avec :
 *   - **recherche fuzzy** (`CommandInput` filtre côté client) sur
 *     label + description + keywords ;
 *   - **groupes catégorisés** (Navigation, Mon compte, Administration,
 *     Assistance, Actions) ;
 *   - **icône par commande** dans un chip `bg-primary/10` ;
 *   - **shortcuts** monospace à droite (`⌘D`, `⌘1`…).
 *
 * **3 exports** :
 *
 *   1. **`<CommandMenu>`** — **provider** : possède l'état `open`,
 *      installe le listener clavier global (`⌘K` / `Ctrl+K`), rend
 *      le dialog via portal. Place au niveau du shell pour qu'il
 *      soit disponible sur toutes les pages.
 *
 *   2. **`<CommandMenuTrigger>`** — **bouton trigger** : rendu dans
 *      le header (style `search input` avec `⌘K` hint). Ouvre le
 *      dialog via contexte.
 *
 *   3. **`useCommandMenu()`** — hook interne au fichier, utilisé par
 *      le trigger pour ouvrir la palette.
 *
 * ⚠️ **Provider pattern** — `CommandMenu` DOIT wrapper les
 *    consommateurs (typiquement `app-shell.tsx`). Sans lui,
 *    `CommandMenuTrigger` throw `useCommandMenu must be used within
 *    CommandMenu`. Un seul provider par arbre (pas de nesting).
 *
 * ⚠️ **Listener clavier global** — `document.addEventListener('keydown')`
 *    avec `e.key === 'k'` + `(e.metaKey || e.ctrlKey)`. Fonctionne
 *    QUE le focus soit dans un input ou pas (Cmd+K est global).
 *    `e.preventDefault()` bloque le raccourci natif du navigateur
 *    (Cmd+K = barre de recherche Firefox). Cleanup au unmount.
 *
 * ⚠️ **Groupes dynamiques par contexte** — les items sont reconstruits
 *    quand la session ou le chemin change :
 *      - **Navigation** — dashboard, factures, comptabilité,
 *        déclarations, paiements, marketplace. URLs org-scoped
 *        (`/o/:orgId/...`), `orgId` extrait du pathname OU de
 *        `session.organizations[0].id` ;
 *      - **Mon compte** — profil, sessions, appareils, MFA,
 *        organisations, préférences, consentements OAuth ;
 *      - **Administration** — affichée dans les chemins `/admin` ;
 *      - **Assistance** — support, marketplace publique ;
 *      - **Actions** — toggle thème clair/sombre,
 *        déconnexion (via `useLogout.logout`, sans promesse rejetée
 *        non traitée dans une action de menu fire-and-forget).
 *
 * ⚠️ **Permissions gating** — `allowed()` filtre les commandes
 *    qui déclarent une permission via `hasPermission` AVANT le rendu. Un
 *    groupe entièrement interdit n'est pas rendu (pas de
 *    `CommandGroup` vide).
 *
 * ⚠️ **Session null** — si `session` est `null` (chargement /
 *    401), les groupes Navigation et Mon compte sont masqués
 *    (les routes org-scoped n'ont pas de sens). Seul Assistance
 *    reste. Pas de crash.
 *
 * ⚠️ **Navigation** — `router.push(href)` de `@/i18n/navigation`
 *    (locale-aware). PAS de `<Link>` car `CommandItem.onSelect`
 *    doit fermer le dialog AVANT la navigation (sinon flash).
 *
 * ⚠️ **Dialog centré** — la palette est une boîte de dialogue
 *    compacte et centrée, pas une page plein écran : largeur plafonnée
 *    sur desktop, largeur presque complète et hauteur bornée sur mobile.
 *    La liste défile indépendamment sans agrandir la fenêtre au-delà
 *    de l'espace disponible. Le fond assombri maintient le contexte de
 *    la page, comme les palettes de commande usuelles des dashboards.
 *
 * ⚠️ **Base-ui** — `<Dialog>` + `<Command>` composés manuellement
 *    pour conserver ce dimensionnement responsive et le design du
 *    projet. `CommandInput` et `CommandList` restent impérativement
 *    enfants du même `<Command>` (le champ utilise le store cmdk fourni
 *    par ce contexte).
 *
 * ⚠️ **DialogTitle accessible** — Base UI Dialog exige un
 *    `<DialogTitle>` pour l'a11y. Il est visuellement masqué, tandis
 *    qu'un en-tête éditorial et un rappel des raccourcis structurent
 *    le dialogue.
 *
 * ⚠️ **RSC-safe** — `'use client'` obligatoire (state, effect,
 *    listeners). Le dialog est portaled hors du DOM tree via
 *    portail du Dialog — pas de conflit avec le layout.
 *
 * Dépend de :
 *   - `react` (`createContext`, `useContext`, `useEffect`,
 *     `useMemo`, `useState`, `Fragment`)
 *   - `next-intl` (`useTranslations`)
 *   - `next-themes` (`useTheme`)
 *   - `@/i18n/navigation` (`useRouter`, `usePathname`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `@/lib/auth/permissions` (`hasPermission`, `hasAnyPermission`)
 *   - `@/lib/constants/permissions` (`PermissionCode`)
 *   - `@/lib/constants/routes` (`mePaths`, `orgPaths`,
 *     `adminPaths`, `publicPaths`)
 *   - `@/features/auth/hooks/auth/use-logout` (`useLogout`)
 *   - `@workspace/ui/components/command` (`Command`,
 *     `CommandEmpty`, `CommandGroup`, `CommandInput`,
 *     `CommandItem`, `CommandList`, `CommandSeparator`,
 *     `CommandShortcut`)
 *   - `@workspace/ui/components/dialog` (`Dialog`, `DialogContent`,
 *     `DialogTitle`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/core-free-icons` (`Search01Icon`, `Home01Icon`,
 *     `File02Icon`, `BookOpen01Icon`, `CheckmarkCircle02Icon`,
 *     `Wallet02Icon`, `Store01Icon`, `UserCircleIcon`,
 *     `ComputerIcon`, `SmartPhone01Icon`, `Shield01Icon`,
 *     `Building03Icon`, `Settings01Icon`, `UserMultiple02Icon`,
 *     `HelpCircleIcon`, `Sun03Icon`, `LogOutIcon`,
 *     `ArrowRight01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/app-shell.tsx` — `<CommandMenu>{...}</CommandMenu>`
 *   - `components/layout/app-header.tsx` — `<CommandMenuTrigger />`
 *   - `app/[locale]/(app)/layout.tsx` — indirectement via `<AppShell>`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTheme } from 'next-themes';
import { useTranslations } from 'next-intl';

import {
  ArrowRight01Icon,
  BookOpen01Icon,
  Building03Icon,
  CheckmarkCircle02Icon,
  ComputerIcon,
  File02Icon,
  HelpCircleIcon,
  Home01Icon,
  Key01Icon,
  LogOutIcon,
  Search01Icon,
  Settings01Icon,
  Shield01Icon,
  SmartPhone01Icon,
  Store01Icon,
  Sun03Icon,
  UserCircleIcon,
  UserMultiple02Icon,
  Wallet02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { usePathname, useRouter } from '@/i18n/navigation';
import { useLogout } from '@/features/auth/hooks/auth/use-logout';
import { hasPermission } from '@/lib/auth/permissions';
import { PERMISSION, type PermissionCode } from '@/lib/constants/permissions';
import {
  adminPaths,
  dashboardPaths,
  getAdminCountryCodeFromPathname,
  mePaths,
  orgPaths,
  publicPaths,
} from '@/lib/constants/routes';
import { useAuth } from '@/providers/auth-provider';
import { Button } from '@workspace/ui/components/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@workspace/ui/components/command';
import { Dialog, DialogContent, DialogTitle } from '@workspace/ui/components/dialog';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Item de commande — soit un lien (`href`), soit une action
 * (`onAction`). Au moins l'un des deux est requis.
 */
export interface CommandMenuItem {
  /** Identifiant stable (clé React + tracking). */
  id: string;
  /** Label principal affiché en gras. */
  label: string;
  /** Description optionnelle (2ᵉ ligne, muted). */
  description?: string;
  /** Icône (hugeicons) rendue dans un chip `bg-primary/10`. */
  icon: IconSvgElement;
  /** Destination (navigation via `router.push`). */
  href?: string;
  /** Callback alternatif (action custom — toggle thème, logout…). */
  onAction?: () => void;
  /** Raccourci affiché à droite (`⌘D`, `⌘1`…). */
  shortcut?: string;
  /** Mots-clés supplémentaires pour la recherche fuzzy. */
  keywords?: readonly string[];
  /** Permission unique requise pour afficher. */
  permission?: PermissionCode;
  /** Permissions alternatives (OU logique). */
  anyPermission?: readonly PermissionCode[];
}

/**
 * Groupe de commandes (section avec heading).
 */
export interface CommandMenuGroup {
  /** Identifiant stable. */
  key: string;
  /** Heading uppercase affiché au-dessus du groupe. */
  label: string;
  /** Items du groupe. */
  items: CommandMenuItem[];
}

/**
 * Props du `<CommandMenu>` (provider).
 */
export interface CommandMenuProps {
  /** Enfants (typiquement le shell complet). */
  children: ReactNode;
}

/**
 * Props du `<CommandMenuTrigger>`.
 */
export interface CommandMenuTriggerProps {
  /** Placeholder (défaut : « Rechercher une page… »). */
  placeholder?: string;
  /** Classe CSS additionnelle. */
  className?: string;
}

/**
 * Valeur du contexte partagé entre provider et trigger.
 */
interface CommandMenuContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

// ════════════════════════════════════════════════════════════════════════════
// CONTEXTE
// ════════════════════════════════════════════════════════════════════════════

const CommandMenuContext = createContext<CommandMenuContextValue | null>(null);

/**
 * Hook interne — accède au contexte du CommandMenu.
 * @throws Error si utilisé hors `<CommandMenu>`.
 * @internal
 */
function useCommandMenu(): CommandMenuContextValue {
  const ctx = useContext(CommandMenuContext);
  if (!ctx) {
    throw new Error('useCommandMenu must be used within <CommandMenu>');
  }
  return ctx;
}

// ════════════════════════════════════════════════════════════════════════════
// BUILDER — Groupes dynamiques
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit la liste des groupes de commandes selon le contexte
 * (session + pathname + thème).
 *
 * ⚠️ **Filtre les permissions** — un item dont `permission` n'est
 *    pas accordée est exclu. Un groupe entièrement vide n'est pas
 *    retourné.
 *
 * @internal
 */
function buildCommandGroups({
  session,
  pathname,
  setTheme,
  onLogout,
  labels,
}: {
  session: ReturnType<typeof useAuth>['session'];
  pathname: string;
  setTheme: (theme: string) => void;
  onLogout: () => void;
  labels: {
    navigation: string;
    account: string;
    administration: string;
    assistance: string;
    actions: string;
    accessControl: { title: string; description: string };
    roles: { title: string; description: string };
    permissions: { title: string; description: string };
    grants: { title: string; description: string };
  };
}): CommandMenuGroup[] {
  const orgId = pathname.match(/^\/o\/([^/]+)/)?.[1] ?? session?.organizations?.[0]?.id ?? '';
  const org = orgId ? orgPaths(orgId) : null;
  const perms = session?.permissions ?? new Set<PermissionCode>();

  const allowed = (item: CommandMenuItem): boolean => {
    if (item.permission && !hasPermission(perms, item.permission)) return false;
    if (
      item.anyPermission &&
      !item.anyPermission.some((permission) => hasPermission(perms, permission))
    ) {
      return false;
    }
    return true;
  };

  const groups: CommandMenuGroup[] = [];

  // ── Groupe : Navigation (org-scoped, si org disponible) ───────────
  if (org) {
    const nav: CommandMenuItem[] = [
      {
        id: 'nav-dashboard',
        label: 'Tableau de bord',
        description: 'Vue d’ensemble de l’organisation',
        icon: Home01Icon,
        href: org.dashboard,
        shortcut: '⌘D',
        keywords: ['dashboard', 'accueil', 'home'],
      },
      {
        id: 'nav-invoices',
        label: 'Factures',
        description: 'Facturation certifiée',
        icon: File02Icon,
        href: org.invoices,
        shortcut: '⌘I',
        keywords: ['invoices', 'facturation', 'factures'],
      },
      {
        id: 'nav-accounting',
        label: 'Comptabilité',
        description: 'Écritures et grand livre',
        icon: BookOpen01Icon,
        href: org.accountingEntries,
        keywords: ['accounting', 'comptabilité', 'écritures'],
      },
      {
        id: 'nav-declarations',
        label: 'Déclarations',
        description: 'Dossiers fiscaux',
        icon: CheckmarkCircle02Icon,
        href: org.declarationCases,
        keywords: ['declarations', 'fiscal', 'tva'],
      },
      {
        id: 'nav-payments',
        label: 'Paiements',
        description: 'Règlements et télépaiements',
        icon: Wallet02Icon,
        href: org.payments,
        keywords: ['payments', 'paiements', 'règlements'],
      },
      {
        id: 'nav-marketplace',
        label: 'Marketplace',
        description: 'Catalogue de l’organisation',
        icon: Store01Icon,
        href: org.marketplace.root,
        keywords: ['marketplace', 'catalogue', 'catalog'],
      },
    ];
    groups.push({
      key: 'navigation',
      label: labels.navigation,
      items: nav.filter(allowed),
    });
  }

  // ── Groupe : Mon compte ───────────────────────────────────────────
  if (session) {
    const account: CommandMenuItem[] = [
      {
        id: 'me-profile',
        label: 'Mon profil',
        description: 'Nom, email, téléphone',
        icon: UserCircleIcon,
        href: mePaths.profile,
        keywords: ['profil', 'profile', 'compte', 'account'],
      },
      {
        id: 'me-sessions',
        label: 'Mes sessions',
        description: 'Sessions actives sur mes appareils',
        icon: ComputerIcon,
        href: mePaths.sessions,
        keywords: ['sessions', 'actives', 'connexions'],
      },
      {
        id: 'me-devices',
        label: 'Mes appareils',
        description: 'Appareils enregistrés',
        icon: SmartPhone01Icon,
        href: mePaths.devices,
        keywords: ['devices', 'appareils', 'téléphones'],
      },
      {
        id: 'me-mfa',
        label: 'Double authentification',
        description: 'Facteurs MFA, recovery codes',
        icon: Shield01Icon,
        href: mePaths.mfaFactors,
        keywords: ['mfa', '2fa', 'totp', 'authentification'],
      },
      {
        id: 'me-orgs',
        label: 'Organisations',
        description: 'Espaces de travail et clients',
        icon: Building03Icon,
        href: dashboardPaths.home,
        keywords: ['organisations', 'orgs', 'workspaces'],
      },
      {
        id: 'me-preferences',
        label: 'Préférences',
        description: 'Thème, langue, notifications',
        icon: Settings01Icon,
        href: mePaths.preferences,
        keywords: ['preferences', 'préférences', 'paramètres'],
      },
    ];
    groups.push({
      key: 'account',
      label: labels.account,
      items: account.filter(allowed),
    });
  }

  const adminCountryCode = getAdminCountryCodeFromPathname(pathname);
  if (pathname === adminPaths.home || pathname.startsWith(`${adminPaths.home}/`)) {
    groups.push({
      key: 'admin',
      label: labels.administration,
      items: [
        {
          id: 'admin-dashboard',
          label: 'Tableau de bord',
          description: 'Vue générale de l’administration GUC',
          icon: Home01Icon,
          href: session?.platformPermissions.has(PERMISSION.PLATFORM_VALIDATE_RULES)
            ? adminPaths.tax
            : adminCountryCode
              ? adminPaths.countryHome(adminCountryCode)
              : adminPaths.home,
        },
        {
          id: 'admin-organizations',
          label: 'Organisations',
          description: 'Administration des organisations',
          icon: Building03Icon,
          href: adminPaths.organizations,
        },
        {
          id: 'admin-users',
          label: 'Utilisateurs',
          description: 'Gestion des comptes',
          icon: UserMultiple02Icon,
          href: adminPaths.users,
        },
        {
          id: 'admin-access',
          label: labels.accessControl.title,
          description: labels.accessControl.description,
          icon: Shield01Icon,
          href: adminPaths.roles,
        },
        {
          id: 'admin-roles',
          label: labels.roles.title,
          description: labels.roles.description,
          icon: UserMultiple02Icon,
          href: adminPaths.roles,
        },
        {
          id: 'admin-permissions',
          label: labels.permissions.title,
          description: labels.permissions.description,
          icon: Key01Icon,
          href: adminPaths.permissions,
        },
        {
          id: 'admin-role-assignments',
          label: labels.grants.title,
          description: labels.grants.description,
          icon: Shield01Icon,
          href: adminPaths.grants,
        },
        {
          id: 'admin-compliance',
          label: 'Conformité & audit',
          description: 'Logs, anomalies, RGPD',
          icon: File02Icon,
          href: adminPaths.auditEvents,
        },
      ],
    });
  }

  // ── Groupe : Assistance ───────────────────────────────────────────
  groups.push({
    key: 'help',
    label: labels.assistance,
    items: [
      {
        id: 'help-support',
        label: 'Support',
        description: 'Contacter l’équipe',
        icon: HelpCircleIcon,
        href: '/support',
        keywords: ['support', 'aide', 'help', 'contact'],
      },
      {
        id: 'help-marketplace',
        label: 'Marketplace publique',
        description: 'Découvrir les organisations',
        icon: Store01Icon,
        href: publicPaths.marketplace,
        keywords: ['marketplace', 'public', 'orgs'],
      },
    ],
  });

  // ── Groupe : Actions ──────────────────────────────────────────────
  groups.push({
    key: 'actions',
    label: labels.actions,
    items: [
      {
        id: 'action-theme',
        label: 'Changer de thème',
        description: 'Cycle clair → sombre → système',
        icon: Sun03Icon,
        onAction: () => {
          const prefersDark =
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-color-scheme: dark)').matches;
          setTheme(prefersDark ? 'light' : 'dark');
        },
        keywords: ['theme', 'thème', 'dark', 'light', 'sombre', 'clair'],
      },
      ...(session
        ? [
            {
              id: 'action-logout',
              label: 'Se déconnecter',
              description: 'Fermer la session courante',
              icon: LogOutIcon,
              onAction: onLogout,
              keywords: ['logout', 'déconnexion', 'quitter'],
            } satisfies CommandMenuItem,
          ]
        : []),
    ],
  });

  // ── Nettoyage : retire les groupes vides ──────────────────────────
  return groups.filter((g) => g.items.length > 0);
}

// ════════════════════════════════════════════════════════════════════════════
// PROVIDER — CommandMenu
// ════════════════════════════════════════════════════════════════════════════

/**
 * Provider du menu de commandes — installe le listener clavier
 * global et rend le dialog.
 *
 * @example Dans `app-shell.tsx`
 *   ```tsx
 *   <CommandMenu>
 *     <SidebarProvider>...</SidebarProvider>
 *   </CommandMenu>
 *   ```
 */
export function CommandMenu({ children }: CommandMenuProps) {
  const [open, setOpen] = useState(false);

  // Listener clavier global
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  const ctx = useMemo<CommandMenuContextValue>(() => ({ open, setOpen }), [open]);

  return (
    <CommandMenuContext.Provider value={ctx}>
      {children}
      <CommandMenuDialog open={open} onOpenChange={setOpen} />
    </CommandMenuContext.Provider>
  );
}

CommandMenu.displayName = 'CommandMenu';

// ════════════════════════════════════════════════════════════════════════════
// TRIGGER — bouton "search input"
// ════════════════════════════════════════════════════════════════════════════

/**
 * Bouton trigger du CommandMenu — style "search input" avec hint
 * `⌘K`.
 *
 * ⚠️ **Doit être rendu dans un `<CommandMenu>`** — utilise
 *    `useCommandMenu()`.
 *
 * @example Dans `app-header.tsx`
 *   ```tsx
 *   <CommandMenuTrigger className="w-full max-w-md" />
 *   ```
 */
export function CommandMenuTrigger({ placeholder, className }: CommandMenuTriggerProps) {
  const { setOpen } = useCommandMenu();
  const t = useTranslations('navigation.commandMenu');
  const resolvedPlaceholder = placeholder ?? t('triggerPlaceholder');

  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => setOpen(true)}
      className={cn(
        'text-muted-foreground hover:text-foreground border-border/70 bg-background/70 hover:bg-muted/60 rounded-full! h-9 w-full justify-start gap-2 px-3 text-sm font-normal shadow-none transition-colors',
        className,
      )}
      aria-label={t('triggerAriaLabel')}
    >
      <HugeiconsIcon icon={Search01Icon} className="size-4 shrink-0" aria-hidden />
      <span className="flex-1 truncate text-left">{resolvedPlaceholder}</span>
      <kbd
        className="border-border bg-background pointer-events-none inline-flex h-5 select-none items-center gap-0.5 rounded border px-1.5 font-mono text-[10px] font-medium"
        aria-hidden
      >
        ⌘K
      </kbd>
    </Button>
  );
}

CommandMenuTrigger.displayName = 'CommandMenuTrigger';

// ════════════════════════════════════════════════════════════════════════════
// DIALOG — palette elle-même (interne)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Dialog centré de la palette — Command + Dialog composés manuellement.
 * La fenêtre conserve une largeur de dashboard, une hauteur maximale
 * responsive et une liste déroulante indépendante.
 *
 * @internal
 */
function CommandMenuDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const { session } = useAuth();
  const { logout } = useLogout();
  const { setTheme } = useTheme();
  const tMenu = useTranslations('navigation.commandMenu');
  const tNavigation = useTranslations('navigation');
  const tAccessResources = useTranslations('navigation.sidebar.accessControlResources');

  const groups = useMemo(
    () =>
      buildCommandGroups({
        session,
        pathname,
        setTheme,
        labels: {
          navigation: tMenu('groupNavigation'),
          account: tMenu('groupAccount'),
          administration: tNavigation('sidebar.sections.administration'),
          assistance: tMenu('groupAssistance'),
          actions: tMenu('groupActions'),
          accessControl: {
            title: tNavigation('sidebar.accessControl'),
            description: tNavigation('sidebar.accessControlDescription'),
          },
          roles: {
            title: tAccessResources('roles.title'),
            description: tAccessResources('roles.description'),
          },
          permissions: {
            title: tAccessResources('permissions.title'),
            description: tAccessResources('permissions.description'),
          },
          grants: {
            title: tAccessResources('grants.title'),
            description: tAccessResources('grants.description'),
          },
        },
        onLogout: () => {
          logout({ reason: 'user_logout' });
        },
      }),
    [session, pathname, setTheme, logout, tMenu, tNavigation, tAccessResources],
  );

  const handleSelect = (item: CommandMenuItem) => {
    onOpenChange(false);
    if (item.href) {
      router.push(item.href);
    }
    if (item.onAction) {
      item.onAction();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-border/70 bg-popover ring-foreground/5 max-h-[min(82dvh,44rem)] w-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-2xl p-0 text-sm shadow-2xl ring-1 sm:max-w-2xl">
        <DialogTitle className="sr-only">{tMenu('title')}</DialogTitle>
        <div className="border-border/60 bg-linear-to-r from-primary/10 via-background to-background flex min-h-16 items-center gap-4 border-b px-4 py-3 pr-12 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-xl shadow-sm">
              <HugeiconsIcon icon={Search01Icon} className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-foreground text-base font-semibold">{tMenu('title')}</p>
              <p className="text-muted-foreground truncate text-xs sm:text-sm">
                {tMenu('description')}
              </p>
            </div>
          </div>
        </div>
        <Command className="min-h-0 rounded-none p-0">
          <div className="border-border/60 bg-muted/20 border-b pt-2 sm:px-0">
            <div className="border-border focus-within:border-primary flex h-11 items-center border-b px-0 transition-colors">
              <CommandInput
                placeholder={tMenu('searchPlaceholder')}
                wrapperClassName="w-full p-0"
                inputGroupClassName="h-11! rounded-none! border-0! bg-transparent! shadow-none! ring-0! focus-within:border-0! focus-within:ring-0! focus-visible:border-0! focus-visible:ring-0!"
                className="placeholder:text-muted-foreground/80 border-0! focus-visible:border-0! h-full rounded-none bg-transparent px-0 text-sm shadow-none outline-none focus-visible:ring-0 sm:text-base"
              />
            </div>
          </div>
          <CommandList className="max-h-[min(58dvh,34rem)] min-h-0 overflow-y-auto px-3 py-2 sm:px-4">
            <CommandEmpty className="flex min-h-40 flex-col items-center justify-center gap-2 px-6 py-8 text-center">
              <span className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-xl">
                <HugeiconsIcon icon={Search01Icon} className="size-5" aria-hidden />
              </span>
              <span className="text-foreground text-base font-medium">{tMenu('empty')}</span>
              <span className="text-muted-foreground text-sm">{tMenu('searchTip')}</span>
            </CommandEmpty>
            {groups.map((group, idx) => (
              <Fragment key={group.key}>
                {idx > 0 && <CommandSeparator />}
                <CommandGroup
                  heading={group.label}
                  className="**:[[cmdk-group-heading]]:text-muted-foreground **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-2 **:[[cmdk-group-heading]]:text-[11px] **:[[cmdk-group-heading]]:font-semibold **:[[cmdk-group-heading]]:uppercase **:[[cmdk-group-heading]]:tracking-wider"
                >
                  {group.items.map((item) => (
                    <CommandItem
                      key={item.id}
                      value={[item.label, item.description ?? '', ...(item.keywords ?? [])].join(
                        ' ',
                      )}
                      onSelect={() => handleSelect(item)}
                      className="data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground data-[selected=true]:border-primary/15 group flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-transparent px-2.5 py-2 transition-colors"
                    >
                      <div
                        className="bg-primary/10 text-primary group-data-[selected=true]:bg-primary group-data-[selected=true]:text-primary-foreground flex size-9 shrink-0 items-center justify-center rounded-lg transition-colors"
                        aria-hidden
                      >
                        <HugeiconsIcon icon={item.icon} className="size-4" />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="text-foreground group-data-[selected=true]:text-accent-foreground truncate text-sm font-medium">
                          {item.label}
                        </span>
                        {item.description && (
                          <span className="text-muted-foreground group-data-[selected=true]:text-accent-foreground/75 line-clamp-1 text-xs">
                            {item.description}
                          </span>
                        )}
                      </div>
                      {item.shortcut ? (
                        <CommandShortcut className="text-muted-foreground border-border bg-background rounded border px-1.5 py-0.5 font-mono text-[10px]">
                          {item.shortcut}
                        </CommandShortcut>
                      ) : (
                        <HugeiconsIcon
                          icon={ArrowRight01Icon}
                          className="text-muted-foreground size-3.5 shrink-0 opacity-0 transition-opacity group-data-[selected=true]:opacity-100"
                          aria-hidden
                        />
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </Fragment>
            ))}
          </CommandList>
        </Command>
        <div className="border-border/60 bg-muted/25 text-muted-foreground flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-3 text-xs sm:px-5">
          <span className="hidden sm:inline">{tMenu('keyboardNavigation')}</span>
          <span className="flex items-center gap-3 sm:ms-auto">
            <span>
              <kbd className="border-border bg-background text-foreground rounded-md border px-1.5 py-0.5 font-mono shadow-sm">
                ↵
              </kbd>{' '}
              {tMenu('open')}
            </span>
            <span>
              <kbd className="border-border bg-background text-foreground rounded-md border px-1.5 py-0.5 font-mono shadow-sm">
                Esc
              </kbd>{' '}
              {tMenu('close')}
            </span>
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
