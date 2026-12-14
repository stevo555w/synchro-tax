'use client';

/**
 * @module features/accounting/account-plans/list
 *
 * @description **Liste unifiée des plans comptables** — vue éditoriale
 * réutilisable qui combine :
 *
 *   - **Vue cartes** (`<AccountPlanCard>` grille responsive).
 *   - **Vue table** (`<AccountPlansTable>` filtrable + paginée).
 *   - **Recherche debouncée** (350 ms).
 *   - **Filtre statut** (platform uniquement).
 *   - **Actions** (créer / refresh / sélectionner).
 *
 * **Tri-portée** — la liste s'adapte aux 3 scopes :
 *
 *   - **`platform`** — admin plateforme gère le catalogue global
 *     (`useAccountPlans`). Cards avec source visible, filtre statut,
 *     bouton « Créer ».
 *   - **`organization`** — org admin sélectionne son plan
 *     (`useAvailableAccountPlans`). Cards sans source, badge « Courant »
 *     sur le plan sélectionné, action `onSelect`.
 *   - **`selectable`** — flow d'onboarding pour choisir le plan d'une
 *     nouvelle organisation (`useSelectableAccountPlans`). Cards sans
 *     source, sélection locale stockée via `onSelect`.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS CLÉS
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Un seul `useState(query)`** — les filtres sont partagés entre la
 *    vue cartes et la vue table (le switch préserve `q` + `status`).
 *
 * ⚠️ **`useInfiniteQuery` pour `selectable`** — le hook
 *    `useSelectableAccountPlans` retourne des pages infinies. La liste
 *    aplatit `data.pages.flatMap(p => p.items)` et passe
 *    `nextCursor = lastPage?.nextCursor` à la table.
 *
 * ⚠️ **Pagination curseur** — la vue cartes n'affiche pas de pagination
 *    (elle affiche `limit=50` en une fois). Pour la vue table, la
 *    pagination keyset standard s'applique. Compromis : les cartes sont
 *    limitées à 50, la table offre la navigation complète.
 *
 * ⚠️ **`selectedPlanId`** — passé depuis le parent :
 *    - platform → `null` (pas de notion de courant) ;
 *    - organization → `useOrganizationAccountPlan().data?.accountPlan?.id` ;
 *    - selectable → state local du formulaire onboarding.
 *
 * ⚠️ **Écriture organisationnelle** — l'action initiale de sélection n'est
 *    rendue qu'aux utilisateurs qui possèdent `accounting.write` dans
 *    l'organisation active et tant qu'aucun plan n'est déjà affecté.
 *
 * ⚠️ **Bouton « Créer »** — platform uniquement. En org/selectable, on
 *    sélectionne un plan existant (pas de création).
 *
 * ⚠️ **Badges header — dynamiques** — count courant, scopeKind (platform),
 *    status (platform), kind (platform). Réutilise le pattern admin
 *    existant.
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`useState`, `useMemo`, `useCallback`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@tanstack/react-query` (`keepPreviousData`)
 *   - `@hugeicons/core-free-icons` (`Add01Icon`, `Calendar03Icon`,
 *     `FileValidationIcon`, `Image01Icon`, `Menu01Icon`,
 *     `RefreshIcon`, `Search01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`AccountPlanResponse`)
 *   - `@workspace/ui/components/{button,input,select}`
 *   - `@/components/common/{empty-state,error-state,loading,skeleton}`
 *   - `@/components/layout/page-header` (`PageHeader`)
 *   - `@/components/tables/data-table` (via `<AccountPlansTable>`)
 *   - `@/features/reference/hooks` (`useEnabledCountries`)
 *   - `@/i18n/navigation` (`useRouter`)
 *   - `@/hooks/use-debounce`
 *   - `@/lib/constants/routes` (`adminPaths`, `setOverlayTarget`)
 *   - `@/lib/constants/permissions` (`PERMISSION`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `./card` (`AccountPlanCard`)
 *   - `./table/table` (`AccountPlansTable`)
 *   - `./table/types` (`AccountPlanRow`, `AccountPlanScope`,
 *     `AccountPlansTableQuery`, `isAccountPlanStatus`)
 *   - `@/features/accounting/hooks`
 *     (`useAccountPlans`, `useAvailableAccountPlans`,
 *      `useSelectableAccountPlans`,
 *      `useOrganizationAccountPlan`,
 *      `useSelectOrganizationAccountPlan`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/accounting/plans/page.tsx`
 *   - `app/[locale]/(app)/o/[organizationId]/accounting/plans/page.tsx`
 *   - `app/[locale]/(app)/onboarding/plan/page.tsx`
 *
 * ════════════════════════════════════════════════════════════════════════
 * CLÉS I18N (namespace `admin.reference.accountPlans`)
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - `page.{eyebrow,title,description,globalBadge,organizationBadge,
 *            organizationEyebrow,organizationTitle,organizationDescription,
 *            currentPageCount,viewMode,loading}`
 *   - `filters.{status,allStatuses}`
 *   - `statuses.{draft,validated,retired}`
 *   - `actions.{create,refresh,refreshing,retry}`
 *   - `table.{searchPlaceholder,emptyTitle,emptyDescription,
 *           emptySearchTitle,emptySearchDescription}`
 *
 * Migrations d'origine :
 *   - `0005_ledger` (account_plans)
 *   - `0034_account_plan_validation`
 */

