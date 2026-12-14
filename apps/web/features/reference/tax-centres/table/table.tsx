import * as React from 'react';
import {
  Building03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';
import { useTaxCentreColumns } from './columns';
import type { TaxCentresTableProps, TaxCentresTableQuery } from './types';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;
const SEARCH_DEBOUNCE_MS = 350;

function getFilterKey(query: TaxCentresTableQuery): string {
  return JSON.stringify([query.q ?? '', query.limit ?? 25]);
}

/** Table complète des centres fiscaux d’une administration. */
export function TaxCentresTable({
  data,
  query,
  nextCursor,
  onQueryChange,
  authority,
  onUpdateTaxCentre,
  actions,
  onRowClick,
  isLoading = false,
  skeletonRows = 8,
  className,
  columnConfig,
  emptyTitle,
  emptyDescription,
  emptyMessage,
}: TaxCentresTableProps): React.JSX.Element {
  const t = useTranslations('admin.reference.taxCentres');
  const tTables = useTranslations('tables');
  const columns = useTaxCentreColumns({
    authority,
    onUpdateTaxCentre,
    actions,
    columnConfig,
  });
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);
  const filterKey = getFilterKey(query);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const activeCursorState = React.useMemo<CursorState>(
    () =>
      cursorState.filterKey === filterKey
        ? cursorState
        : { filterKey, pageIndex: 0, cursors: [undefined] },
    [cursorState, filterKey],
  );

  const emitQueryChange = React.useCallback(
    (patch: Partial<TaxCentresTableQuery>) => {
      const next: TaxCentresTableQuery = {
        ...queryRef.current,
        ...patch,
        cursor: undefined,
      };
      queryRef.current = next;
      const nextFilterKey = getFilterKey(next);
      setCursorState({ filterKey: nextFilterKey, pageIndex: 0, cursors: [undefined] });
      onQueryChange(next);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    const normalizedSearch = searchValue.trim();
    if (normalizedSearch === (query.q ?? '')) return;
    const timer = window.setTimeout(
      () => emitQueryChange({ q: normalizedSearch || undefined }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [emitQueryChange, query.q, searchValue]);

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

      const cursor = cursors[targetPageIndex];
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      const nextQuery = { ...queryRef.current, cursor };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  const categories = React.useMemo(
    () =>
      [
        ...new Set(
          data
            .map((centre) => centre.category?.trim())
            .filter((category): category is string => Boolean(category)),
        ),
      ].sort((a, b) => a.localeCompare(b)),
    [data],
  );
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'category',
        title: t('table.category'),
        singleSelect: true,
        options: categories.map((category) => ({
          value: category,
          label: category,
          icon: Tag01Icon,
        })),
      },
      {
        columnId: 'isActive',
        title: t('table.status'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.active'), icon: CheckmarkCircle02Icon },
          { value: 'false', label: t('values.inactive'), icon: CancelCircleIcon },
        ],
      },
    ],
    [categories, t],
  );
  const currentLimit = query.limit ?? 25;
  const pageSizeOptions = ([...PAGE_LIMIT_OPTIONS] as number[]).includes(currentLimit)
    ? [...PAGE_LIMIT_OPTIONS]
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);
  const isTableBusy = isLoading || searchValue.trim() !== (query.q ?? '');

  return (
    <DataTable
      data={data}
      columns={columns}
      className={className}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      defaultPageSize={25}
      pageSizeOptions={pageSizeOptions}
      pageIndex={activeCursorState.pageIndex}
      pageSize={currentLimit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isTableBusy}
      pageSizeLabel={tTables('rowsPerPage')}
      pageLabel={tTables('cursorPage', { current: activeCursorState.pageIndex + 1 })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isTableBusy}
      skeletonRows={skeletonRows}
      enableToolbar
      facetedFilters={facetedFilters}
      searchColumn="name"
      disableLocalSearch
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      searchPlaceholder={t('table.searchPlaceholder')}
      onRowClick={onRowClick}
      emptyTitle={emptyTitle ?? (query.q?.trim() ? t('empty.searchTitle') : t('empty.title'))}
      emptyDescription={
        emptyDescription ??
        (query.q?.trim() ? t('empty.searchDescription') : t('empty.description'))
      }
      emptyMessage={emptyMessage}
      emptyIcon={Building03Icon}
    />
  );
}
