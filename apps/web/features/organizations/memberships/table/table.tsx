'use client';

import * as React from 'react';
import { CancelCircleIcon, CheckmarkCircle02Icon, Clock01Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { getMembershipInitialColumnVisibility, useMembershipColumns } from './columns';
import {
  MEMBERSHIP_STATUSES,
  type MembershipColumnFactoryOptions,
  type MembershipStatusFilter,
  type MembershipsTableProps,
  type MembershipsTableQuery,
} from './types';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/**
 * Affiche les adhésions fournies par une page plateforme ou organisationnelle.
 *
 * Ce composant gère uniquement la présentation, le filtre d’état et la
 * navigation par curseur. La recherche distante par nom, e-mail ou
 * identifiant est activée uniquement pour l’audit plateforme. Il ne charge
 * pas les données, ne traite pas les erreurs, ne construit pas les routes et
 * n’ouvre pas de confirmation.
 *
 * Le mode modifiable est explicite et transmet les changements d’état à
 * l’appelant. Une adhésion révoquée demeure immuable dans la fabrique de colonnes.
 *
 * @param props Données, query serveur, actions du parent et options d’affichage.
 * @returns Table réutilisable avec filtres et pagination côté serveur.
 */
export function MembershipsTable(props: MembershipsTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    searchable = false,
    actions,
    columnConfig,
    hiddenColumns,
    onRowClick,
    className,
    emptyTitle,
    emptyDescription,
    emptyMessage,
    skeletonRows = 8,
  } = props;

  const t = useTranslations('admin.organizationAudits.memberships');
  const columnOptions: MembershipColumnFactoryOptions =
    props.variant === 'editable'
      ? {
          actions,
          columnConfig,
          variant: 'editable',
          onUpdateStatus: props.onUpdateStatus,
        }
      : { actions, columnConfig, variant: 'simple' };
  const columns = useMembershipColumns(columnOptions);
  const queryRef = React.useRef(query);
  const [searchValue, setSearchValue] = React.useState(query.memberSearch ?? '');

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey: getFilterKey(query),
    pageIndex: 0,
    cursors: [query.cursor],
  });

  const filterKey = getFilterKey(query);
  const activeCursorState =
    cursorState.filterKey === filterKey
      ? cursorState
      : { filterKey, pageIndex: 0, cursors: [undefined] };

  const emitQueryChange = React.useCallback(
    (changes: Partial<MembershipsTableQuery>) => {
      const nextQuery: MembershipsTableQuery = {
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
    if (!searchable || normalizedSearch === (query.memberSearch ?? '')) {
      return;
    }

    const timeout = window.setTimeout(
      () => emitQueryChange({ memberSearch: normalizedSearch || undefined }),
      350,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.memberSearch, searchable, searchValue]);

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'status',
        title: t('filters.status'),
        singleSelect: true,
        options: MEMBERSHIP_STATUSES.map((status) => ({
          value: status,
          label: t(`statuses.${status}`),
          icon:
            status === 'active'
              ? CheckmarkCircle02Icon
              : status === 'suspended'
                ? Clock01Icon
                : CancelCircleIcon,
        })),
      },
    ],
    [t],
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
        status: isMembershipStatus(selectedStatus) ? selectedStatus : undefined,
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

    const nextQuery: MembershipsTableQuery = {
      ...queryRef.current,
      cursor,
    };
    queryRef.current = nextQuery;
    onQueryChange(nextQuery);
  };

  const currentLimit = query.limit ?? 50;
  const pageLimitOptions = PAGE_LIMIT_OPTIONS.includes(
    currentLimit as (typeof PAGE_LIMIT_OPTIONS)[number],
  )
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);
  const searchIsPending = searchable && searchValue.trim() !== (query.memberSearch ?? '');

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
      pageSizeOptions={[...pageLimitOptions]}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isLoading || searchIsPending}
      pageSizeLabel={t('filters.limit')}
      pageLabel={t('pagination.page', {
        current: activeCursorState.pageIndex + 1,
      })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isLoading || searchIsPending}
      skeletonRows={skeletonRows}
      initialColumnVisibility={getMembershipInitialColumnVisibility(columnConfig, hiddenColumns)}
      onRowClick={onRowClick}
      facetedFilters={facetedFilters}
      searchColumn="userId"
      searchPlaceholder={t('searchMember')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      showSearch={searchable}
      disableLocalSearch={searchable}
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
    />
  );
}

/** Produit la clé des filtres qui déterminent les curseurs encore valides. */
function getFilterKey(query: MembershipsTableQuery): string {
  return JSON.stringify([query.status ?? '', query.limit ?? 50, query.memberSearch ?? '']);
}

/** Limite les valeurs de facette aux états acceptés par l’API des adhésions. */
function isMembershipStatus(value: string | undefined): value is MembershipStatusFilter {
  return value !== undefined && MEMBERSHIP_STATUSES.some((status) => status === value);
}
