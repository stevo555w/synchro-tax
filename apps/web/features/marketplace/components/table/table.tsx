'use client';

/**
 * Prop-driven administration table for public marketplace organizations.
 * The consumer fetches rows and owns mutations; this component provides
 * debounced search, remote facets, cursor pagination, and shared skeletons.
 */

import * as React from 'react';
import { CancelCircleIcon, Globe02Icon, StarIcon } from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { useEnabledCountries } from '@/features/reference/hooks';
import { getOrganizationCountryLabel } from '@/features/organizations/components/table/columns';

import {
  getPublishedMarketplaceInitialColumnVisibility,
  usePublishedMarketplaceColumns,
} from './columns';
import type { PublishedMarketplacesTableProps, PublishedMarketplacesTableQuery } from './types';

/** Page-size choices supported by the platform organization-list endpoint. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;

/**
 * Renders published marketplace organizations using shared table controls.
 *
 * @param props Current rows, API query, cursor, callbacks, and presentation options.
 * @returns Search and facet controls, organization rows, and cursor pagination.
 */
export function PublishedMarketplacesTable(
  props: PublishedMarketplacesTableProps,
): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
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

  const t = useTranslations('admin.organizations.table');
  const locale = useLocale();
  const countriesQuery = useEnabledCountries();
  const countries = React.useMemo(() => countriesQuery.data ?? [], [countriesQuery.data]);
  const columns = usePublishedMarketplaceColumns(actions, columnConfig, countries, locale);

  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);
  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const emitQueryChange = React.useCallback(
    (changes: Partial<PublishedMarketplacesTableQuery>) => {
      const nextQuery: PublishedMarketplacesTableQuery = {
        ...queryRef.current,
        ...changes,
        isPublished: 'true',
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    if (searchValue === (query.q ?? '')) return;
    const timeout = window.setTimeout(() => emitQueryChange({ q: searchValue || undefined }), 350);
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchValue]);

  const countryOptions = React.useMemo(() => {
    const options = countries.map((country) => ({
      code: country.code,
      label: `${getOrganizationCountryLabel(country.code, countries, locale)} (${country.code})`,
      logoUrl: country.logoUrl,
    }));
    if (query.countryCode && !options.some((country) => country.code === query.countryCode)) {
      options.push({
        code: query.countryCode,
        label: `${getOrganizationCountryLabel(query.countryCode, countries, locale)} (${query.countryCode})`,
        logoUrl: null,
      });
    }
    return options.sort((left, right) => left.label.localeCompare(right.label, locale));
  }, [countries, locale, query.countryCode]);

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'countryCode',
        title: t('filters.countryCode'),
        singleSelect: true,
        options: countryOptions.map((country) => ({
          value: country.code,
          label: country.label,
          icon: Globe02Icon,
          imageUrl: country.logoUrl ?? undefined,
          imageClassName: 'rounded-full',
          imageFit: 'cover' as const,
        })),
      },
      {
        columnId: 'isFeatured',
        title: t('filters.isFeatured'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.featured'), icon: StarIcon },
          { value: 'false', label: t('values.notFeatured'), icon: CancelCircleIcon },
        ],
      },
    ],
    [countryOptions, t],
  );

  const externalFilters = React.useMemo<Record<string, string[]>>(
    () => ({
      countryCode: query.countryCode ? [query.countryCode] : [],
      isFeatured: query.isFeatured === undefined ? [] : [query.isFeatured],
    }),
    [query.countryCode, query.isFeatured],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const selectedFeatured = filters.isFeatured?.[0];
      emitQueryChange({
        countryCode: filters.countryCode?.[0] || undefined,
        isFeatured: parseOptionalBooleanFilter(selectedFeatured),
      });
    },
    [emitQueryChange],
  );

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

    const nextQuery: PublishedMarketplacesTableQuery = {
      ...queryRef.current,
      isPublished: 'true',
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
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((left, right) => left - right);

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
      paginationLoading={isLoading || searchValue !== (query.q ?? '')}
      pageSizeLabel={t('filters.limit')}
      pageLabel={t('pagination.page', { current: activeCursorState.pageIndex + 1 })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isLoading || searchValue !== (query.q ?? '')}
      skeletonRows={skeletonRows}
      initialColumnVisibility={getPublishedMarketplaceInitialColumnVisibility(
        columnConfig,
        hiddenColumns,
      )}
      onRowClick={onRowClick}
      facetedFilters={facetedFilters}
      searchColumn="legalName"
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

/** Cursor history for pages visited under the same search and filters. */
interface CursorState {
  filterKey: string;
  pageIndex: number;
  cursors: Array<string | undefined>;
}

/** Returns a stable key for query fields that invalidate cursor history. */
function getFilterKey(query: PublishedMarketplacesTableQuery): string {
  return JSON.stringify([
    query.q ?? '',
    query.countryCode ?? '',
    query.isFeatured ?? '',
    query.limit ?? 50,
    'true',
  ]);
}

/** Converts the facet's string value into the API's optional boolean string. */
function parseOptionalBooleanFilter(value: string | undefined): 'true' | 'false' | undefined {
  if (value === 'true') return 'true';
  if (value === 'false') return 'false';
  return undefined;
}
