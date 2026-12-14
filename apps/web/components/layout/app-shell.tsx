/**
 * Rôle : **Shell principal de l'app** — wrapper qui assemble
 * `<CommandMenu>` (provider Cmd+K) → `<SidebarProvider>` contenant la
 * sidebar pleine hauteur (sauf sur la sélection et la création
 * d’organisations) et la zone de contenu avec son header.
 *
 * **Structure** :
 *
 *   ```
 *   <CommandMenu>                        (Cmd+K global)
 *     <SidebarProvider>
 *       [<AppSidebar variant="sidebar" />] (sauf sélection/création d’organisation)
 *       <SidebarInset>                   (unique landmark de page)
 *         <AppHeader />                  (logo à la place du trigger sur ces pages)
 *           <div className="flex flex-1 flex-col overflow-y-auto">
 *             {children}
 *           </div>
 *           <AppFooter />
 *         </SidebarInset>
 *     </SidebarProvider>
 *   </CommandMenu>
 *   ```
 *
 * ⚠️ **`<CommandMenu>` à l'extérieur de `<SidebarProvider>`** — le
 *    provider du command menu n'a pas besoin du contexte sidebar. Le
 *    placer à l'extérieur évite toute interférence (le dialog est
 *    portaled hors du tree de toute façon).
 *
 * ⚠️ **`<SidebarProvider>` OBLIGATOIRE** — sans lui :
 *    - `<SidebarTrigger />` (dans `AppHeader`) throw ;
 *    - Le Sheet mobile ne fonctionne pas ;
 *    - Le state `collapsed` est perdu.
 *
 * ⚠️ **Sidebar pleine hauteur** — lorsqu'elle est rendue, la navigation
 *    occupe toute la hauteur du shell. Elle est absente sur les pages
 *    de sélection et de création d’organisation, où le logo remplace
 *    le trigger dans l’en-tête.
 *
 * ⚠️ **Un seul landmark `<main>`** — `SidebarInset` porte le landmark ;
 *    le conteneur interne de défilement est un `<div>`.
 *
 * ⚠️ **`min-h-svh` via flex-1** — le conteneur interne flex
 *    pousse le footer en bas. `SidebarInset` a déjà `flex flex-col`,
 *    donc la chaîne fonctionne sans `min-h-screen` manuel.
 *
 * ⚠️ **Pas de `<PageContainer>` ici** — chaque page décide de son
 *    padding. Sinon double padding.
 *
 * ⚠️ **`children` — RSC safe** — le shell est client (SidebarProvider,
 *    CommandMenu, useState), mais `children` peut être un Server
 *    Component (Next.js gère). Les pages restent Server Components.
 *
 * ⚠️ **`CommandMenu` — wrapper extérieur** — le shell DOIT inclure
 *    `<CommandMenu>` sinon `<CommandMenuTrigger>` dans le header
 *    throw. Découplage : si un sous-layout veut sa propre palette,
 *    il peut omettre `CommandMenu` et wrapper différemment.
 *
 * ⚠️ **Personnalisation** — flags `showHeader`, `showFooter`,
 *    `showCommandMenu`. Masquer `CommandMenu` = pas de Cmd+K
 *    (pour les pages "focus" qui ne veulent pas de palette).
 *
 * Dépend de :
 *   - `@workspace/ui/components/sidebar` (`SidebarProvider`,
 *     `SidebarInset`)
 *   - `@/components/layout/app-sidebar` (`AppSidebar`)
 *   - `@/components/layout/app-header` (`AppHeader`)
 *   - `@/components/layout/app-footer` (`AppFooter`)
 *   - `@/components/layout/command-menu` (`CommandMenu`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/layout.tsx` — `<AppShell>{children}</AppShell>`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, sessions — contexte sidebar)
 */

'use client';

import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import {
  ArrowUp,
  Calculator,
  LayoutDashboard,
  Receipt,
  ShieldCheck,
  UserRound,
} from 'lucide-react';

import { Button } from '@workspace/ui/components/button';
import { SidebarInset, SidebarProvider } from '@workspace/ui/components/sidebar';
import { cn } from '@workspace/ui/lib/utils';

