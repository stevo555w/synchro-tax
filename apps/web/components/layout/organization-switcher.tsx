/**
 * Rôle : **Sélecteur d'organisation** — style Supabase : déclencheur
 * (logo + nom + plan/kind) qui ouvre un `<DropdownMenu>` groupé par
 * type d'appartenance (Espaces de travail / Espaces clients),
 * chacun listant les orgs accessibles avec avatar + nom + slug +
 * badge kind + checkmark « active ». Une recherche filtre les espaces;
 * le menu termine par les liens « Toutes les organisations » et
 * « Créer une organisation ».
 *
 * **Usage dans la sidebar** — le sélecteur reste dans l'en-tête
 * vertical de la sidebar. Le menu s'ouvre à droite sur desktop et
 * sous le déclencheur dans le Sheet mobile.
 *
 * **2 variants visuels** (`variant`) :
 *
 *   1. **`variant="default"`** — trigger avec avatar + nom + kind
 *      badge + chevron (Supabase `OrgSwitcher` style). Largeur
 *      automatique.
 *
 *   2. **`variant="minimal"`** — trigger avec avatar seul (densité
 *      max). Tooltip natif (`title`) porte le nom.
 *
 * **Groupes de navigation** (basés sur `MyOrganizationItemDto.kind`) :
 *
 *   - **`staff`** → « Espaces de travail » — `/o/:id/dashboard`.
 *   - **`customer` / `supplier`** → « Espaces clients » — `/o/:id/dashboard`
 *     pour l'instant (`/portal/:slug` prévu, voir
 *     `getOrgHref` prop pour personnaliser).
 *
 * ⚠️ **Détection « org active »** — pas de `session.currentOrganizationId`
 *    dans le contrat actuel. Le composant détecte l'org active depuis
 *    `usePathname()` : si le pathname matche `/o/:orgId/...`, cette
 *    org est marquée `active` (checkmark). Si aucun match (page
 *    `/me/*`, `/admin/*`, `/marketplace`…), aucune org n'est
 *    active (aucun checkmark).
 *
 * ⚠️ **Avatars — fallback initials** — `MyOrganizationItemDto` ne
 *    porte PAS de `logoUrl` dans le contrat actuel. Le composant
 *    utilise :
 *      1. `getLogoUrl?.(org)` si fourni (le caller branche le
 *         vrai `PublicOrganizationLookup.logoUrl` quand il l'a
 *         fetché) ;
 *      2. `(org as { logoUrl?: string | null }).logoUrl` en
 *         auto-détection (si le DTO est étendu un jour) ;
 *      3. `AvatarFallback` avec les 2 premières initiales du
 *         `displayName` sur fond `bg-sidebar-primary`.
 *
 * ⚠️ **Trigger** — le sélecteur conserve un fond neutre; le logo est
 *    affiché dans l'avatar, sans image de couverture ni gradient derrière.
 *
 * ⚠️ **Navigation (`href`)** — par défaut, chaque item navigue
 *    vers `/o/:id/dashboard` (staff et customer/supplier — un
 *    `/portal/:slug` est prévu mais pas encore construit). Le
 *    caller peut surcharger via `getOrgHref?.(org)`.
 *
 * ⚠️ **`onOrgSelect` optionnel** — si fourni, appelé AVANT la
 *    navigation. Utile pour tracker (`posthog.capture`) ou fermer
 *    un Sheet parent.
 *
 * ⚠️ **Recherche** — filtre les organisations par nom ou slug, sans
 *    requête réseau. Le champ conserve le menu ouvert et utilise un
 *    soulignement discret inspiré de la palette de commandes.
 *
 * ⚠️ **« Toutes les organisations »** — lien vers le dashboard de
 *    sélection, avant l'action de création.
 *
 * ⚠️ **Changement d'espace** — affiche la progression partagée avec
 *    la liste des organisations, puis la conserve jusqu'au changement
 *    de route. En cas d'échec de mise à jour de session, l'overlay est
 *    retiré et une notification explicite est affichée.
 *
 * ⚠️ **« Créer une organisation »** — lien vers
 *    `/dashboard/new`. Visible uniquement si
 *    `showCreateButton` (défaut `true`). Positionné sous un
 *    séparateur, style discret (`text-muted-foreground`).
 *
 * ⚠️ **Types contrats** — `MyOrganizationItemDto` de
 *    `@guc/contracts` (`{ id, slug, displayName, kind, ... }`).
 *    Aucun type dupliqué.
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`, `usePathname`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `@workspace/contracts` (`MyOrganizationItemDto`,
 *     `MyOrganizationItemDtoKind`)
 *   - `@workspace/ui/components/avatar` (`Avatar`, `AvatarFallback`,
 *     `AvatarImage`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/dropdown-menu` (`DropdownMenu`,
 *     `DropdownMenuContent`, `DropdownMenuGroup`, `DropdownMenuItem`,
 *     `DropdownMenuLabel`, `DropdownMenuSeparator`,
 *     `DropdownMenuTrigger`)
 *   - `@hugeicons/core-free-icons` (`PlusSignIcon`, `Building03Icon`,
 *     `UserGroupIcon`, `Search01Icon`,
 *     `CheckmarkIcon`, `Store01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `lucide-react` (`ChevronsUpDown`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `features/me/organizations/organization-switch-progress`
 *     (`OrganizationSwitchProgress`)
 *
 * Utilisé par :
 *   - `components/layout/app-sidebar.tsx` (en-tête vertical)
 *
 * Migrations d'origine :
 *   - `0024_organization_marketplace` (`v_public_organizations`)
 *   - `0003_organizations_access` (memberships)
 */

