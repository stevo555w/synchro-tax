'use client';

/**
 * Tableau contrôlé du catalogue des types d’obligations.
 *
 * La portée plateforme expose les facettes de catalogue et les commandes de
 * gestion; la portée organisationnelle n’affiche que les types applicables,
 * sans sélecteur d’état ni action de mutation. La recherche et la pagination
 * restent pilotées par la page hôte pour réutiliser les hooks correspondants.
 */
import * as React from 'react';
import {
  BankIcon,
  Calendar03Icon,
  CheckmarkCircle02Icon,
  Flag02Icon,
} from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';
import { useTaxScope } from '@/features/tax/scope/hooks';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { TAX_OBLIGATION_FREQUENCIES } from './types';
import type { TaxObligationTypesTableProps, TaxObligationTypesTableQuery } from './types';
import { useTaxObligationTypeColumns } from './columns';

/** Délai commun des champs de recherche distants des tables du workspace. */
const SEARCH_DEBOUNCE_MS = 350;
/** Limites de page proposées par la pagination curseur standard. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];

/**
 * Produit une clé stable des filtres qui invalide la pile de curseurs
 * lorsqu’un filtre ou la taille de page change.
 */
function getFilterKey(query: TaxObligationTypesTableQuery): string {
  return JSON.stringify([
    query.q ?? '',
    query.countryCode ?? '',
    query.frequency ?? '',
    query.isActive === undefined ? '' : String(query.isActive),
    query.limit ?? 50,
  ]);
}

/**
 * Affiche une page API et délègue lecture et mutations au composant parent.
 *
 * @param props Portée, filtres, curseur, options de pays et callbacks contrôlés.
 * @returns Barre de recherche/filtres, tableau accessible et pagination curseur.
 */
export function TaxObligationTypesTable({
  scope,
  className,
  data,
  query,
  nextCursor,
  isLoading = false,
  onQueryChange,
  onViewDetails,
  actions,
  countries = [],
}: TaxObligationTypesTableProps): React.JSX.Element {
  const t = useTranslations('admin.tax.obligationTypes');
  const locale = useLocale();
  const taxScope = useTaxScope({ enabled: scope === 'platform' });
  const isCountryScoped = scope === 'platform' && Boolean(taxScope.data?.countryCode);
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const filterKey = getFilterKey(query);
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

  const emitQueryChange = React.useCallback(
    (changes: Partial<TaxObligationTypesTableQuery>) => {
      const nextQuery = { ...queryRef.current, ...changes, cursor: undefined };
      queryRef.current = nextQuery;
      const nextFilterKey = getFilterKey(nextQuery);
      setCursorState({ filterKey: nextFilterKey, pageIndex: 0, cursors: [undefined] });
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    const search = searchValue.trim();
    if (search === (query.q ?? '')) return;
    const timeout = window.setTimeout(
      () => emitQueryChange({ q: search || undefined }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => window.clearTimeout(timeout);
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
      const nextQuery = { ...queryRef.current, cursor: cursors[targetPageIndex] };
      queryRef.current = nextQuery;
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  const resetFilters = React.useCallback(() => {
    setSearchValue('');
    emitQueryChange({
      q: undefined,
      countryCode: undefined,
      frequency: undefined,
      isActive: undefined,
    });
  }, [emitQueryChange]);

  React.useEffect(() => {
    if (!isCountryScoped || !query.countryCode) return;
    emitQueryChange({ countryCode: undefined });
  }, [emitQueryChange, isCountryScoped, query.countryCode]);

  const viewDetails = actions?.onViewDetails ?? onViewDetails;
  const columns = useTaxObligationTypeColumns(scope, actions, viewDetails, countries);
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(() => {
    if (scope !== 'platform') return [];

    const filters: FacetedFilterConfig[] = [
      {
        columnId: 'frequency',
        title: t('filters.frequency'),
        singleSelect: true,
        options: TAX_OBLIGATION_FREQUENCIES.map((frequency) => ({
          value: frequency,
          label: t(`frequencies.${frequency}`),
          icon: Calendar03Icon,
        })),
      },
      {
        columnId: 'isActive',
        title: t('filters.status'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.active'), icon: CheckmarkCircle02Icon },
          { value: 'false', label: t('values.inactive'), icon: CheckmarkCircle02Icon },
        ],
      },
    ];

    if (countries.length > 0 && !isCountryScoped) {
      filters.push({
        columnId: 'countryCode',
        title: t('filters.country'),
        singleSelect: true,
        options: countries.map((country) => ({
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
      });
    }

    return filters;
  }, [countries, isCountryScoped, locale, scope, t]);

  const externalFilters = React.useMemo(
    () => ({
      frequency: query.frequency ? [query.frequency] : [],
      isActive: query.isActive === undefined ? [] : [query.isActive],
      countryCode: !isCountryScoped && query.countryCode ? [query.countryCode] : [],
    }),
    [isCountryScoped, query.countryCode, query.frequency, query.isActive],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const frequency = TAX_OBLIGATION_FREQUENCIES.find((item) => item === filters.frequency?.[0]);
      const activeValue = filters.isActive?.[0];
      emitQueryChange({
        frequency,
        isActive: activeValue === 'true' || activeValue === 'false' ? activeValue : undefined,
        countryCode: isCountryScoped ? undefined : filters.countryCode?.[0],
      });
    },
    [emitQueryChange, isCountryScoped],
  );

  const pageSize = query.limit ?? 50;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((left, right) => left - right);
  const isTableBusy = isLoading;
  const hasFilters = Boolean(
    query.q?.trim() || query.countryCode || query.frequency || query.isActive !== undefined,
  );

  return (
    <DataTable
      data={data}
      columns={columns}
      className={className}
      emptyTitle={query.q ? t('table.emptySearchTitle') : t('table.emptyTitle')}
      emptyDescription={query.q ? t('table.emptySearchDescription') : t('table.emptyDescription')}
      emptyIcon={BankIcon}
      canCreate={scope === 'platform' && !hasFilters}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={pageSizeOptions}
      pageIndex={activeCursorState.pageIndex}
      pageSize={pageSize}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isTableBusy}
      pageSizeLabel={t('pagination.limit')}
      pageLabel={t('pagination.page', { current: activeCursorState.pageIndex + 1 })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isTableBusy}
      skeletonRows={8}
      searchColumn="label"
      searchPlaceholder={t('table.searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      disableLocalSearch
      facetedFilters={facetedFilters}
      externalFilters={externalFilters}
      onFiltersChange={scope === 'platform' ? handleFiltersChange : undefined}
      disableLocalFilters={scope === 'platform'}
      onResetFilters={resetFilters}
      onRowClick={viewDetails ? (row) => viewDetails(row.id) : undefined}
    />
  );
}
