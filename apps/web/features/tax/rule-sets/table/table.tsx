'use client';

/**
 * Table distante du catalogue plateforme des jeux de règles.
 *
 * La recherche et les facettes sont contrôlées par l’API; les pages sont
 * parcourues avec le curseur opaque fourni par le serveur. La création est
 * disponible dans l’état vide, tandis que l’action principale reste dans
 * l’en-tête de page.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BankIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Flag02Icon,
} from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';

import type { CountryResponse } from '@workspace/contracts';
import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';
import { useTaxScope } from '@/features/tax/scope/hooks';
import { useDebounce } from '@/hooks/use-debounce';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { useRuleSetColumns, RULE_SET_STATUSES } from './columns';
import type { RuleSetsTableProps } from './types';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];
const SEARCH_DEBOUNCE_MS = 350;

/** Sérialise les filtres serveur qui déterminent l’historique des curseurs. */
function getFilterKey(query: RuleSetsTableProps['query']): string {
  return JSON.stringify([
    query.q ?? '',
    query.code ?? '',
    query.countryCode ?? '',
    query.status ?? '',
    query.isDemonstration === undefined ? '' : String(query.isDemonstration),
    query.limit ?? 50,
  ]);
}

/**
 * Présente les rule-sets avec recherche, filtres distants, pagination curseur
 * et commandes de ligne contextualisées selon leur statut.
 *
 * @param props Données OpenAPI, catalogue de références et callbacks de page.
 * @returns Table responsive avec états de chargement, de recherche et de pagination.
 */
export function RuleSetsTable({
  data,
  query,
  nextCursor,
  isLoading = false,
  isCountriesLoading = false,
  onQueryChange,
  className,
  countries = [],
  actions,
}: RuleSetsTableProps) {
  const t = useTranslations('admin.tax.ruleSets');
  const locale = useLocale();
  const taxScope = useTaxScope();
  const isCountryScoped = Boolean(taxScope.data?.countryCode);
  const [searchValue, setSearchValue] = useState(query.q ?? '');
  const debouncedSearch = useDebounce(searchValue, SEARCH_DEBOUNCE_MS);
  const queryRef = useRef(query);

  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const filterKey = getFilterKey(query);
  const [cursorState, setCursorState] = useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });
  const activeCursorState = useMemo(
    () =>
      cursorState.filterKey === filterKey
        ? cursorState
        : { filterKey, pageIndex: 0, cursors: [undefined] },
    [cursorState, filterKey],
  );

  const emitQueryChange = useCallback(
    (changes: Partial<RuleSetsTableProps['query']>) => {
      const nextQuery = { ...queryRef.current, ...changes, cursor: undefined };
      queryRef.current = nextQuery;
      const nextFilterKey = getFilterKey(nextQuery);
      setCursorState({ filterKey: nextFilterKey, pageIndex: 0, cursors: [undefined] });
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  useEffect(() => {
    if (!isCountryScoped || !query.countryCode) return;
    emitQueryChange({ countryCode: undefined });
  }, [emitQueryChange, isCountryScoped, query.countryCode]);

  useEffect(() => {
    const search = debouncedSearch.trim();
    if (search === (query.q ?? '')) return;
    emitQueryChange({ q: search || undefined });
  }, [debouncedSearch, emitQueryChange, query.q]);

  const handlePageChange = useCallback(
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
      const nextQuery = { ...queryRef.current, cursor: cursors[targetPageIndex] };
      queryRef.current = nextQuery;
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  const resetFilters = useCallback(() => {
    setSearchValue('');
    emitQueryChange({
      q: undefined,
      code: undefined,
      countryCode: undefined,
      status: undefined,
      isDemonstration: undefined,
    });
  }, [emitQueryChange]);

  const countryOptions = useMemo(
    () =>
      countries.map((country: CountryResponse) => ({
        value: country.code,
        label: getLocalizedCountryName(
          country.code,
          locale,
          locale.startsWith('fr') ? country.nameFr : country.nameEn,
        ),
        icon: Flag02Icon,
        imageUrl: country.logoUrl ?? undefined,
        imageClassName: 'rounded-full',
        imageFit: 'cover' as const,
      })),
    [countries, locale],
  );

  const facetedFilters = useMemo<FacetedFilterConfig[]>(() => {
    const filters: FacetedFilterConfig[] = [
      {
        columnId: 'status',
        title: t('filters.status'),
        singleSelect: true,
        options: RULE_SET_STATUSES.map((status) => ({
          value: status,
          label: t(`statuses.${status}`),
          icon: status === 'validated' ? CheckmarkCircle02Icon : Clock01Icon,
        })),
      },
    ];

    if (!isCountryScoped) {
      filters.push({
        columnId: 'countryCode',
        title: t('filters.country'),
        singleSelect: true,
        options: countryOptions,
        isLoading: isCountriesLoading,
      });
    }

    filters.push({
      columnId: 'isDemonstration',
      title: t('filters.kind'),
      singleSelect: true,
      options: [
        { value: 'true', label: t('values.demonstration'), icon: BankIcon },
        { value: 'false', label: t('values.production'), icon: CheckmarkCircle02Icon },
      ],
    });

    return filters;
  }, [countryOptions, isCountryScoped, isCountriesLoading, t]);

  const externalFilters = useMemo(
    () => ({
      status: query.status ? [query.status] : [],
      countryCode: !isCountryScoped && query.countryCode ? [query.countryCode] : [],
      isDemonstration: query.isDemonstration === undefined ? [] : [String(query.isDemonstration)],
    }),
    [isCountryScoped, query.countryCode, query.isDemonstration, query.status],
  );

  const handleFiltersChange = useCallback(
    (filters: Record<string, string[]>) => {
      const status = RULE_SET_STATUSES.find((candidate) => candidate === filters.status?.[0]);
      const demonstration = filters.isDemonstration?.[0];
      emitQueryChange({
        status,
        countryCode: isCountryScoped ? undefined : filters.countryCode?.[0],
        isDemonstration:
          demonstration === 'true' || demonstration === 'false'
            ? demonstration === 'true'
            : undefined,
      });
    },
    [emitQueryChange, isCountryScoped],
  );

  const pageSize = query.limit ?? 50;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((left, right) => left - right);
  const columns = useRuleSetColumns(countries, actions);

  return (
    <DataTable
      data={data}
      columns={columns}
      className={className}
      emptyTitle={
        query.q || query.status || query.countryCode
          ? t('table.emptySearchTitle')
          : t('table.emptyTitle')
      }
      emptyDescription={
        query.q || query.status || query.countryCode
          ? t('table.emptySearchDescription')
          : t('table.emptyDescription')
      }
      emptyIcon={BankIcon}
      canCreate
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={pageSizeOptions}
      pageIndex={activeCursorState.pageIndex}
      pageSize={pageSize}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isLoading}
      pageSizeLabel={t('pagination.limit')}
      pageLabel={t('pagination.page', { current: activeCursorState.pageIndex + 1 })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isLoading}
      skeletonRows={8}
      searchColumn="code"
      searchPlaceholder={t('table.searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      facetedFilters={facetedFilters}
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
      onResetFilters={resetFilters}
      onRowClick={(record) => actions.onView(record.id)}
    />
  );
}
