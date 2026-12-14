/**
 * Rôle : **Dashboard d'accueil authentifié** — point d'entrée principal
 * après login.
 *
 * **Sections (dans l'ordre vertical)** :
 *   1. **En-tête** — titre, description et CTA de création.
 *   2. **Contrôles** — recherche, toggle grid/table et actualisation;
 *      le CTA mobile occupe une ligne dédiée sous les contrôles.
 *   3. **Zone de travail** — liste d'organisations et activité récente
 *      côte à côte sur grand écran, empilées sur mobile.
 *   4. **Vitrine Marketplace** — accès guidé aux paramètres d'une
 *      organisation non publiée.
 *   5. **Découverte** — bandeau défilant d'organisations illustratives
 *      fictives, clairement séparées des données réelles du compte.
 *
 * **Empty state** — si `organizations.length === 0`, délègue
 * INTÉGRALEMENT à `<OrganizationEmptyState>` (hero plein écran, pas
 * de chrome). Le dashboard ne rend AUCUN élément de navigation dans
 * ce cas — l'utilisateur a un seul objectif : créer son organisation.
 *
 * **Scrollabilité** — le contenu conserve sa hauteur naturelle afin
 *    que le conteneur scrollable du layout `(app)` puisse défiler.
 *
 * **Recherche client-side** — le `filtered` filtre sur
 *    `displayName + roleCode + kind`. Pour des centaines d'orgs, passer à une
 *    recherche server (`?q=`) serait nécessaire. En V1, le nombre
 *    d'orgs par user est petit (< 20) — le client-side suffit.
 *
 * **Refresh** — invalide la query React Query des organisations.
 *    `isRefreshPending` reflète le fetch effectif et remplace la liste par
 *    des squelettes adaptés à la vue active jusqu'à la fin du fetch.
 *
 * **Source initiale** — le layout authentifié charge déjà les
 *    organisations et leur activité récente dans la session. Le loader
 *    initialise sa query depuis ces données, évitant une seconde requête
 *    à l'arrivée.
 *
 * ⚠️ **Images réelles uniquement** — les cartes utilisent les champs
 *    `coverUrl` et `logoUrl` de l'organisation. Si une image n'est pas
 *    fournie, aucun visuel fictif n'est injecté.
 *
 * ⚠️ **Tailwind v4** — `bg-linear-*` (remplace `bg-gradient-*`),
 *    utilisé dans le bandeau illustratif.
 *
 * ⚠️ **Layout max-width** — `max-w-7xl` centré horizontalement.
 *    Cohérent avec le shell applicatif (sidebar + topbar). Sur très
 *    grand écran, évite les cards étirées à 2000px.
 *
 * ⚠️ **i18n — namespace `organizations.dashboard.*`** — clés :
 *    - `eyebrow`, `subtitle`,
 *    - `searchPlaceholder`, `viewToggleLabel`, `viewGrid`,
 *      `viewTable`, `refreshLabel`,
 *    - `openOrganization`, `searchEmptyTitle`,
 *      `searchEmptyDescription`, `searchClear`,
 *    - `discover.{title,description,sectors.*}` (marquee illustratif),
 *    - `card.*` (labels détaillés des cards),
 *    - `activity.{eyebrow,title,description,actorTypes.*}` (audit timeline).
 *
 * Dépend de :
 *   - `react` (`useEffect`, `useMemo`, `useState`)
 *   - `@tanstack/react-query` (`useQueryClient`, `useIsFetching`)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`Add01Icon`,
 *     `GridViewIcon`, `RefreshIcon`, `Search01Icon`,
 *     `Store01Icon`, `TableIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@/components/common/empty-state` (`EmptyState`)
 *   - `@/features/me/organizations/organization-empty-state`
 *   - `@/features/me/organizations/organization-activity-timeline`
 *   - `@/features/me/organizations/organization-selection-list`
 *   - `@/features/me/organizations/organization-welcome-carousel`
 *   - `@/features/auth/api/api` (`MyOrganization`)
 *   - `@/features/auth/hooks/me` (`useMyOrganizations`)
 *   - `@/features/auth/sessions/api` (`userSessionsApi`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `@/lib/constants/routes` (`dashboardPaths`)
 *   - `@workspace/ui/components/button` (`Button`, `buttonVariants`)
 *   - `@workspace/ui/components/input` (`Input`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/dashboard/page.tsx`
 */

