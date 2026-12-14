'use client';

/**
 * @module features/accounting/account-plans/table/table
 *
 * @description Tableau **prop-driven** des plans comptables — vue
 * **tri-portée** (`platform` / `organization` / `selectable`).
 *
 * **Prop-driven** — la table ne fait AUCUN fetch. Le consumer charge
 * via le hook adapté à la portée :
 *
 * | Portée | Hook |
 * |---|---|
 * | `platform` | `useAccountPlans(query)` |
 * | `organization` | `useAvailableAccountPlans(query)` |
 * | `selectable` | `useSelectableAccountPlans(countryCode)` (infinite query) |
 *
 * ════════════════════════════════════════════════════════════════════════
 * FILTRES
 * ════════════════════════════════════════════════════════════════════════
 *
 *   - **Recherche** — debounce 350ms sur `q` (code + nom).
 *   - **Facette `status`** — `draft` / `validated` / `retired`.
 *     **Platform uniquement** (les plans org/selectable sont tous
 *     `validated`).
 *
 * ════════════════════════════════════════════════════════════════════════
 * SÉLECTION (org/selectable)
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **`selectedPlanId`** — la ligne courante est mise en évidence
 *    (badge « Courant » dans la colonne `identity`, action `onSelect`
 *    masquée). Le parent lit cette valeur :
 *      - portée `organization` → `useOrganizationAccountPlan().data?.accountPlan?.id` ;
 *      - portée `selectable` → state local du formulaire onboarding.
 *
 * ════════════════════════════════════════════════════════════════════════
 * BOUTON « CRÉER »
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Platform uniquement** — masqué en `organization` et
 *    `selectable` (on sélectionne un plan existant, on n'en crée pas).
 *
 * ════════════════════════════════════════════════════════════════════════
 * PAGINATION
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Curseur keyset** — historique local par `filterKey`. Changement
 *    de filtre → reset à la première page.
 *
 * ⚠️ **`useInfiniteQuery` (selectable)** — le parent aplatit
 *    `data.pages.flatMap(p => p.items)` et passe `nextCursor =
 *    lastPage?.nextCursor`. La table traite ce cas de manière
 *    transparente (même API props).
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉPENDANCES
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `react` (`useState`, `useRef`, `useEffect`, `useCallback`,
 *     `useMemo`)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`CalculatorIcon`,
 *     `CancelCircleIcon`, `CheckmarkCircle02Icon`, `FileValidationIcon`)
 *   - `@/components/tables/data-table` (`DataTable`)
 *   - `@/components/tables/types` (`CursorState`, `FacetedFilterConfig`)
 *   - `./columns` (`useAccountPlanColumns`,
 *     `getAccountPlansInitialColumnVisibility`,
 *     `AccountPlanUserSummary`)
 *   - `./types` (`AccountPlansTableProps`,
 *     `AccountPlansTableQuery`,
 *     `isAccountPlanStatus`)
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
 *   - `statuses.{draft,validated,retired}`
 *   - `filters.status`
 *   - `actions.create`
 *   - `table.{searchPlaceholder,emptyTitle,emptyDescription,
 *           emptySearchTitle,emptySearchDescription}`
 *   - `pagination.{limit,page}`
 *
 * Migrations d'origine :
 *   - `0005_ledger` (account_plans)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0034_account_plan_validation`
 */

import * as React from 'react';
import {
  CalculatorIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  FileValidationIcon,
} from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import {
  getAccountPlansInitialColumnVisibility,
  useAccountPlanColumns,
  type AccountPlanUserSummary,
} from './columns';
import {
  isAccountPlanStatus,
  type AccountPlansTableProps,
  type AccountPlansTableQuery,
} from './types';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/** Délai de debounce de la recherche (ms). */
const SEARCH_DEBOUNCE_MS = 350;

/** Tailles de page proposées. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Sérialise les filtres hors curseur pour calculer une clé stable.
 *
 * ⚠️ **`scope` inclus** — un switch de portée doit invalider
 *    l'historique de curseurs (jeux de résultats différents).
 *
 * ⚠️ **`status` inclus uniquement en platform** — les plans
 *    org/selectable sont tous `validated`.
 */
