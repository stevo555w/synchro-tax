'use client';

/**
 * @module features/ledger/ledger-accounts/table/table
 *
 * @description Table prop-driven et bi-portée des comptes du grand livre.
 *
 * Le parent possède les hooks `useLedgerAccounts` et
 * `usePlatformLedgerAccounts`; ce composant ne fait aucun fetch. Il gère la
 * recherche debouncée, la facette de statut, les changements de taille de
 * page et l'historique de pagination par curseur. Seuls les filtres définis
 * dans les contrats OpenAPI sont proposés à l'utilisateur.
 *
 * Dépend de :
 *   - `@workspace/contracts` par les types de `./types` ;
 *   - `DataTable` et `FacetedFilterConfig` partagés ;
 *   - `./columns` pour les colonnes et leur visibilité.
 *
 * Utilisé par les pages plateforme et organisation de Ledger.
 */
import * as React from 'react';
import {
  BankIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Coins01Icon,
  CreditCardIcon,
  CrownIcon,
  ReceiptTextIcon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import {
  getLedgerAccountsInitialColumnVisibility,
  getLedgerAccountClassPresentation,
  LEDGER_ACCOUNT_KIND_PRESENTATION,
  useLedgerAccountColumns,
} from './columns';
import {
  isLedgerAccountActiveFilter,
  isLedgerAccountKind,
  type LedgerAccountsTableProps,
  type LedgerAccountsTableQuery,
} from './types';

/** Délai de saisie avant d'envoyer le terme à l'API. */
const SEARCH_DEBOUNCE_MS = 350;

/** Limites permises par l'API et proposées dans le sélecteur de pagination. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/**
 * Sérialise les filtres hors curseur afin de séparer les historiques de pages.
 *
 * La portée et le plan plateforme sont inclus, car ils modifient le jeu de
 * résultats; un curseur d'une autre portée ne doit jamais être réutilisé.
 */
function getFilterKey(
  query: LedgerAccountsTableQuery,
  scope: LedgerAccountsTableProps['scope'],
): string {
  return JSON.stringify([
    scope,
    query.q ?? '',
    query.isActive ?? '',
    query.parentId ?? '',
    query.class ?? '',
    query.kind ?? '',
    scope === 'platform' ? (query.planId ?? '') : '',
    query.limit ?? 50,
  ]);
}

/**
 * Affiche une page de comptes comptables avec recherche et pagination serveur.
 *
 * @param props Données déjà chargées, query contrôlée et callbacks de page.
 * @returns La table et sa toolbar avec les filtres compatibles OpenAPI.
 */
export function LedgerAccountsTable(props: LedgerAccountsTableProps): React.JSX.Element {
  const {
    scope,
    data,
    query,
    nextCursor,
    isLoading = false,
    actions,
    columnConfig,
    hiddenColumns,
    onRowClick,
    parentLookup,
    planCountryCode,
    className,
    emptyTitle,
    emptyDescription,
    skeletonRows = 8,
  } = props;
  const t = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');
  const normalizedQuery: LedgerAccountsTableQuery = query;
  const platformQueryUpdater = props.scope === 'platform' ? props.onQueryChange : undefined;
  const organizationQueryUpdater = props.scope === 'organization' ? props.onQueryChange : undefined;
  const queryUpdater = React.useMemo(() => {
    if (platformQueryUpdater) return platformQueryUpdater;
    return (nextQuery: LedgerAccountsTableQuery) => {
      const organizationQuery = {
        limit: nextQuery.limit,
        cursor: nextQuery.cursor,
        isActive: nextQuery.isActive,
        q: nextQuery.q,
        parentId: nextQuery.parentId,
        class: nextQuery.class,
        kind: nextQuery.kind,
      };
      organizationQueryUpdater?.(organizationQuery);
    };
  }, [organizationQueryUpdater, platformQueryUpdater]);

  const parentById = React.useMemo(
    () => new Map(data.map((account) => [account.id, account])),
    [data],
  );
  const resolvedParentLookup = React.useCallback(
    (parentId: string) => {
      const resolved = parentLookup?.(parentId);
      if (resolved) return resolved;
      const parent = parentById.get(parentId);
      return parent ? { id: parent.id, number: parent.number, label: parent.label } : null;
    },
    [parentById, parentLookup],
  );
  const columns = useLedgerAccountColumns({
    scope,
    actions,
    columnConfig,
    parentLookup: resolvedParentLookup,
    planCountryCode,
  });

  const [searchValue, setSearchValue] = React.useState(normalizedQuery.q ?? '');
  const queryRef = React.useRef(normalizedQuery);
  React.useEffect(() => {
    queryRef.current = normalizedQuery;
  }, [normalizedQuery]);

  const emitQueryChange = React.useCallback(
    (patch: Partial<LedgerAccountsTableQuery>) => {
      const nextQuery: LedgerAccountsTableQuery = {
        ...queryRef.current,
        ...patch,
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      queryUpdater(nextQuery);
    },
    [queryUpdater],
  );

  React.useEffect(() => {
    const normalized = searchValue.trim();
    if (normalized === (normalizedQuery.q ?? '')) return;
    const timeout = window.setTimeout(
      () => emitQueryChange({ q: normalized || undefined }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, normalizedQuery.q, searchValue]);

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'isActive',
        title: t('filters.status'),
        singleSelect: true,
        options: [
          {
            value: 'true',
            label: t('values.active'),
            icon: CheckmarkCircle02Icon,
            iconClassName: 'text-emerald-700 dark:text-emerald-300',
            badgeClassName:
              'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
          },
          {
            value: 'false',
            label: t('values.inactive'),
            icon: CancelCircleIcon,
            iconClassName: 'text-slate-600 dark:text-slate-300',
            badgeClassName:
              'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
          },
        ],
      },
      {
        columnId: 'class',
        title: t('filters.class'),
        singleSelect: true,
        options: Array.from({ length: 9 }, (_, index) => {
          const value = String(index + 1);
          return {
            value,
            label: t('classes.label', { class: value }),
            icon: Tag01Icon,
            badgeClassName: getLedgerAccountClassPresentation(index + 1).badgeClassName,
          };
        }),
      },
      {
        columnId: 'kind',
        title: t('filters.kind'),
        singleSelect: true,
        options: [
          { value: 'asset', label: t('kinds.asset'), icon: BankIcon },
          { value: 'liability', label: t('kinds.liability'), icon: CreditCardIcon },
          { value: 'equity', label: t('kinds.equity'), icon: CrownIcon },
          { value: 'income', label: t('kinds.income'), icon: Coins01Icon },
          { value: 'expense', label: t('kinds.expense'), icon: ReceiptTextIcon },
          { value: 'other', label: t('kinds.other'), icon: Tag01Icon },
        ],
      },
    ],
    [t],
  );

  const externalFilters = React.useMemo(
    () => ({
      isActive: normalizedQuery.isActive ? [normalizedQuery.isActive] : [],
      class: normalizedQuery.class ? [String(normalizedQuery.class)] : [],
      kind: normalizedQuery.kind ? [normalizedQuery.kind] : [],
    }),
    [normalizedQuery.class, normalizedQuery.isActive, normalizedQuery.kind],
  );
  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const activeFilter = filters.isActive?.[0];
      const classValue = Number(filters.class?.[0]);
      const kindValue = filters.kind?.[0];
      emitQueryChange({
        isActive: isLedgerAccountActiveFilter(activeFilter) ? activeFilter : undefined,
        class:
          Number.isInteger(classValue) && classValue >= 1 && classValue <= 9
            ? classValue
            : undefined,
        kind: isLedgerAccountKind(kindValue) ? kindValue : undefined,
      });
    },
    [emitQueryChange],
  );

  const filterKey = getFilterKey(normalizedQuery, scope);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [normalizedQuery.cursor],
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
      const nextQuery: LedgerAccountsTableQuery = {
        ...queryRef.current,
        cursor: cursors[targetPageIndex],
      };
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      queryRef.current = nextQuery;
      queryUpdater(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, queryUpdater],
  );

  const currentLimit = normalizedQuery.limit ?? 50;
  const pageSizeOptions = (PAGE_LIMIT_OPTIONS as readonly number[]).includes(currentLimit)
    ? [...PAGE_LIMIT_OPTIONS]
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);
  const isSearchPending = searchValue.trim() !== (normalizedQuery.q ?? '');
  const isBusy = isLoading || isSearchPending;

  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={
        normalizedQuery.q ? t('table.emptySearchTitle') : (emptyTitle ?? t('table.emptyTitle'))
      }
      emptyDescription={
        normalizedQuery.q
          ? t('table.emptySearchDescription', { q: normalizedQuery.q })
          : (emptyDescription ?? t('table.emptyDescription'))
      }
      searchColumn="identity"
      searchPlaceholder={t('table.searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      facetedFilters={facetedFilters}
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
      onResetFilters={() => {
        setSearchValue('');
        emitQueryChange({
          q: undefined,
          isActive: undefined,
          class: undefined,
          kind: undefined,
          parentId: undefined,
          ...(scope === 'platform' ? { planId: undefined } : {}),
        });
      }}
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
      pageLabel={t('pagination.page', { current: activeCursorState.pageIndex + 1 })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isBusy}
      skeletonRows={skeletonRows}
      initialColumnVisibility={getLedgerAccountsInitialColumnVisibility(
        scope,
        columnConfig,
        hiddenColumns,
      )}
      onRowClick={onRowClick}
      emptyIcon={LEDGER_ACCOUNT_KIND_PRESENTATION.asset.icon}
    />
  );
}

LedgerAccountsTable.displayName = 'LedgerAccountsTable';