'use client';

import { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { MyOrganizationsControllerListResponse } from '@workspace/contracts';

import {
  Add01Icon,
  GridViewIcon,
  RefreshIcon,
  Search01Icon,
  TableIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { EmptyState } from '@/components/common/empty-state';
import { Spinner } from '@/components/common/loading';
import { FormAlert } from '@/components/form/form-alert';
import { OrganizationActivityTimeline } from '@/features/me/organizations/organization-activity-timeline';
import { OrganizationEmptyState } from '@/features/me/organizations/organization-empty-state';
import { OrganizationSelectionList } from '@/features/me/organizations/organization-selection-list';
import { WELCOME_SLIDES } from '@/features/me/organizations/organization-welcome-carousel';
import type { MyOrganization } from '@/features/auth/api/api';
import { useMyOrganizations } from '@/features/auth/hooks/me';
import { userSessionsApi } from '@/features/auth/sessions/api';
import { Link, useRouter } from '@/i18n/navigation';
import { useAuth } from '@/providers/auth-provider';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { dashboardPaths } from '@/lib/constants/routes';
import { meKeys } from '@/lib/state/query-keys';
import { Button, buttonVariants } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { cn } from '@workspace/ui/lib/utils';
import { toast } from '@workspace/ui/components/toast';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@workspace/ui/components/tooltip';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

type ViewMode = 'grid' | 'table';

interface OrganizationDashboardProps {
  /** Accès organisationnels actifs retournés par l'API. */
  organizations: MyOrganization[];
  /** Événements récents des organisations où l'utilisateur peut consulter l'audit. */
  recentActivity: MyOrganizationsControllerListResponse['recentActivity'];
  /** Affiche un message après une redirection depuis un portail indisponible. */
  portalAccessError: boolean;
}

const LONG_LOAD_NOTICE_DELAY_MS = 8_000;

/**
 * Initialise la query depuis les organisations de la session authentifiée.
 *
 * Le layout parent a déjà chargé cette liste avec `requireSession()`. La
 * réutiliser évite un aller-retour réseau au montage du dashboard.
 *
 * @param props.portalAccessError - Affiche l'alerte si un portail demandé
 *   n'était pas disponible et a redirigé ici.
 * @returns Le listing ou l'état d'attente/reprise si la query est absente.
 */
export function OrganizationDashboardLoader({
  portalAccessError = false,
}: {
  /** Indique que le portail demandé n'est pas disponible pour ce slug. */
  portalAccessError?: boolean;
}) {
  const t = useTranslations('organizations.dashboard');
  const { organizations: sessionOrganizations, session, setSession } = useAuth();
  const currentOrganizationId = session?.currentOrganizationId;
  const [organizationToClear, setOrganizationToClear] = useState<string | null>(
    () => currentOrganizationId ?? null,
  );
  const isClearingOrganization = Boolean(organizationToClear);
  const [longLoad, setLongLoad] = useState(false);
  const query = useMyOrganizations({
    // Le layout authentifié a déjà chargé ces données dans la session.
    // On initialise la query avec elles pour éviter un second appel à l'arrivée.
    initialData: {
      items: sessionOrganizations,
      recentActivity: session?.recentActivity ?? [],
    },
  });
  const isLoading =
    isClearingOrganization || query.isPending || (query.isFetching && query.data === undefined);

  useEffect(() => {
    if (!organizationToClear || !session) return;

    let cancelled = false;
    void userSessionsApi
      .setCurrentOrganization({ organizationId: null })
      .then((updatedSession) => {
        if (!cancelled) {
          setSession({
            ...session,
            currentOrganizationId: updatedSession.organizationId,
          });
          setOrganizationToClear(null);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setOrganizationToClear(null);
          toast.add({
            type: 'error',
            description: getErrorMessage(toApiError(error)),
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [organizationToClear, session, setSession]);

  useEffect(() => {
    if (!isLoading) return;

    const timer = window.setTimeout(() => setLongLoad(true), LONG_LOAD_NOTICE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [isLoading]);

  if (query.data !== undefined) {
    return (
      <OrganizationDashboard
        organizations={query.data.items}
        recentActivity={query.data.recentActivity}
        portalAccessError={portalAccessError}
      />
    );
  }

  if (isLoading) {
    const loadingTitle = isClearingOrganization
      ? t('returningToOrganizations')
      : longLoad
        ? t('longLoading')
        : t('initialLoading');
    const loadingDescription = isClearingOrganization
      ? t('returningToOrganizationsDescription')
      : longLoad
        ? t('retryingConnection')
        : t('initialLoadingDescription');

    return (
      <section
        aria-busy="true"
        aria-live="polite"
        className="flex min-h-[65svh] flex-1 flex-col items-center justify-center gap-5 px-5 py-12 text-center"
      >
        <Spinner size="xl" ariaLabel={loadingTitle} />
        <div className="max-w-md space-y-2">
          <h1 className="text-foreground text-lg font-semibold">{loadingTitle}</h1>
          <p className="text-muted-foreground text-sm leading-relaxed">{loadingDescription}</p>
        </div>
      </section>
    );
  }

  return (
    <section
      role="alert"
      className="flex min-h-[65svh] flex-1 flex-col items-center justify-center gap-5 px-5 py-12 text-center"
    >
      <div className="max-w-md space-y-2">
        <h1 className="text-foreground text-lg font-semibold">{t('loadErrorTitle')}</h1>
        <p className="text-muted-foreground text-sm leading-relaxed">{t('loadErrorDescription')}</p>
        <p className="text-muted-foreground text-xs leading-relaxed">{t('connectionHint')}</p>
      </div>
      <Button
        type="button"
        onClick={() => void query.refetch()}
        disabled={query.isFetching}
        aria-busy={query.isFetching || undefined}
        className="min-w-36"
      >
        {query.isFetching && <Spinner size="sm" />}
        {query.isFetching ? t('retrying') : t('retryLoad')}
      </Button>
    </section>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

export function OrganizationDashboard({
  organizations,
  recentActivity,
  portalAccessError,
}: OrganizationDashboardProps) {
  const t = useTranslations('organizations.dashboard');
  const tRoot = useTranslations('organizations');
  const queryClient = useQueryClient();
  const router = useRouter();

  // ── État local ──────────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const isRefreshPending = useIsFetching({ queryKey: meKeys.organizations() }) > 0;

  const portalErrorAlert = portalAccessError ? (
    <FormAlert
      alert={{
        title: t('portalAccessError.title'),
        description: t('portalAccessError.description'),
      }}
      variant="error"
      onDismiss={() => router.replace(dashboardPaths.home)}
      className="mx-auto w-full max-w-7xl"
    />
  ) : null;

  // ── Filtrage ────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return organizations.filter((org) => {
      if (!query) return true;
      const haystack = `${org.displayName} ${org.roleCode ?? ''} ${org.kind}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [organizations, search]);

  // ── Empty state ─────────────────────────────────────────────────────
  if (organizations.length === 0) {
    return (
      <div className="flex w-full flex-col gap-5 px-5 pt-6 sm:px-8 lg:px-10">
        {portalErrorAlert}
        <OrganizationEmptyState />
      </div>
    );
  }

  // ── Refresh ─────────────────────────────────────────────────────────
  const handleRefresh = () => {
    void queryClient.invalidateQueries({ queryKey: meKeys.organizations() });
  };

  // ── Rendu ───────────────────────────────────────────────────────────
  return (
    <div className="relative flex w-full flex-col">
      {portalErrorAlert}
      <div className="mx-auto flex w-full max-w-7xl flex-col">
        {/* ═══ En-tête ════════════════════════════════════════════ */}
        <header className="flex shrink-0 flex-col gap-5 px-5 pb-6 pt-8 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
          <div className="min-w-0">
            <p className="text-primary text-[10px] font-semibold uppercase tracking-[0.18em]">
              {t('eyebrow')}
            </p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight lg:text-4xl">
              {tRoot('title')}
            </h1>
            <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-relaxed">
              {t('subtitle', { count: organizations.length })}
            </p>
          </div>
          <Link
            href={dashboardPaths.newOrganization}
            className={cn(
              buttonVariants({ variant: 'default', size: 'lg' }),
              'hidden h-11 shrink-0 rounded-sm px-5 shadow-sm sm:inline-flex',
            )}
          >
            <HugeiconsIcon icon={Add01Icon} className="mr-1.5 size-4" aria-hidden />
            {tRoot('createOrganization')}
          </Link>
        </header>

        {/* ═══ Barre de recherche et contrôles ════════════════════ */}
        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 px-5 pb-4 sm:flex sm:px-8 lg:px-10">
          {/* Recherche */}
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <HugeiconsIcon
              icon={Search01Icon}
              className="text-muted-foreground pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('searchPlaceholder')}
              className="border-border focus-visible:border-primary h-9 min-w-0 rounded-none border-0 border-b bg-transparent pl-9 shadow-none focus-visible:ring-0 sm:h-11"
              aria-label={t('searchPlaceholder')}
            />
          </div>

          {/* Toggle view */}
          <div
            className="bg-muted/70 border-border/70 h-10! rounded-sm! inline-flex items-center border p-0.5 backdrop-blur-sm sm:h-9 sm:rounded-xl sm:p-0.5"
            role="tablist"
            aria-label={t('viewToggleLabel')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
              className={cn(
                'h-8! rounded-sm! inline-flex items-center gap-1.5 px-2 text-xs font-medium transition-colors sm:h-7 sm:rounded-lg sm:px-2.5',
                viewMode === 'grid'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <HugeiconsIcon icon={GridViewIcon} className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t('viewGrid')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'table'}
              onClick={() => setViewMode('table')}
              className={cn(
                'h-8! rounded-sm! inline-flex items-center gap-1.5 px-1 text-xs font-medium transition-colors sm:h-7 sm:rounded-lg sm:px-2.5',
                viewMode === 'table'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <HugeiconsIcon icon={TableIcon} className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t('viewTable')}</span>
            </button>
          </div>

          {/* Actualisation après le choix de vue */}
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    onClick={handleRefresh}
                    disabled={isRefreshPending}
                    aria-label={t('refreshLabel')}
                    className="bg-card/75 rounded-sm! size-9 shadow-sm backdrop-blur-sm sm:size-9 sm:rounded-xl"
                  >
                    <HugeiconsIcon
                      icon={RefreshIcon}
                      className={cn('size-4', isRefreshPending && 'animate-spin')}
                      aria-hidden
                    />
                  </Button>
                }
              />
              <TooltipContent>{t('refreshLabel')}</TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {/* Sur mobile, le CTA reste dans le groupe de contrôles. */}
          <Link
            href={dashboardPaths.newOrganization}
            className={cn(
              buttonVariants({ variant: 'default', size: 'lg' }),
              'col-span-3 h-10 w-full shrink-0 justify-center rounded-lg px-4 shadow-sm sm:hidden',
            )}
          >
            <HugeiconsIcon icon={Add01Icon} className="mr-1.5 size-4" aria-hidden />
            {tRoot('createOrganization')}
          </Link>
        </div>

        {/* ═══ Liste + activité récente ═══════════════════════════ */}
        <div className="grid min-w-0 flex-1 gap-8 px-5 pb-6 sm:px-8 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-6 lg:px-10">
          <section aria-label={t('accessEyebrow')} className="min-w-0">
            {isRefreshPending ? (
              <OrganizationSelectionList
                organizations={filtered}
                viewMode={viewMode}
                isRefreshing
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                variant="default"
                title={t('searchEmptyTitle')}
                description={t('searchEmptyDescription', { query: search })}
                action={
                  <Button
                    variant="outline"
                    size="default"
                    onClick={() => setSearch('')}
                    className="h-10 rounded-xl px-4"
                  >
                    {t('searchClear')}
                  </Button>
                }
              />
            ) : (
              <OrganizationSelectionList
                organizations={filtered}
                viewMode={viewMode}
                isRefreshing={false}
              />
            )}
          </section>

          <aside className="min-w-0 lg:pt-1">
            <OrganizationActivityTimeline events={recentActivity} />
          </aside>
        </div>

        <OrganizationDiscoverMarquee />
      </div>
    </div>
  );
}

OrganizationDashboard.displayName = 'OrganizationDashboard';

/**
 * Vitrine animée de cartes fictives, distincte des organisations réelles
 * affichées dans la liste.
 */
function OrganizationDiscoverMarquee() {
  const t = useTranslations('organizations.dashboard.discover');
  const cards = [
    { name: 'Mboa Market', sector: 'commerce', imageIndex: 2 },
    { name: 'Noka Agro', sector: 'agriculture', imageIndex: 0 },
    { name: 'Atelier Ndele', sector: 'services', imageIndex: 1 },
    { name: 'Kivu Logistics', sector: 'logistics', imageIndex: 2 },
    { name: 'Bantu Finance', sector: 'finance', imageIndex: 0 },
  ] as const;

  const renderedCards = [...cards, ...cards];

  return (
    <section
      aria-labelledby="organization-discover-title"
      className="border-border/50 mt-4 overflow-hidden border-t py-7"
    >
      <div className="mx-5 mb-4 sm:mx-8 lg:mx-10">
        <p className="text-primary text-[10px] font-semibold uppercase tracking-[0.16em]">
          {t('eyebrow')}
        </p>
        <h2 id="organization-discover-title" className="mt-1 text-lg font-semibold tracking-tight">
          {t('title')}
        </h2>
        <p className="text-muted-foreground mt-1 text-xs">{t('description')}</p>
      </div>

      <div className="relative">
        <div className="from-background bg-linear-to-r inset-s-0 pointer-events-none absolute inset-y-0 z-10 w-8 to-transparent sm:w-16" />
        <div className="from-background bg-linear-to-l inset-e-0 pointer-events-none absolute inset-y-0 z-10 w-8 to-transparent sm:w-16" />
        <ul className="marquee-track-orgs flex w-max gap-3 px-3" aria-label={t('title')}>
          {renderedCards.map((card, index) => {
            const slide = WELCOME_SLIDES[card.imageIndex]!;
            return (
              <li
                key={`${card.name}-${index}`}
                aria-hidden={index >= cards.length}
                className="border-border/60 bg-card relative h-36 w-60 shrink-0 overflow-hidden rounded-xl border shadow-sm"
              >
                <Image
                  src={slide.image}
                  alt=""
                  fill
                  unoptimized
                  sizes="240px"
                  className="object-cover"
                />
                <div className="bg-linear-to-t absolute inset-0 from-slate-950/85 via-slate-950/15 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <p className="truncate text-sm font-semibold">{card.name}</p>
                  <p className="mt-0.5 text-xs text-white/75">{t(`sectors.${card.sector}`)}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