'use client';

import { useEffect, useMemo, useRef, useState, useTransition, type MouseEvent } from 'react';
import { useTranslations } from 'next-intl';

import type { MyOrganizationItemDto, MyOrganizationItemDtoKind } from '@workspace/contracts';

import {
  Building03Icon,
  CheckIcon,
  PlusSignIcon,
  Search01Icon,
  Store01Icon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { ChevronsUpDown } from 'lucide-react';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/providers/auth-provider';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { userSessionsApi } from '@/features/auth/sessions/api';
import { organizationPath } from '@/lib/utils/organization-path';
import { dashboardPaths } from '@/lib/constants/routes';
import { Spinner } from '@/components/common/loading';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { buttonVariants } from '@workspace/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@workspace/ui/components/dropdown-menu';
import { cn } from '@workspace/ui/lib/utils';
import { useIsMobile } from '@/hooks/use-media-query';
import { toast } from '@workspace/ui/components/toast';
import {
  OrganizationSwitchProgress,
  type OrganizationSwitchStage,
} from '@/features/me/organizations/organization-switch-progress';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du trigger.
 */
export type OrgSwitcherVariant = 'default' | 'minimal';

/**
 * Props du `<OrganizationSwitcher>`.
 */
export interface OrganizationSwitcherProps {
  /**
   * Variante visuelle (défaut `'default'`).
   */
  variant?: OrgSwitcherVariant;

  /**
   * Callback avant navigation — utile pour tracker ou fermer un
   * Sheet. N'affecte PAS la navigation (qui passe par `<Link>`).
   */
  onOrgSelect?: (org: MyOrganizationItemDto) => void;

  /**
   * Mapper optionnel `org → logoUrl`. Si fourni, utilisé pour
   * `<AvatarImage>`. Fallback : auto-détection sur
   * `(org as { logoUrl?: string | null }).logoUrl`, sinon initials.
   */
  getLogoUrl?: (org: MyOrganizationItemDto) => string | null;

  /**
   * Mapper optionnel `org → href`. Par défaut
   * `/o/:id/dashboard`. Utile pour router les orgs customer vers
   * `/portal/:slug` quand cette route existera.
   */
  getOrgHref?: (org: MyOrganizationItemDto) => string;

  /**
   * Afficher l'item « Créer une organisation » (défaut `true`).
   */
  showCreateButton?: boolean;

  /**
   * Classe CSS additionnelle sur le trigger.
   */
  className?: string;

  /**
   * Classe CSS additionnelle sur le `<DropdownMenuContent>`.
   */
  contentClassName?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Libellés par `kind`.
 */
const KIND_LABEL: Record<MyOrganizationItemDtoKind, string> = {
  staff: 'Espace de travail',
  customer: 'Espace client',
  supplier: 'Espace fournisseur',
};

const ORGANIZATION_KIND_LABEL_KEY = {
  individual: 'organizationKinds.individual',
  legal_entity: 'organizationKinds.legal_entity',
} as const;

/**
 * Icône Hugeicons par `kind`, rendue par `HugeiconsIcon` dans le trigger.
 */
const KIND_ICON = {
  staff: Building03Icon,
  customer: UserGroupIcon,
  supplier: Store01Icon,
} as const;

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Initiales depuis `displayName` (2 chars max).
 */
function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/**
 * Extrait l'orgId courant depuis le pathname (si `/o/:orgId/...`).
 */
function extractOrgIdFromPathname(pathname: string): string | null {
  const match = pathname.match(/^\/o\/([^/]+)/);
  return match ? match[1]! : null;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sélecteur d'organisation — style Supabase.
 *
 * @example En-tête de sidebar (dans <SidebarMenu>)
 *   ```tsx
 *   <SidebarMenu>
 *     <SidebarMenuItem>
 *       <OrganizationSwitcher />
 *     </SidebarMenuItem>
 *   </SidebarMenu>
 *   ```
 */
export function OrganizationSwitcher({
  variant = 'default',
  onOrgSelect,
  getLogoUrl,
  getOrgHref,
  showCreateButton = true,
  className,
  contentClassName,
}: OrganizationSwitcherProps) {
  const { session, setSession } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations('organizations');
  const isMinimal = variant === 'minimal';
  const [searchQuery, setSearchQuery] = useState('');

  // ── Détection mobile (sidebar uniquement) ────────────────────────
  const isMobile = useIsMobile();

  // ── Orgs depuis la session ───────────────────────────────────────
  const orgs = useMemo(() => session?.organizations ?? [], [session?.organizations]);

  const portalOrganizationId = pathname.startsWith('/portal/')
    ? orgs.find((organization) => organization.slug === pathname.split('/')[2])?.id
    : undefined;
  const currentOrgId =
    extractOrgIdFromPathname(pathname) ??
    portalOrganizationId ??
    session?.currentOrganizationId ??
    undefined;
  const [savingOrganizationId, setSavingOrganizationId] = useState<string | null>(null);
  const [switchStage, setSwitchStage] = useState<OrganizationSwitchStage>('preparing');
  const [switchingOrganizationName, setSwitchingOrganizationName] = useState<string | null>(null);
  const [isNavigationPending, startNavigation] = useTransition();
  const navigationOrigin = useRef<string | null>(null);

  useEffect(() => {
    if (
      savingOrganizationId !== null &&
      navigationOrigin.current !== null &&
      pathname !== navigationOrigin.current &&
      !isNavigationPending
    ) {
      navigationOrigin.current = null;
      setSavingOrganizationId(null);
      setSwitchingOrganizationName(null);
    }
  }, [isNavigationPending, pathname, savingOrganizationId]);

  // ── Groupes par kind ─────────────────────────────────────────────
  const { staffOrgs, clientOrgs, activeOrg } = useMemo(() => {
    const staff: MyOrganizationItemDto[] = [];
    const client: MyOrganizationItemDto[] = [];
    let active: MyOrganizationItemDto | undefined;

    for (const org of orgs) {
      if (org.kind === 'staff') staff.push(org);
      else client.push(org);
      if (currentOrgId && org.id === currentOrgId && (!active || org.kind === 'staff')) {
        active = org;
      }
    }
    return { staffOrgs: staff, clientOrgs: client, activeOrg: active };
  }, [orgs, currentOrgId]);
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const matchesSearch = (organization: MyOrganizationItemDto) =>
    !normalizedSearch ||
    organization.displayName.toLocaleLowerCase().includes(normalizedSearch) ||
    organization.slug?.toLocaleLowerCase().includes(normalizedSearch) === true ||
    (organization.kind === 'staff' &&
      t(ORGANIZATION_KIND_LABEL_KEY[organization.organizationKind])
        .toLocaleLowerCase()
        .includes(normalizedSearch));
  const filteredStaffOrgs = staffOrgs.filter(matchesSearch);
  const filteredClientOrgs = clientOrgs.filter(matchesSearch);
  const individualStaffOrgs = filteredStaffOrgs.filter(
    (organization) => organization.organizationKind === 'individual',
  );
  const businessStaffOrgs = filteredStaffOrgs.filter(
    (organization) => organization.organizationKind === 'legal_entity',
  );

  // ── Résolution logoUrl (prop > auto-detect > null) ────────────────
  const resolveLogoUrl = (org: MyOrganizationItemDto): string | null => {
    if (getLogoUrl) return getLogoUrl(org);
    const maybe = org as { logoUrl?: string | null };
    return maybe.logoUrl ?? null;
  };
  // ── Résolution href ──────────────────────────────────────────────
  const resolveHref = (org: MyOrganizationItemDto): string =>
    getOrgHref ? getOrgHref(org) : organizationPath(org);

  const selectOrganization = async (
    event: MouseEvent<HTMLAnchorElement>,
    organization: MyOrganizationItemDto,
  ) => {
    event.preventDefault();
    if (savingOrganizationId) return;

    const destination = resolveHref(organization);
    if (destination === pathname && session?.currentOrganizationId === organization.id) return;

    navigationOrigin.current = pathname;
    setSavingOrganizationId(organization.id);
    setSwitchingOrganizationName(organization.displayName);
    setSwitchStage('preparing');
    try {
      setSwitchStage('session');
      const updatedSession = await userSessionsApi.setCurrentOrganization({
        organizationId: organization.id,
      });
      onOrgSelect?.(organization);
      setSwitchStage('opening');
      startNavigation(() => {
        if (session) {
          setSession({ ...session, currentOrganizationId: updatedSession.organizationId });
        }
        if (destination === pathname) {
          router.refresh();
          navigationOrigin.current = null;
          setSavingOrganizationId(null);
          setSwitchingOrganizationName(null);
        } else {
          router.push(destination);
        }
      });
    } catch (error) {
      navigationOrigin.current = null;
      setSavingOrganizationId(null);
      setSwitchingOrganizationName(null);
      toast.add({
        type: 'error',
        description: getErrorMessage(toApiError(error)),
      });
    }
  };

  const selectAllOrganizations = async (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (savingOrganizationId) return;

    navigationOrigin.current = pathname;
    setSavingOrganizationId('all');
    setSwitchingOrganizationName(null);
    try {
      const updatedSession = await userSessionsApi.setCurrentOrganization({
        organizationId: null,
      });
      if (session) {
        setSession({ ...session, currentOrganizationId: updatedSession.organizationId });
      }
      router.push(dashboardPaths.home);
      if (navigationOrigin.current === dashboardPaths.home) {
        navigationOrigin.current = null;
        setSavingOrganizationId(null);
      }
    } catch (error) {
      navigationOrigin.current = null;
      setSavingOrganizationId(null);
      setSwitchingOrganizationName(null);
      toast.add({
        type: 'error',
        description: getErrorMessage(toApiError(error)),
      });
    }
  };

  // ── Fallback si aucune org ──────────────────────────────────────
  if (orgs.length === 0) {
    return (
      <div className="grid gap-2">
        <Link
          href={dashboardPaths.newOrganization}
          className={buttonVariants({
            variant: 'outline',
            className: cn('h-10 w-full justify-start gap-2 text-sm', className),
          })}
        >
          <HugeiconsIcon icon={PlusSignIcon} className="size-4" aria-hidden />
          {t.has('createOrganization') ? t('createOrganization') : 'Créer une organisation'}
        </Link>
        <Link
          href={dashboardPaths.newLegalEntityOrganization}
          className={buttonVariants({
            variant: 'outline',
            className: cn('h-10 w-full justify-start gap-2 text-sm', className),
          })}
        >
          <HugeiconsIcon icon={PlusSignIcon} className="size-4" aria-hidden />
          {t.has('createBusinessOrganization')
            ? t('createBusinessOrganization')
            : 'Créer une entreprise'}
        </Link>
      </div>
    );
  }

  // ── Trigger ─────────────────────────────────────────────────────
  const triggerInner = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <Avatar className={cn('shrink-0', isMinimal ? 'size-6' : 'size-8')}>
          {activeOrg && resolveLogoUrl(activeOrg) ? (
            <AvatarImage src={resolveLogoUrl(activeOrg)!} alt={activeOrg.displayName} />
          ) : (
            <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground text-xs font-bold">
              {getInitials(activeOrg?.displayName ?? t('allOrganizations'))}
            </AvatarFallback>
          )}
        </Avatar>
        {!isMinimal && (
          <span className="grid min-w-0 flex-1 text-left leading-tight">
            <span className="truncate text-sm font-semibold">
              {activeOrg?.displayName ?? t('allOrganizations')}
            </span>
            {activeOrg && (
              <span className="text-muted-foreground truncate text-xs">
                <HugeiconsIcon
                  icon={KIND_ICON[activeOrg.kind]}
                  className="me-1 inline size-3.5 align-[-2px]"
                  aria-hidden="true"
                />
                {activeOrg.kind === 'staff'
                  ? t(ORGANIZATION_KIND_LABEL_KEY[activeOrg.organizationKind])
                  : KIND_LABEL[activeOrg.kind]}
              </span>
            )}
          </span>
        )}
        {!isMinimal && (
          <ChevronsUpDown className="text-muted-foreground ml-auto size-4 shrink-0" aria-hidden />
        )}
      </span>
    </>
  );

  // ── Trigger selon contexte ─────────────────────────────────────
  const triggerClassName = buttonVariants({
    variant: 'ghost',
    className: cn(
      'data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground',
      isMinimal
        ? 'h-14 w-full justify-center rounded-none p-0 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:rounded-md! group-data-[collapsible=icon]:p-1!'
        : 'h-14 w-full justify-start gap-2 rounded-none',
      className,
    ),
  });

  // ══════════════════════════════════════════════════════════════════
  // RENDER ITEM
  // ══════════════════════════════════════════════════════════════════
  const renderOrg = (org: MyOrganizationItemDto) => {
    const isActive = org.id === currentOrgId;
    const logoUrl = resolveLogoUrl(org);
    return (
      <DropdownMenuItem
        key={`${org.id}-${org.kind}`}
        disabled={savingOrganizationId !== null}
        render={
          <Link href={resolveHref(org)} onClick={(event) => void selectOrganization(event, org)} />
        }
        className="gap-2 p-2 text-sm"
      >
        <Avatar className="size-8">
          {logoUrl ? (
            <AvatarImage src={logoUrl} alt={org.displayName} />
          ) : (
            <AvatarFallback className="bg-secondary text-secondary-foreground text-xs font-bold">
              {getInitials(org.displayName)}
            </AvatarFallback>
          )}
        </Avatar>
        <div className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate text-sm font-medium">{org.displayName}</span>
          <span className="text-muted-foreground truncate text-xs">
            {org.kind === 'staff' ? t(ORGANIZATION_KIND_LABEL_KEY[org.organizationKind]) : org.slug}
          </span>
        </div>
        {isActive && (
          <HugeiconsIcon icon={CheckIcon} className="text-primary size-4 shrink-0" aria-hidden />
        )}
      </DropdownMenuItem>
    );
  };

  // ══════════════════════════════════════════════════════════════════
  // RENDU FINAL
  // ══════════════════════════════════════════════════════════════════
  return (
    <>
      {savingOrganizationId !== null && savingOrganizationId !== 'all' && (
        <OrganizationSwitchProgress
          stage={switchStage}
          overlay
          organizationName={switchingOrganizationName ?? undefined}
        />
      )}
      {savingOrganizationId === 'all' && (
        <div className="bg-background/95 dark:bg-background/90 z-100 fixed inset-0 flex items-center justify-center p-4 backdrop-blur-sm">
          <div aria-busy="true" className="flex items-center gap-4 rounded-xl p-5">
            <Spinner size="md" ariaLabel={t('switchProgress.leavingTitle')} />
            <div className="space-y-1">
              <p className="text-sm font-semibold">{t('switchProgress.leavingTitle')}</p>
              <p className="text-muted-foreground text-sm">
                {t('switchProgress.leavingDescription')}
              </p>
            </div>
          </div>
        </div>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          type="button"
          className={triggerClassName}
          title={isMinimal ? (activeOrg?.displayName ?? t('allOrganizations')) : undefined}
          aria-label={
            isMinimal
              ? `Organisation : ${activeOrg?.displayName ?? t('allOrganizations')}`
              : undefined
          }
        >
          {triggerInner}
        </DropdownMenuTrigger>

        <DropdownMenuContent
          side={isMobile ? 'bottom' : 'right'}
          align="start"
          sideOffset={6}
          className={cn('w-[min(18rem,calc(100vw-2rem))] rounded-lg p-1.5', contentClassName)}
        >
          <div
            className="relative mx-1 my-1"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <HugeiconsIcon
              icon={Search01Icon}
              className="text-muted-foreground absolute left-0.5 top-1/2 size-4 -translate-y-1/2"
              aria-hidden
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.currentTarget.value)}
              onClick={(event) => event.stopPropagation()}
              aria-label={t('searchSwitcher')}
              placeholder={t('searchSwitcher')}
              className="border-border/70 placeholder:text-muted-foreground focus:border-primary h-9 w-full rounded-none border-0 border-b bg-transparent pl-7 pr-1 text-sm outline-none transition-colors focus-visible:ring-0"
            />
          </div>

          {/* ── Groupe : Espaces de travail (staff) ──────────────── */}
          {filteredStaffOrgs.length > 0 && (
            <>
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-muted-foreground text-[11px] uppercase tracking-wider">
                  {t.has('workspaces') ? t('workspaces') : 'Espaces de travail'}
                </DropdownMenuLabel>
                {individualStaffOrgs.length > 0 && (
                  <>
                    <DropdownMenuLabel className="text-muted-foreground flex items-center justify-between py-1 text-[10px] font-normal normal-case tracking-normal">
                      <span>{t(ORGANIZATION_KIND_LABEL_KEY.individual)}</span>
                      <span>{individualStaffOrgs.length}</span>
                    </DropdownMenuLabel>
                    {individualStaffOrgs.map(renderOrg)}
                  </>
                )}
                {businessStaffOrgs.length > 0 && (
                  <>
                    {individualStaffOrgs.length > 0 && <DropdownMenuSeparator className="my-1" />}
                    <DropdownMenuLabel className="text-muted-foreground flex items-center justify-between py-1 text-[10px] font-normal normal-case tracking-normal">
                      <span>{t(ORGANIZATION_KIND_LABEL_KEY.legal_entity)}</span>
                      <span>{businessStaffOrgs.length}</span>
                    </DropdownMenuLabel>
                    {businessStaffOrgs.map(renderOrg)}
                  </>
                )}
              </DropdownMenuGroup>
            </>
          )}

          {/* ── Groupe : Espaces clients (customer/supplier) ─────── */}
          {filteredClientOrgs.length > 0 && (
            <>
              {filteredStaffOrgs.length > 0 && <DropdownMenuSeparator className="my-2" />}
              <DropdownMenuGroup>
                <DropdownMenuLabel className="text-muted-foreground text-[11px] uppercase tracking-wider">
                  {t.has('clientSpaces') ? t('clientSpaces') : 'Espaces clients'}
                </DropdownMenuLabel>
                {filteredClientOrgs.map(renderOrg)}
              </DropdownMenuGroup>
            </>
          )}

          {filteredStaffOrgs.length === 0 && filteredClientOrgs.length === 0 && (
            <p className="text-muted-foreground px-2 py-3 text-center text-xs">{t('empty')}</p>
          )}

          <DropdownMenuSeparator className="my-1.5" />
          <DropdownMenuItem
            disabled={savingOrganizationId !== null}
            render={<Link href={dashboardPaths.home} onClick={selectAllOrganizations} />}
            className="text-muted-foreground gap-2 px-2 py-2 text-xs"
          >
            <HugeiconsIcon icon={Building03Icon} className="size-4" aria-hidden />
            <span>{t('allOrganizations')}</span>
            {!currentOrgId && (
              <HugeiconsIcon icon={CheckIcon} className="text-primary ms-auto size-4" aria-hidden />
            )}
          </DropdownMenuItem>

          {/* ── Créer une organisation ───────────────────────────── */}
          {showCreateButton && (
            <>
              <DropdownMenuSeparator className="my-1.5" />
              <DropdownMenuItem
                render={<Link href={dashboardPaths.newOrganization} />}
                className="text-muted-foreground gap-2 px-2 py-2 text-xs"
              >
                <div className="border-border flex size-6 items-center justify-center rounded-md border border-dashed">
                  <HugeiconsIcon icon={PlusSignIcon} className="size-3.5" aria-hidden />
                </div>
                <span>
                  {t.has('createOrganization') ? t('createOrganization') : 'Créer une organisation'}
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                render={<Link href={dashboardPaths.newLegalEntityOrganization} />}
                className="text-muted-foreground gap-2 px-2 py-2 text-xs"
              >
                <div className="border-border flex size-6 items-center justify-center rounded-md border border-dashed">
                  <HugeiconsIcon icon={PlusSignIcon} className="size-3.5" aria-hidden />
                </div>
                <span>
                  {t.has('createBusinessOrganization')
                    ? t('createBusinessOrganization')
                    : 'Créer une entreprise'}
                </span>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

OrganizationSwitcher.displayName = 'OrganizationSwitcher';