import { useCallback, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { keepPreviousData } from '@tanstack/react-query';

import {
  Add01Icon,
  Cancel01Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  FileValidationIcon,
  Globe02Icon,
  Image01Icon,
  Menu01Icon,
  RefreshIcon,
  Search01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { AccountPlanResponse } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Skeleton } from '@/components/common/skeleton';
import { PageHeader } from '@/components/layout/page-header';
import { DataTableFacetedFilter } from '@/components/tables/data-table-faceted-filter';
import { useDebounce } from '@/hooks/use-debounce';
import { useRouter } from '@/i18n/navigation';
import { useEnabledCountries } from '@/features/reference/hooks';
import { adminPaths, setOverlayTarget } from '@/lib/constants/routes';
import type { Locale } from '@/i18n/routing';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

import {
  useAccountPlans,
  useAvailableAccountPlans,
  useOrganizationAccountPlan,
  useSelectableAccountPlans,
  useSelectOrganizationAccountPlan,
} from '@/features/accounting/hooks';

import { AccountPlanCard } from './card';
import { AccountPlansTable } from './table/table';
import {
  type AccountPlansTableQuery,
  type AccountPlanRow,
  type AccountPlanScope,
  isAccountPlanStatus,
} from './table/types';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

type ViewMode = 'cards' | 'table';

export interface AccountPlansListProps {
  /**
   * Portée de la vue.
   *
   * - `platform` → catalogue système (admin plateforme).
   * - `organization` → plans disponibles pour l'org courante.
   * - `selectable` → plans validés pour l'onboarding (nécessite
   *   `countryCode`).
   */
  scope: AccountPlanScope;

  /**
   * Code pays de la future organisation (**requis** en scope
   * `selectable`, ignoré ailleurs).
   */
  countryCode?: string;

  /**
   * UUID du plan actuellement sélectionné (org/selectable).
   * Ignoré en scope `platform`.
   */
  selectedPlanId?: string | null;

  /**
   * Callback appelé après sélection d'un plan (scope
   * `organization`/`selectable` uniquement).
   *
   * ⚠️ En scope `organization`, le hook `useSelectOrganizationAccountPlan`
   *    est invoqué directement. En scope `selectable`, le callback est
   *    fourni par le parent (state local du formulaire onboarding).
   */
  onSelectPlan?: (plan: AccountPlanResponse) => void | Promise<void>;

  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Liste unifiée des plans comptables (cards + table).
 *
 * @param props Voir `AccountPlansListProps`.
 */
export function AccountPlansList({
  scope,
  countryCode,
  selectedPlanId = null,
  onSelectPlan,
  className,
}: AccountPlansListProps): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');
  const tablesT = useTranslations('tables');
  const router = useRouter();
  const locale = useLocale() as Locale;
  const { session } = useAuth();
  const organizationPermissions = session?.currentOrganizationId
    ? (session.organizationPermissions[session.currentOrganizationId] ?? [])
    : [];
  const hasOrganizationWritePermission = organizationPermissions.includes(
    PERMISSION.ACCOUNTING_WRITE,
  );

  const [query, setQuery] = useState<AccountPlansTableQuery>({ limit: 50 });
  const [view, setView] = useState<ViewMode>('cards');
  const [cardsSearch, setCardsSearch] = useState('');
  const [selectionCallbackError, setSelectionCallbackError] = useState<unknown>(null);
  const debouncedCardsSearch = useDebounce(cardsSearch, 350);

  // ═══════════════════════════════════════════════════════════════════
  // QUERY EFFECTIVE (view + debounce)
  // ═══════════════════════════════════════════════════════════════════
  const effectiveQuery = useMemo<AccountPlansTableQuery>(
    () =>
      view === 'cards'
        ? {
            ...query,
            q: debouncedCardsSearch || undefined,
            cursor: undefined,
          }
        : query,
    [query, view, debouncedCardsSearch],
  );

  // ═══════════════════════════════════════════════════════════════════
  // HOOKS (dispatch par scope, appelés inconditionnellement)
  // ═══════════════════════════════════════════════════════════════════
  const platformList = useAccountPlans(effectiveQuery, {
    enabled: scope === 'platform',
    placeholderData: keepPreviousData,
  });
  const orgList = useAvailableAccountPlans(effectiveQuery, {
    enabled: scope === 'organization',
    placeholderData: keepPreviousData,
  });
  const selectableList = useSelectableAccountPlans(
    countryCode ?? '',
    scope === 'selectable' && Boolean(countryCode),
  );

  // Query org courante (pour lire le plan actuel)
  const currentOrgPlan = useOrganizationAccountPlan({
    enabled: scope === 'organization',
  });
  const resolvedSelectedPlanId =
    selectedPlanId ??
    (scope === 'organization' ? (currentOrgPlan.data?.accountPlan?.id ?? null) : null);
  const canSelectPlan =
    scope === 'selectable' ||
    (scope === 'organization' &&
      hasOrganizationWritePermission &&
      !currentOrgPlan.isPending &&
      !currentOrgPlan.error &&
      !resolvedSelectedPlanId);

  const selectMutation = useSelectOrganizationAccountPlan();

  // ═══════════════════════════════════════════════════════════════════
  // APLATISSEMENT (selectable → infinite query)
  // ═══════════════════════════════════════════════════════════════════
  const rows = useMemo<AccountPlanRow[]>(() => {
    if (scope === 'selectable') {
      return selectableList.data?.pages.flatMap((p) => p.items) ?? [];
    }
    if (scope === 'organization') {
      return orgList.data?.items ?? [];
    }
    return platformList.data?.items ?? [];
  }, [scope, selectableList.data, orgList.data, platformList.data]);

  const nextCursor = useMemo<string | null>(() => {
    if (scope === 'selectable') {
      const pages = selectableList.data?.pages ?? [];
      return pages[pages.length - 1]?.nextCursor ?? null;
    }
    if (scope === 'organization') return orgList.data?.nextCursor ?? null;
    return platformList.data?.nextCursor ?? null;
  }, [scope, selectableList.data, orgList.data, platformList.data]);

  const isLoading = useMemo(() => {
    if (scope === 'selectable') {
      return selectableList.isPending || selectableList.isFetching;
    }
    if (scope === 'organization') {
      return orgList.isPending || orgList.isFetching;
    }
    return platformList.isPending || platformList.isFetching;
  }, [scope, selectableList, orgList, platformList]);

  const isPendingInitial = useMemo(() => {
    if (scope === 'selectable') return selectableList.isPending && !selectableList.data;
    if (scope === 'organization') return orgList.isPending && !orgList.data;
    return platformList.isPending && !platformList.data;
  }, [scope, selectableList, orgList, platformList]);

  const error = useMemo(
    () => platformList.error ?? orgList.error ?? selectableList.error,
    [platformList.error, orgList.error, selectableList.error],
  );
  const selectionError = scope === 'organization' ? selectMutation.error : selectionCallbackError;

  // ═══════════════════════════════════════════════════════════════════
  // PAYS RÉSOLUS (batch unique)
  // ═══════════════════════════════════════════════════════════════════
  const countriesQuery = useEnabledCountries();
  const countryNameByCode = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const country of countriesQuery.data ?? []) {
      map[country.code] = locale.startsWith('fr') ? country.nameFr : country.nameEn;
    }
    return map;
  }, [countriesQuery.data, locale]);
  const countryFlagUrlByCode = useMemo<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const country of countriesQuery.data ?? []) {
      if (country.logoUrl) map[country.code] = country.logoUrl;
    }
    return map;
  }, [countriesQuery.data]);

  // ═══════════════════════════════════════════════════════════════════
  // HANDLERS
  // ═══════════════════════════════════════════════════════════════════
  const handleRefresh = useCallback(() => {
    if (scope === 'selectable') {
      void selectableList.refetch();
    } else if (scope === 'organization') {
      void orgList.refetch();
    } else {
      void platformList.refetch();
    }
  }, [scope, selectableList, orgList, platformList]);

  const handleRowClick = useCallback((plan: AccountPlanResponse) => {
    // Navigation vers la fiche — le parent pose le `?view=<id>` sur
    // l'URL courante, le registre d'overlay résout.
    setOverlayTarget({ mode: 'view', id: plan.id });
  }, []);

  const handleSelectPlan = useCallback(
    async (plan: AccountPlanResponse) => {
      setSelectionCallbackError(null);
      if (scope === 'organization') {
        if (selectMutation.isPending) return;
        selectMutation.mutate({
          planId: plan.id,
          idempotencyKey: crypto.randomUUID(),
        });
      } else if (scope === 'selectable' && onSelectPlan) {
        try {
          await onSelectPlan(plan);
        } catch (error) {
          setSelectionCallbackError(error);
        }
      }
    },
    [scope, selectMutation, onSelectPlan],
  );

  // ═══════════════════════════════════════════════════════════════════
  // FILTRES STATUT (platform uniquement)
  // ═══════════════════════════════════════════════════════════════════
  const handleStatusFilterChange = useCallback((value: string) => {
    setQuery((current) => ({
      ...current,
      cursor: undefined,
      status: isAccountPlanStatus(value) ? value : undefined,
    }));
  }, []);

  // ═══════════════════════════════════════════════════════════════════
  // RENDU
  // ═══════════════════════════════════════════════════════════════════
  const isRefreshing = isLoading && !isPendingInitial;
  const statusFilterOptions = [
    { value: 'draft', label: t('statuses.draft'), icon: FileValidationIcon },
    { value: 'validated', label: t('statuses.validated'), icon: CheckmarkCircle02Icon },
    { value: 'retired', label: t('statuses.retired'), icon: CancelCircleIcon },
  ];
  const viewToggle = (
    <div
      className="border-border flex items-center rounded-lg border"
      role="group"
      aria-label={t('page.viewMode')}
    >
      <Button
        type="button"
        variant={view === 'cards' ? 'secondary' : 'ghost'}
        className="h-9 min-w-10 px-2"
        aria-pressed={view === 'cards'}
        aria-label={t('page.cardsView')}
        onClick={() => {
          setCardsSearch(query.q ?? '');
          setView('cards');
        }}
      >
        <HugeiconsIcon icon={Image01Icon} className="size-4" aria-hidden />
      </Button>
      <Button
        type="button"
        variant={view === 'table' ? 'secondary' : 'ghost'}
        className="h-9 min-w-10 px-2"
        aria-pressed={view === 'table'}
        aria-label={t('page.tableView')}
        onClick={() => {
          setQuery((current) => ({
            ...current,
            q: cardsSearch || undefined,
            cursor: undefined,
          }));
          setView('table');
        }}
      >
        <HugeiconsIcon icon={Menu01Icon} className="size-4" aria-hidden />
      </Button>
    </div>
  );
  const pageActions = (
    <div className="flex w-full flex-wrap items-center justify-start gap-2 sm:justify-end lg:w-auto">
      <Button
        type="button"
        variant="outline"
        onClick={handleRefresh}
        disabled={isRefreshing}
        className="h-10 gap-2 px-4"
      >
        <HugeiconsIcon
          icon={RefreshIcon}
          className={isRefreshing ? 'size-4 motion-safe:animate-spin' : 'size-4'}
          aria-hidden
        />
        {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
      </Button>
      {scope === 'platform' ? (
        <Button
          type="button"
          onClick={() => setOverlayTarget({ mode: 'create' })}
          className="h-10 gap-2 px-4"
        >
          <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
          {t('actions.create')}
        </Button>
      ) : null}
      {viewToggle}
    </div>
  );

  return (
    <div className={className}>
      {scope !== 'selectable' ? (
        <PageHeader
          title={t(scope === 'platform' ? 'page.title' : 'page.organizationTitle')}
          eyebrow={t(scope === 'platform' ? 'page.eyebrow' : 'page.organizationEyebrow')}
          eyebrowIcon={FileValidationIcon}
          description={t(
            scope === 'platform' ? 'page.description' : 'page.organizationDescription',
          )}
          actions={pageActions}
          badges={[
            ...(view === 'table' && !isPendingInitial && !error
              ? [
                  {
                    label: t('page.currentPageCount', { count: rows.length }),
                    icon: FileValidationIcon,
                  },
                ]
              : []),
            {
              label: t(scope === 'platform' ? 'page.globalBadge' : 'page.organizationBadge'),
              icon: scope === 'platform' ? Globe02Icon : Image01Icon,
            },
            ...(scope === 'platform' && query.status
              ? [
                  {
                    label: t(`statuses.${query.status}`),
                    icon:
                      statusFilterOptions.find((option) => option.value === query.status)?.icon ??
                      FileValidationIcon,
                  },
                ]
              : []),
          ]}
          className="mb-6"
        />
      ) : null}

      {scope === 'selectable' ? (
        <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="h-10 gap-2 px-4"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={isRefreshing ? 'size-4 motion-safe:animate-spin' : 'size-4'}
              aria-hidden
            />
            {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
          </Button>
          {viewToggle}
        </div>
      ) : null}

      {/* Recherche et facette de statut uniquement pour la vue cartes.
          En vue table, DataTable possède déjà sa propre recherche. */}
      {view === 'cards' ? (
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full min-w-0 flex-1 sm:max-w-lg">
            <HugeiconsIcon
              icon={Search01Icon}
              className="text-muted-foreground absolute left-1 top-1/2 size-4 -translate-y-1/2"
              aria-hidden
            />
            <Input
              value={cardsSearch}
              onChange={(event) => setCardsSearch(event.target.value)}
              placeholder={t('table.searchPlaceholder')}
              aria-label={t('table.searchPlaceholder')}
              className="border-input focus-visible:border-primary h-10 w-full rounded-none border-x-0 border-b border-t-0 bg-transparent pl-8 pr-9 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
            />
            {cardsSearch ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tablesT('clearSearch')}
                className="absolute right-0 top-1 h-8 w-8 rounded-full"
                onClick={() => setCardsSearch('')}
              >
                <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {scope === 'platform' ? (
              <DataTableFacetedFilter
                title={t('filters.status')}
                options={statusFilterOptions}
                singleSelect
                selectedValues={query.status ? [query.status] : []}
                onFacetChange={(values) => handleStatusFilterChange(values[0] ?? '')}
              />
            ) : null}
            {!isPendingInitial && !error ? (
              <p className="text-muted-foreground text-sm">
                {t('page.currentPageCount', { count: rows.length })}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* ═══ Erreur ═══════════════════════════════════════════════════ */}
      {error ? (
        <ErrorState
          error={error}
          onRetry={handleRefresh}
          isPending={isRefreshing}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-4"
        />
      ) : null}
      {selectionError ? (
        <ErrorState error={selectionError} retryable={false} variant="inline" className="mb-4" />
      ) : null}
      {scope === 'organization' && currentOrgPlan.error ? (
        <ErrorState
          error={currentOrgPlan.error}
          onRetry={() => void currentOrgPlan.refetch()}
          isPending={currentOrgPlan.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-4"
        />
      ) : null}

      {/* ═══ Contenu ══════════════════════════════════════════════════ */}
      {!error ? (
        view === 'table' ? (
          <AccountPlansTable
            scope={scope}
            data={rows}
            query={effectiveQuery}
            nextCursor={nextCursor}
            isLoading={isLoading}
            onQueryChange={setQuery}
            onRowClick={handleRowClick}
            actions={{
              onViewDetails: handleRowClick,
              ...(scope === 'platform'
                ? {
                    onViewAccounts: (plan) => router.push(adminPaths.planLedgerAccounts(plan.id)),
                    onEdit: (plan) => setOverlayTarget({ mode: 'edit', id: plan.id }),
                    ...(session?.platformPermissions.has(PERMISSION.PLATFORM_MANAGE_REFERENCES)
                      ? {
                          onValidate: (plan) =>
                            setOverlayTarget({
                              mode: 'edit',
                              id: plan.id,
                              formView: 'validate',
                            }),
                        }
                      : {}),
                    onDelete: (plan) => setOverlayTarget({ mode: 'view', id: plan.id }),
                  }
                : {}),
              ...(canSelectPlan && !(scope === 'organization' && selectMutation.isPending)
                ? { onSelect: handleSelectPlan }
                : {}),
            }}
            selectedPlanId={resolvedSelectedPlanId}
            emptyTitle={t('table.emptyTitle')}
            emptyDescription={t('table.emptyDescription')}
          />
        ) : isLoading ? (
          <CardsSkeleton label={t('page.loading')} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={FileValidationIcon}
            title={debouncedCardsSearch ? t('table.emptySearchTitle') : t('table.emptyTitle')}
            description={
              debouncedCardsSearch
                ? t('table.emptySearchDescription', {
                    q: debouncedCardsSearch,
                  })
                : t('table.emptyDescription')
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((plan) => (
              <AccountPlanCard
                key={plan.id}
                plan={plan}
                href={scope === 'selectable' ? undefined : `?view=${encodeURIComponent(plan.id)}`}
                accountsHref={
                  scope === 'platform' ? adminPaths.planLedgerAccounts(plan.id) : undefined
                }
                selected={resolvedSelectedPlanId === plan.id}
                showSource={scope === 'platform'}
                countryName={
                  plan.countryCode ? (countryNameByCode[plan.countryCode] ?? null) : null
                }
                countryFlagUrl={
                  plan.countryCode ? (countryFlagUrlByCode[plan.countryCode] ?? null) : null
                }
                selection={
                  canSelectPlan && resolvedSelectedPlanId !== plan.id
                    ? {
                        checked: false,
                        disabled: scope === 'organization' && selectMutation.isPending,
                        label: t('table.actions.select'),
                        onCheckedChange: (checked) => {
                          if (checked) void handleSelectPlan(plan);
                        },
                      }
                    : undefined
                }
              />
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}

AccountPlansList.displayName = 'AccountPlansList';

// ════════════════════════════════════════════════════════════════════════════
// SOUS-COMPOSANT — Skeleton
// ════════════════════════════════════════════════════════════════════════════

/**
 * Squelette de la grille de cartes pendant le chargement initial.
 */
function CardsSkeleton({ label }: { label: string }): React.JSX.Element {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={label}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className="bg-card/20 border-border/70 overflow-hidden rounded-sm border shadow-sm"
        >
          <Skeleton className="h-16 rounded-none" aria-hidden="true" />
          <div className="space-y-2 p-3">
            <Skeleton className="h-5 w-3/4 rounded" aria-hidden="true" />
            <Skeleton className="h-3 w-1/2 rounded" aria-hidden="true" />
            <Skeleton className="h-3 w-full rounded" aria-hidden="true" />
            <div className="border-border/70 border-t pt-2">
              <Skeleton className="h-4 w-24 rounded" aria-hidden="true" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