import { AppFooter } from '@/components/layout/app-footer';
import { AppHeader } from '@/components/layout/app-header';
import type { NotificationItem } from '@/components/layout/notifications-popover';
import { AppSidebar } from '@/components/layout/app-sidebar';
import { CommandMenu } from '@/components/layout/command-menu';
import { MarketplaceActivationDialog } from '@/components/layout/marketplace-activation-dialog';
import { Link, usePathname } from '@/i18n/navigation';
import { demoNotifications } from '@/features/notifications/demo-data';
import {
  adminPaths,
  dashboardPaths,
  getAdminCountryCodeFromPathname,
  mePaths,
  orgPaths,
} from '@/lib/constants/routes';
import { useAuth } from '@/providers/auth-provider';
import { PERMISSION } from '@/lib/constants/permissions';
import { useTaxScope } from '@/features/tax/scope/hooks';
import { getTaxScopeBasePath } from '@/features/tax/scope/routes';
import { useTranslations } from 'next-intl';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<AppShell>`.
 */
export interface AppShellProps {
  /**
   * Contenu principal (pages). **Ne PAS wrapper dans un
   * `<PageContainer>`** — chaque page décide de son padding.
   */
  children: ReactNode;

  /**
   * Afficher le header (défaut `true`).
   */
  showHeader?: boolean;

  /**
   * Afficher le footer (défaut `false`).
   */
  showFooter?: boolean;

  /**
   * Afficher la palette Cmd+K (défaut `true`). Passer `false` pour
   * les pages "focus" (éditeur plein écran, wizard) qui ne veulent
   * pas de palette.
   *
   * ⚠️ Si `false`, `<AppHeader showCommandMenu>` doit aussi être
   *    `false` (sinon le trigger throw). Le shell propage
   *    automatiquement.
   */
  showCommandMenu?: boolean;

  /**
   * Variante du header (défaut `'default'`).
   */
  headerVariant?: 'default' | 'compact';

  /**
   * Classe CSS additionnelle sur le conteneur défilant des pages.
   */
  mainClassName?: string;

  /**
   * Classe CSS additionnelle sur `<SidebarProvider>`.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Shell principal — command menu + sidebar + header + main + footer.
 *
 * @example Layout authentifié standard
 *   ```tsx
 *   export default function AppLayout({ children }) {
 *     return <AppShell>{children}</AppShell>;
 *   }
 *   ```
 *
 * @example Page "focus" (sans header, sans footer, sans palette)
 *   ```tsx
 *   <AppShell
 *     showHeader={false}
 *     showFooter={false}
 *     showCommandMenu={false}
 *   >
 *     <EditorPage />
 *   </AppShell>
 *   ```
 */
export function AppShell({
  children,
  showHeader = true,
  showFooter = false,
  showCommandMenu = true,
  headerVariant = 'default',
  mainClassName,
  className,
}: AppShellProps) {
  const { session } = useAuth();
  const pathname = usePathname();
  const commonT = useTranslations('common');
  const mainScrollRef = useRef<HTMLDivElement>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const isOrganizationSelection =
    pathname === dashboardPaths.home || pathname === dashboardPaths.newOrganization;
  const isNewOrganizationPage = pathname === dashboardPaths.newOrganization;
  const isMeRoute = pathname === mePaths.home || pathname.startsWith(`${mePaths.home}/`);
  const isAdminRoute = pathname === adminPaths.home || pathname.startsWith(`${adminPaths.home}/`);
  const isOrganizationRoute = /^\/o\/[^/]+/.test(pathname);

  if (isAdminRoute && !session?.platformPermissions.size) {
    return <>{children}</>;
  }

  const headerNotifications: NotificationItem[] =
    session?.user.id === demoNotifications[0]?.userId
      ? demoNotifications.slice(0, 4).map((notification) => {
          const paths = orgPaths(notification.organizationId);
          const href =
            notification.relatedObjectType === 'organization_obligation'
              ? `${paths.taxObligations}/${notification.relatedObjectId}`
              : notification.relatedObjectType === 'declaration_case'
                ? `${paths.declarationCases}/${notification.relatedObjectId}`
                : notification.relatedObjectType === 'invoice'
                  ? paths.invoiceDetail(notification.relatedObjectId)
                  : notification.relatedObjectType === 'accounting_entry'
                    ? `${paths.accountingEntries}/${notification.relatedObjectId}`
                    : notification.relatedObjectType === 'document'
                      ? `${paths.documents}/documents/${notification.relatedObjectId}`
                      : paths.settings;
          const titles: Record<string, string> = {
            'tax.obligation_due': 'Echeance fiscale proche',
            'declaration.correction_requested': 'Correction demandee',
            'invoice.payment_received': 'Reglement de facture recu',
            'accounting.receipt_missing': 'Justificatif manquant',
            'organization.verification_action_required': 'Verification a completer',
            'documents.scan_completed': 'Document analyse',
          };
          const descriptions: Record<string, string> = {
            'tax.obligation_due': `${notification.params.name} - echeance le ${notification.params.dueDate}`,
            'declaration.correction_requested': `${notification.params.reference} - ${notification.params.reason}`,
            'invoice.payment_received': `${notification.params.amount} regles pour ${notification.params.reference}`,
            'accounting.receipt_missing': `${notification.params.reference} - ${notification.params.description}`,
            'organization.verification_action_required': `${notification.params.name} - ${notification.params.detail}`,
            'documents.scan_completed': `Analyse terminee pour ${notification.params.name}`,
          };
          return {
            id: notification.id,
            title: titles[notification.type] ?? 'Nouvelle notification',
            description: descriptions[notification.type],
            href,
            read: notification.readAt !== null,
            createdAt: notification.createdAt,
          };
        })
      : [];

  // ── Le contenu du shell (sidebar + inset) ─────────────────────────
  const shell = (
    <SidebarProvider className={cn('h-svh min-h-0 flex-row overflow-hidden', className)}>
      {!isOrganizationSelection && (
        <AppSidebar
          variant="sidebar"
          collapsible="icon"
          showSiteLogo={false}
          showOrgSwitcher={!isMeRoute}
          showContentHeader={showHeader}
        />
      )}

      <SidebarInset className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {showHeader && (
          <AppHeader
            variant={headerVariant}
            showCommandMenu={showCommandMenu}
            showSidebarTrigger={!isOrganizationSelection}
            showSiteLogo={isOrganizationSelection}
            notifications={headerNotifications}
          />
        )}
        <div
          ref={mainScrollRef}
          onScroll={(event) => {
            const shouldShow = event.currentTarget.scrollTop > 320;
            setShowBackToTop((current) => (current === shouldShow ? current : shouldShow));
          }}
          className={cn(
            'md:ms-(--sidebar-extension-offset) flex min-h-0 flex-1 touch-pan-y flex-col overflow-x-hidden transition-[margin-inline-start] duration-200 ease-linear [-webkit-overflow-scrolling:touch] motion-reduce:transition-none',
            isNewOrganizationPage ? 'overflow-hidden' : 'overflow-y-auto overscroll-y-auto',
            !isOrganizationSelection && 'pb-20 md:pb-0',
            mainClassName,
          )}
        >
          {children}

          {showFooter && <AppFooter />}
        </div>
      </SidebarInset>
      {!isOrganizationSelection && <AppMobileNav />}
      {isOrganizationRoute && <MarketplaceActivationDialog />}
      {showBackToTop && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={commonT('backToTop')}
          className="border-border bg-background/90 text-muted-foreground hover:bg-muted hover:text-foreground fixed bottom-[calc(env(safe-area-inset-bottom)+5rem)] right-4 z-40 size-10 rounded-full p-0 shadow-md backdrop-blur transition-colors md:bottom-6 md:right-6"
          onClick={() => mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUp className="size-4" aria-hidden="true" />
        </Button>
      )}
    </SidebarProvider>
  );
  // ── Sans palette : rendu direct ──────────────────────────────────
  if (!showCommandMenu) {
    return shell;
  }

  // ── Avec palette : wrapper ───────────────────────────────────────
  return <CommandMenu>{shell}</CommandMenu>;
}

AppShell.displayName = 'AppShell';

function AppMobileNav() {
  const pathname = usePathname();
  const t = useTranslations('navigation');
  const tSidebar = useTranslations('navigation.sidebar');
  const { session } = useAuth();
  const isMeRoute = pathname === mePaths.home || pathname.startsWith(`${mePaths.home}/`);
  const organizationId =
    pathname.match(/^\/o\/([^/]+)/)?.[1] ??
    session?.organizations.find(
      (organization) =>
        organization.kind === 'staff' && organization.id === session.currentOrganizationId,
    )?.id ??
    session?.organizations.find((organization) => organization.kind === 'staff')?.id ??
    null;
  const org = organizationId ? orgPaths(organizationId) : null;
  const isAdminRoute = pathname === adminPaths.home || pathname.startsWith(`${adminPaths.home}/`);
  const countryCode = getAdminCountryCodeFromPathname(pathname);
  const isTaxValidator =
    session?.platformPermissions.has(PERMISSION.PLATFORM_VALIDATE_RULES) ?? false;
  const taxScope = useTaxScope({ enabled: isAdminRoute && isTaxValidator });
  const adminHomePath = isTaxValidator
    ? getTaxScopeBasePath(taxScope.data ? taxScope.data.countryCode : countryCode)
    : countryCode
      ? adminPaths.countryHome(countryCode)
      : adminPaths.home;
  const canManageUsers =
    session?.platformPermissions.has(PERMISSION.PLATFORM_MANAGE_USERS) ?? false;
  const links = isMeRoute
    ? [
        { href: mePaths.home, label: tSidebar('personalSpace'), icon: LayoutDashboard },
        { href: mePaths.profile, label: tSidebar('profile'), icon: UserRound },
        { href: mePaths.sessions, label: tSidebar('sessions'), icon: ShieldCheck },
      ]
    : isAdminRoute
      ? [
          ...(session?.platformPermissions.size
            ? [{ href: adminHomePath, label: t('dashboard'), icon: LayoutDashboard }]
            : []),
          ...(canManageUsers
            ? [
                { href: adminPaths.users, label: t('users'), icon: Receipt },
                { href: adminPaths.organizations, label: t('organizations'), icon: Calculator },
              ]
            : []),
        ]
      : org
        ? [
            { href: org.dashboard, label: t('dashboard'), icon: LayoutDashboard },
            { href: org.accounting, label: t('accounting'), icon: Calculator },
            { href: org.invoices, label: t('invoicing'), icon: Receipt },
          ]
        : [
            {
              href: dashboardPaths.home,
              label: t('organizations'),
              icon: LayoutDashboard,
            },
          ];

  return (
    <nav
      aria-label={t('mobileMenu')}
      className="bg-background/95 border-border fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto flex h-16 max-w-lg items-stretch justify-around px-2">
        {links.map(({ href, label, icon: Icon }) => {
          const isActive = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className="flex flex-1">
              <Link
                href={href}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex w-full flex-col items-center justify-center gap-1 text-[11px] font-medium',
                  isActive ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                <span className="max-w-full truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
