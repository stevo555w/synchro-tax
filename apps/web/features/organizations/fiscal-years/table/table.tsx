'use client';

/**
 * Affiche les exercices fiscaux fournis par l’appelant avec filtrage serveur
 * par état et pagination par curseur.
 *
 * Ce composant ne charge pas les données, ne construit pas les routes, ne
 * traite pas les erreurs et ne réalise aucune mutation. En mode modifiable,
 * il expose uniquement les callbacks de création et de clôture fournis par
 * la page; la confirmation et la note d’audit restent à la charge de celle-ci.
 *
 * @module organizations/fiscal-years/table/table
 */

import * as React from 'react';
import { Archive01Icon, File02Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { getFiscalYearInitialColumnVisibility, useFiscalYearColumns } from './columns';
import {
  FISCAL_YEAR_STATUSES,
  type FiscalYearColumnFactoryOptions,
  type FiscalYearStatusFilter,
  type FiscalYearsTableProps,
  type FiscalYearsTableQuery,
} from './types';

/** Page-size choices supported by the fiscal-year list endpoints. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/**
 * Affiche les exercices fiscaux d’un audit plateforme ou d’une ressource
 * organisationnelle à partir des données et callbacks fournis par la page.
 *
 * @param props Lignes, query serveur, actions du parent et options d’affichage.
 * @returns Table réutilisable avec filtre d’état et pagination par curseur.
 */
export function FiscalYearsTable(props: FiscalYearsTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    searchable = false,
    columnConfig,
    hiddenColumns,
    onRowClick,
    className,
    emptyTitle,
    emptyDescription,
    emptyMessage,
    skeletonRows = 8,
  } = props;
  const actions = props.actions;
  const variant = props.variant ?? 'simple';
  const columnOptions: FiscalYearColumnFactoryOptions = {
    actions,
    columnConfig,
    variant,
  };
  const columns = useFiscalYearColumns(columnOptions);

  const t = useTranslations('admin.organizationAudits.fiscalYears');
  const statusesT = useTranslations('statuses');
  const tablesT = useTranslations('tables');
  const queryRef = React.useRef(query);
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const filterKey = getFilterKey(query);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });
  const activeCursorState =
    cursorState.filterKey === filterKey
      ? cursorState
      : { filterKey, pageIndex: 0, cursors: [undefined] };

  const emitQueryChange = React.useCallback(
    (changes: Partial<FiscalYearsTableQuery>) => {
      const nextQuery: FiscalYearsTableQuery = {
        ...queryRef.current,
        ...changes,
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      setCursorState({
        filterKey: getFilterKey(nextQuery),
        pageIndex: 0,
        cursors: [undefined],
      });
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    const normalizedSearch = searchValue.trim();
    if (!searchable || normalizedSearch === (query.q ?? '')) return;
    const timeout = window.setTimeout(
      () => emitQueryChange({ q: normalizedSearch || undefined }),
      350,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchable, searchValue]);

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'status',
        title: t('columns.status'),
        singleSelect: true,
        options: FISCAL_YEAR_STATUSES.map((status) => ({
          value: status,
          label: statusesT(status),
          icon: status === 'open' ? File02Icon : Archive01Icon,
        })),
      },
    ],
    [statusesT, t],
  );

  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      status: query.status ? [query.status] : [],
    }),
    [query.status],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const selectedStatus = filters.status?.[0];
      emitQueryChange({
        status: isFiscalYearStatus(selectedStatus) ? selectedStatus : undefined,
      });
    },
    [emitQueryChange],
  );

  const handlePageChange = (targetPageIndex: number) => {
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

    const cursor = cursors[targetPageIndex];
    setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });

    const nextQuery: FiscalYearsTableQuery = {
      ...queryRef.current,
      cursor,
    };
    queryRef.current = nextQuery;
    onQueryChange(nextQuery);
  };

  const currentLimit = query.limit ?? 50;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(
    currentLimit as (typeof PAGE_LIMIT_OPTIONS)[number],
  )
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);
  const searchIsPending = searchable && searchValue.trim() !== (query.q ?? '');

  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      emptyMessage={emptyMessage}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={[...pageSizeOptions]}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isLoading || searchIsPending}
      pageSizeLabel={tablesT('rowsPerPage')}
      pageLabel={tablesT('cursorPage', {
        current: activeCursorState.pageIndex + 1,
      })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isLoading || searchIsPending}
      skeletonRows={skeletonRows}
      initialColumnVisibility={getFiscalYearInitialColumnVisibility(columnConfig, hiddenColumns)}
      onRowClick={onRowClick}
      facetedFilters={facetedFilters}
      searchColumn="label"
      searchPlaceholder={t('searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      showSearch={searchable}
      disableLocalSearch={searchable}
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      onResetFilters={() => {
        setSearchValue('');
        emitQueryChange({ q: undefined, status: undefined });
      }}
      disableLocalFilters
    />
  );
}

/** Produit la clé stable qui réinitialise la pagination après un changement de filtre. */
function getFilterKey(query: FiscalYearsTableQuery): string {
  return JSON.stringify([query.status ?? '', query.q ?? '', query.limit ?? 50]);
}

/** Limite les valeurs de facette aux états acceptés par l’API des exercices fiscaux. */
function isFiscalYearStatus(value: string | undefined): value is FiscalYearStatusFilter {
  return value !== undefined && FISCAL_YEAR_STATUSES.some((status) => status === value);
}
