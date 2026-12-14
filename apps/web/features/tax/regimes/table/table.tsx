'use client';

/**
 * Tableau serveur du catalogue plateforme des régimes fiscaux.
 *
 * La recherche, les facettes et la pagination sont pilotées par l’API. Le
 * curseur demeure opaque et l’historique de pagination est réinitialisé dès
 * qu’un filtre ou la taille de page change.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckmarkCircle02Icon, File02Icon, Flag02Icon } from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';

import type {
  CountryResponse,
  PlatformRegimesControllerListQuery,
  TaxRegimeResponse,
} from '@workspace/contracts';
import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';
import { useTaxScope } from '@/features/tax/scope/hooks';
import { useDebounce } from '@/hooks/use-debounce';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { useRegimeColumns } from './columns';
import type { RegimesTableProps } from './types';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];
const SEARCH_DEBOUNCE_MS = 350;
const AUTHORITY_KINDS = ['tax', 'customs', 'social_security', 'treasury', 'other'] as const;

/** Sérialise les filtres qui invalident le parcours des curseurs. */
function getFilterKey(query: PlatformRegimesControllerListQuery): string {
  return JSON.stringify([
    query.q ?? '',
    query.countryCode ?? '',
    query.isGlobal ?? '',
    query.isActive ?? '',
    query.authorityKind ?? '',
    query.limit ?? 50,
  ]);
}

function isAuthorityKind(value: string | undefined): value is (typeof AUTHORITY_KINDS)[number] {
  return value !== undefined && AUTHORITY_KINDS.some((kind) => kind === value);
}

/**
 * Affiche une page distante de régimes et ses filtres contrôlés.
 *
 * @param props Résultats OpenAPI, pays de référence et callbacks d’action.
 * @returns Table responsive à pagination curseur et recherche serveur.
 */
export function RegimesTable({
  data,
  query,
  nextCursor,
  isLoading = false,
  onQueryChange,
  countries = [],
  className,
  actions,
}: RegimesTableProps) {
  const t = useTranslations('admin.tax.regimes');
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
    (changes: Partial<PlatformRegimesControllerListQuery>) => {
      const nextQuery = { ...queryRef.current, ...changes, cursor: undefined };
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

  useEffect(() => {
    if (!isCountryScoped || (!query.countryCode && !query.isGlobal)) return;
    emitQueryChange({ countryCode: undefined, isGlobal: undefined });
  }, [emitQueryChange, isCountryScoped, query.countryCode, query.isGlobal]);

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
      countryCode: undefined,
      isGlobal: undefined,
      isActive: undefined,
      authorityKind: undefined,
    });
  }, [emitQueryChange]);

  const countryOptions = useMemo(
    () => [
      { value: '__global__', label: t('values.global'), icon: Flag02Icon },
      ...countries.map((country: CountryResponse) => ({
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
    ],
    [countries, locale, t],
  );
  const filters = useMemo<FacetedFilterConfig[]>(() => {
    const items: FacetedFilterConfig[] = [];

    if (!isCountryScoped) {
      items.push({
        columnId: 'countryCode',
        title: t('filters.country'),
        singleSelect: true,
        options: countryOptions,
      });
    }

    items.push({
      columnId: 'authorityKind',
      title: t('form.authorityKind'),
      singleSelect: true,
      options: AUTHORITY_KINDS.map((kind) => ({
        value: kind,
        label: t(`form.authorityKindOptions.${kind}`),
        icon: File02Icon,
      })),
    });

    items.push({
      columnId: 'isActive',
      title: t('filters.status'),
      singleSelect: true,
      options: [
        { value: 'true', label: t('values.active'), icon: CheckmarkCircle02Icon },
        { value: 'false', label: t('values.inactive'), icon: CheckmarkCircle02Icon },
      ],
    });

    return items;
  }, [countryOptions, isCountryScoped, t]);
  const externalFilters = useMemo(
    () => ({
      countryCode: !isCountryScoped
        ? query.isGlobal === 'true'
          ? ['__global__']
          : query.countryCode
            ? [query.countryCode]
            : []
        : [],
      isActive: query.isActive ? [query.isActive] : [],
      authorityKind: query.authorityKind ? [query.authorityKind] : [],
    }),
    [isCountryScoped, query.authorityKind, query.countryCode, query.isActive, query.isGlobal],
  );

  const handleFiltersChange = useCallback(
    (selected: Record<string, string[]>) => {
      const country = selected.countryCode?.[0];
      const active = selected.isActive?.[0];
      const authorityKind = selected.authorityKind?.[0];
      emitQueryChange({
        countryCode: !isCountryScoped && country && country !== '__global__' ? country : undefined,
        isGlobal: !isCountryScoped && country === '__global__' ? 'true' : undefined,
        isActive: active === 'true' || active === 'false' ? active : undefined,
        authorityKind: isAuthorityKind(authorityKind) ? authorityKind : undefined,
      });
    },
    [emitQueryChange, isCountryScoped],
  );

  const pageSize = query.limit ?? 50;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((left, right) => left - right);
  const columns = useRegimeColumns(countries, actions);

  return (
    <DataTable<TaxRegimeResponse, unknown>
      data={data}
      columns={columns}
      className={className}
      emptyTitle={
        query.q || query.countryCode || query.isGlobal
          ? t('table.emptySearchTitle')
          : t('table.emptyTitle')
      }
      emptyDescription={
        query.q || query.countryCode || query.isGlobal
          ? t('table.emptySearchDescription')
          : t('table.emptyDescription')
      }
      emptyIcon={Flag02Icon}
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
      searchColumn="label"
      searchPlaceholder={t('table.searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      facetedFilters={filters}
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
      onResetFilters={resetFilters}
      onRowClick={(regime) => actions.onView(regime.id)}
    />
  );
}
