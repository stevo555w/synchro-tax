'use client';

/**
 * Table prop-driven des catégories de produits (`product_categories`).
 *
 * **Prop-driven** — aucun fetch interne. Le consumer (page) charge via
 * `useGlobalCategories` ou `useCategories` et passe `data` + `query`
 * + `nextCursor` + `onQueryChange`.
 *
 * **Filtres disponibles** : `isActive`, `parentId` (facettes distantes),
 * `search` (debounce 350ms sur `name` + `code`). Les options de parent sont
 * présentées avec leur chemin hiérarchique; le tri reste local à la page.
 */

import * as React from 'react';
import { CancelCircleIcon, CheckmarkCircle02Icon, StructureIcon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { FacetedFilterConfig } from '@/components/tables/types';

import { getCategoriesInitialColumnVisibility, useCategoriesColumns } from './columns';
import type { CategoriesTableProps, CategoriesListQuery } from './types';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/**
 * Table catégories marketplace.
 *
 * @param props Voir `CategoriesTableProps`.
 */
export function CategoriesTable(props: CategoriesTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    actions,
    enableRowSelection = false,
    rowSelection,
    onRowSelectionChange,
    columnConfig,
    hiddenColumns,
    onRowClick,
    className,
    emptyTitle,
    emptyDescription,
    emptyMessage,
    skeletonRows = 8,
    parentLookup,
    detailHref,
    parentOptions = [],
  } = props;

  const t = useTranslations('marketplace.categories.table');
  const columns = useCategoriesColumns(actions, columnConfig, parentLookup, detailHref);

  // ── Recherche debouncée ──────────────────────────────────────────
  const [searchValue, setSearchValue] = React.useState(query.search ?? '');
  const queryRef = React.useRef(query);
  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const emitQueryChange = React.useCallback(
    (changes: Partial<CategoriesListQuery>) => {
      const nextQuery = {
        ...queryRef.current,
        ...changes,
        cursor: undefined,
      } as CategoriesListQuery;
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    if (searchValue === (query.search ?? '')) return;
    const timeout = window.setTimeout(
      () => emitQueryChange({ search: searchValue || undefined }),
      350,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.search, searchValue]);

  // ── Facettes ─────────────────────────────────────────────────────
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(() => {
    const filters: FacetedFilterConfig[] = [
      {
        columnId: 'isActive',
        title: t('filters.isActive'),
        singleSelect: true,
        options: [
          {
            value: 'true',
            label: t('values.active'),
            icon: CheckmarkCircle02Icon,
          },
          {
            value: 'false',
            label: t('values.inactive'),
            icon: CancelCircleIcon,
          },
        ],
      },
      {
        columnId: 'parentId',
        title: t('filters.parent'),
        singleSelect: true,
        options: [
          {
            value: ROOT_PARENT_FILTER,
            label: t('values.root'),
            icon: StructureIcon,
          },
          ...parentOptions.map((option) => ({
            value: option.id,
            label: option.label,
            icon: StructureIcon,
          })),
        ],
      },
    ];
    return filters;
  }, [parentOptions, t]);

  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      isActive: query.isActive === undefined ? [] : [query.isActive],
      parentId:
        query.parentId === undefined
          ? []
          : [query.parentId === null ? ROOT_PARENT_FILTER : query.parentId],
    }),
    [query.isActive, query.parentId],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const selected = filters.isActive?.[0];
      const selectedParent = filters.parentId?.[0];
      emitQueryChange({
        isActive: parseOptionalStatusFilter(selected),
        parentId: selectedParent === ROOT_PARENT_FILTER ? null : selectedParent || undefined,
      });
    },
    [emitQueryChange],
  );

  // ── Pagination curseur ──────────────────────────────────────────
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
    const nextQuery = {
      ...queryRef.current,
      cursor,
    } as CategoriesListQuery;
    queryRef.current = nextQuery;
    onQueryChange(nextQuery);
  };

  const currentLimit = query.limit ?? 50;
  const pageLimitOptions = PAGE_LIMIT_OPTIONS.includes(
    currentLimit as (typeof PAGE_LIMIT_OPTIONS)[number],
  )
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);

  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      emptyMessage={emptyMessage}
      enableRowSelection={enableRowSelection}
      rowSelection={rowSelection}
      onRowSelectionChange={onRowSelectionChange}
      getRowId={(row) => row.id}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={[...pageLimitOptions]}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isLoading || searchValue !== (query.search ?? '')}
      pageSizeLabel={t('filters.limit')}
      pageLabel={t('pagination.page', {
        current: activeCursorState.pageIndex + 1,
      })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isLoading || searchValue !== (query.search ?? '')}
      skeletonRows={skeletonRows}
      initialColumnVisibility={getCategoriesInitialColumnVisibility(columnConfig, hiddenColumns)}
      onRowClick={onRowClick}
      facetedFilters={facetedFilters}
      searchColumn="name"
      searchPlaceholder={t('searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
    />
  );
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

interface CursorState {
  filterKey: string;
  pageIndex: number;
  cursors: Array<string | undefined>;
}

function getFilterKey(query: CategoriesListQuery): string {
  return JSON.stringify([
    query.search ?? '',
    query.isActive ?? null,
    query.parentId === undefined ? '__all__' : (query.parentId ?? ROOT_PARENT_FILTER),
    query.limit ?? 50,
  ]);
}

function parseOptionalStatusFilter(value: string | undefined): 'true' | 'false' | undefined {
  if (value === 'true') return 'true';
  if (value === 'false') return 'false';
  return undefined;
}

const ROOT_PARENT_FILTER = '__root_categories__';