function getFilterKey(
  query: AccountPlansTableQuery,
  scope: AccountPlansTableProps['scope'],
): string {
  return JSON.stringify([
    query.q ?? '',
    scope === 'platform' ? (query.status ?? '') : '',
    query.limit ?? 50,
  ]);
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Tableau d'administration des plans comptables — tri-portée.
 *
 * @param props Voir `AccountPlansTableProps` (dans `./types`).
 * @returns Barre de filtres (facettes + recherche), lignes, pagination
 *          keyset et état vide.
 *
 * @example Portée plateforme
 *   ```tsx
 *   const list = useAccountPlans(query);
 *
 *   <AccountPlansTable
 *     scope="platform"
 *     data={list.data?.items ?? []}
 *     query={query}
 *     nextCursor={list.data?.nextCursor ?? null}
 *     isLoading={list.isPending}
 *     onQueryChange={setQuery}
 *     actions={{ onViewDetails, onEdit, onValidate, onDelete }}
 *   />
 *   ```
 *
 * @example Portée organisation (sélection)
 *   ```tsx
 *   const list = useAvailableAccountPlans(query);
 *   const current = useOrganizationAccountPlan();
 *
 *   <AccountPlansTable
 *     scope="organization"
 *     data={list.data?.items ?? []}
 *     query={query}
 *     nextCursor={list.data?.nextCursor ?? null}
 *     onQueryChange={setQuery}
 *     actions={{ onSelect }}
 *     selectedPlanId={current.data?.accountPlan?.id ?? null}
 *   />
 *   ```
 */
export function AccountPlansTable(
  props: AccountPlansTableProps & {
    /** Résolution `userId → AccountPlanUserSummary`. */
    userLookup?: (userId: string) => AccountPlanUserSummary | null;
  },
): React.JSX.Element {
  const {
    scope,
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    actions,
    columnConfig,
    hiddenColumns,
    selectedPlanId = null,
    onRowClick,
    className,
    emptyTitle,
    emptyDescription,
    skeletonRows = 8,
    userLookup,
  } = props;

  const t = useTranslations('admin.reference.accountPlans');

  // ── Colonnes ──────────────────────────────────────────────────────
  const columns = useAccountPlanColumns({
    scope,
    actions,
    columnConfig,
    userLookup,
    selectedPlanId,
  });

  // ── Recherche debouncée ──────────────────────────────────────────
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);
  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const emitQueryChange = React.useCallback(
    (patch: Partial<AccountPlansTableQuery>) => {
      const nextQuery: AccountPlansTableQuery = {
        ...queryRef.current,
        ...patch,
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    const normalized = searchValue.trim();
    if (normalized === (query.q ?? '')) return;
    const timeout = window.setTimeout(
      () => emitQueryChange({ q: normalized || undefined }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchValue]);

  // ── Facettes (status en platform uniquement) ─────────────────────
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(() => {
    if (scope !== 'platform') return [];
    return [
      {
        columnId: 'status',
        title: t('filters.status'),
        singleSelect: true,
        options: [
          {
            value: 'draft',
            label: t('statuses.draft'),
            icon: FileValidationIcon,
          },
          {
            value: 'validated',
            label: t('statuses.validated'),
            icon: CheckmarkCircle02Icon,
          },
          {
            value: 'retired',
            label: t('statuses.retired'),
            icon: CancelCircleIcon,
          },
        ],
      },
    ];
  }, [scope, t]);

  // ── Filtres externes (query → UI) ────────────────────────────────
  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      ...(scope === 'platform' ? { status: query.status ? [query.status] : [] } : {}),
    }),
    [query.status, scope],
  );

  // ── Changement de filtres (UI → query) ──────────────────────────
  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const status = filters.status?.[0];
      emitQueryChange({
        ...(scope === 'platform'
          ? { status: isAccountPlanStatus(status) ? status : undefined }
          : {}),
      });
    },
    [emitQueryChange, scope],
  );

  // ── Pagination curseur ──────────────────────────────────────────
  const filterKey = getFilterKey(query, scope);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });

  const activeCursorState = React.useMemo(
    () =>
      cursorState.filterKey === filterKey
        ? cursorState
        : { filterKey, pageIndex: 0, cursors: [undefined] },
    [cursorState, filterKey],
  );

  const handlePageChange = React.useCallback(
    (targetPageIndex: number) => {
      if (
        targetPageIndex < 0 ||
        targetPageIndex > activeCursorState.pageIndex + 1 ||
        (targetPageIndex > activeCursorState.pageIndex && !nextCursor)
      ) {
        return;
      }

      const cursors = [...activeCursorState.cursors];
      if (targetPageIndex > activeCursorState.pageIndex && nextCursor) {
        cursors[targetPageIndex] = nextCursor;
      }
      const nextQuery: AccountPlansTableQuery = {
        ...queryRef.current,
        cursor: cursors[targetPageIndex],
      };
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  // ── Tailles de page disponibles ──────────────────────────────────
  const currentLimit = query.limit ?? 50;
  const pageSizeOptions = (PAGE_LIMIT_OPTIONS as readonly number[]).includes(currentLimit)
    ? [...PAGE_LIMIT_OPTIONS]
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);

  const isSearchPending = searchValue.trim() !== (query.q ?? '');
  const isBusy = isLoading || isSearchPending;

  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={query.q ? t('table.emptySearchTitle') : (emptyTitle ?? t('table.emptyTitle'))}
      emptyDescription={
        query.q
          ? t('table.emptySearchDescription', { q: query.q })
          : (emptyDescription ?? t('table.emptyDescription'))
      }
      emptyIcon={CalculatorIcon}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={pageSizeOptions}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isBusy}
      pageSizeLabel={t('pagination.limit')}
      pageLabel={t('pagination.page', {
        current: activeCursorState.pageIndex + 1,
      })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isBusy}
      skeletonRows={skeletonRows}
      initialColumnVisibility={getAccountPlansInitialColumnVisibility(
        scope,
        columnConfig,
        hiddenColumns,
      )}
      facetedFilters={facetedFilters}
      searchColumn="identity"
      searchPlaceholder={t('table.searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
      onResetFilters={() => {
        setSearchValue('');
        emitQueryChange({
          q: undefined,
          ...(scope === 'platform' ? { status: undefined } : {}),
        });
      }}
      onRowClick={onRowClick}
    />
  );
}

AccountPlansTable.displayName = 'AccountPlansTable';
