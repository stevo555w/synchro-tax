'use client';

/**
 * Liste prop-driven des administrations fiscales. Elle partage les mêmes
 * données, filtres et actions entre le tableau et les cartes.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import {
  BankIcon,
  Flag02Icon,
  Image01Icon,
  Menu01Icon,
  Search01Icon,
  Cancel01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { CountryResponse } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Skeleton } from '@/components/common/skeleton';
import { DataTableFacetedFilter } from '@/components/tables/data-table-faceted-filter';
import { DataTablePagination } from '@/components/tables/data-table-pagination';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { useEnabledCountries, useCountry } from '@/features/reference/hooks';
import { useDebounce } from '@/hooks/use-debounce';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { TaxAuthorityCard } from './card';
import { TaxAuthoritiesTable } from './table/table';
import { TAX_AUTHORITY_KINDS } from './table/types';
import type { TaxAuthoritiesTableProps, TaxAuthoritiesTableQuery } from './table/types';

/** Modes de présentation accessibles de la liste des administrations. */
export type TaxAuthoritiesView = 'cards' | 'table';
/** Tailles de page proposées pour les deux modes d’affichage. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];
/** Pagination curseur conservée pour la navigation dans les cartes. */
interface TaxAuthoritiesPaginationState {
  filterKey: string;
  pageIndex: number;
  cursors: Array<string | undefined>;
}

/** Props du sélecteur partagé placé dans les actions de l’en-tête de page. */
export interface TaxAuthoritiesViewToggleProps {
  /** Présentation actuellement sélectionnée. */
  view: TaxAuthoritiesView;
  /** Change la présentation sans modifier les filtres actifs. */
  onChange: (view: TaxAuthoritiesView) => void;
}

/** Props de la liste et de sa présentation choisie par la page parente. */
export interface TaxAuthoritiesListProps extends TaxAuthoritiesTableProps {
  /** Vue choisie par la route afin de placer son sélecteur dans PageHeader. */
  view: TaxAuthoritiesView;
  /** Valeur de recherche partagée par les deux modes d’affichage. */
  searchValue: string;
  /** Met à jour la valeur immédiate du champ de recherche partagé. */
  onSearchChange: (value: string) => void;
}

/**
 * Construit une clé de filtres stable, indépendante du curseur de page.
 *
 * @param query Paramètres de liste contrôlés par la route.
 * @param view Vue active, isolant son index de pagination de l’autre vue.
 * @returns Identifiant de la combinaison de filtres et de limite.
 */
function getPaginationFilterKey(query: TaxAuthoritiesTableQuery, view: TaxAuthoritiesView): string {
  return JSON.stringify([
    view,
    query.q ?? '',
    query.kind ?? '',
    query.countryCode ?? '',
    query.limit ?? 50,
  ]);
}

/**
 * Boutons accessibles de changement de vue, conçus pour les actions du
 * `PageHeader` comme dans les autres listes administratives.
 *
 * @param props Vue active et callback de changement.
 * @returns Groupe de boutons segmentés cartes/tableau.
 */
export function TaxAuthoritiesViewToggle({
  view,
  onChange,
}: TaxAuthoritiesViewToggleProps): ReactElement {
  const t = useTranslations('admin.reference.taxAuthorities');

  return (
    <div
      className="border-border flex items-center rounded-lg border"
      role="group"
      aria-label={t('actions.viewMode')}
    >
      <Button
        type="button"
        variant={view === 'cards' ? 'secondary' : 'ghost'}
        className="h-9 min-w-10 px-2"
        aria-pressed={view === 'cards'}
        aria-label={t('actions.cardsView')}
        onClick={() => onChange('cards')}
      >
        <HugeiconsIcon icon={Image01Icon} className="size-4" aria-hidden />
      </Button>
      <Button
        type="button"
        variant={view === 'table' ? 'secondary' : 'ghost'}
        className="h-9 min-w-10 px-2"
        aria-pressed={view === 'table'}
        aria-label={t('actions.tableView')}
        onClick={() => onChange('table')}
      >
        <HugeiconsIcon icon={Menu01Icon} className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

/**
 * Liste contrôlée par sa route parente, avec bascule entre table et cartes.
 * Les cartes conservent les filtres existants et utilisent la pagination
 * curseur fournie par la même API que la table.
 *
 * @param props Données, query, callbacks et vue sélectionnée par la route.
 * @returns Filtres adaptés à la vue et liste paginée avec curseur partagé.
 */
export function TaxAuthoritiesList(props: TaxAuthoritiesListProps): ReactElement {
  const {
    data,
    query,
    nextCursor,
    view,
    searchValue,
    onSearchChange,
    isLoading = false,
    onQueryChange,
    showCountryFilter = true,
    actions,
    onRowClick,
    onUpdateTaxAuthority,
    columnConfig,
    className,
    emptyTitle,
    emptyDescription,
    skeletonRows = 8,
  } = props;
  const t = useTranslations('admin.reference.taxAuthorities');
  const locale = useLocale();
  const debouncedSearch = useDebounce(searchValue, 350);
  const countries = useEnabledCountries();
  const filterKey = getPaginationFilterKey(query, view);
  const [paginationState, setPaginationState] = useState<TaxAuthoritiesPaginationState>(() => ({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  }));
  const activePaginationState = useMemo(
    () =>
      paginationState.filterKey === filterKey &&
      paginationState.cursors[paginationState.pageIndex] === query.cursor
        ? paginationState
        : { filterKey, pageIndex: 0, cursors: [undefined] },
    [filterKey, paginationState, query.cursor],
  );

  useEffect(() => {
    if (searchValue !== debouncedSearch) return;
    const q = debouncedSearch.trim() || undefined;
    if (q === query.q) return;
    onQueryChange({ ...query, q, cursor: undefined });
  }, [debouncedSearch, onQueryChange, query, searchValue]);

  const selectedCountryQuery = useCountry(query.countryCode ?? '', {
    enabled:
      showCountryFilter &&
      Boolean(query.countryCode) &&
      !countries.isPending &&
      !(countries.data ?? []).some((country) => country.code === query.countryCode),
  });
  const countryByCode = useMemo(() => {
    const result = new Map<string, CountryResponse>();
    for (const country of countries.data ?? []) result.set(country.code, country);
    if (selectedCountryQuery.data) {
      result.set(selectedCountryQuery.data.code, selectedCountryQuery.data);
    }
    return result;
  }, [countries.data, selectedCountryQuery.data]);

  const countryOptions = useMemo(() => {
    const availableCountries = countries.data ?? [];
    const selectedCountry = selectedCountryQuery.data;
    const countriesWithSelection =
      selectedCountry && !availableCountries.some(({ code }) => code === selectedCountry.code)
        ? [...availableCountries, selectedCountry]
        : availableCountries;

    return countriesWithSelection.map((country) => ({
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
    }));
  }, [countries.data, locale, selectedCountryQuery.data]);

  const cardFilters = useMemo<FacetedFilterConfig[]>(() => {
    const filters: FacetedFilterConfig[] = [
      {
        columnId: 'kind',
        title: t('filters.kind'),
        singleSelect: true,
        options: TAX_AUTHORITY_KINDS.map((kind) => ({
          value: kind,
          label: t(`kinds.${kind}`),
          icon: BankIcon,
        })),
      },
    ];
    if (showCountryFilter) {
      filters.push({
        columnId: 'countryCode',
        title: t('filters.country'),
        singleSelect: true,
        options: countryOptions,
        isLoading: countries.isFetching || selectedCountryQuery.isFetching,
      });
    }
    return filters;
  }, [countries.isFetching, countryOptions, selectedCountryQuery.isFetching, showCountryFilter, t]);

  const updateQuery = useCallback(
    (patch: Partial<TaxAuthoritiesTableQuery>) => {
      const nextQuery = { ...query, ...patch, cursor: undefined };
      const nextState: TaxAuthoritiesPaginationState = {
        filterKey: getPaginationFilterKey(nextQuery, view),
        pageIndex: 0,
        cursors: [undefined],
      };
      setPaginationState(nextState);
      onQueryChange(nextQuery);
    },
    [onQueryChange, query, view],
  );

  const handleCardFacetChange = useCallback(
    (columnId: string, values: string[]) => {
      if (columnId === 'kind') {
        const kind = TAX_AUTHORITY_KINDS.find((value) => value === values[0]);
        updateQuery({ kind });
      } else if (columnId === 'countryCode' && showCountryFilter) {
        const value = values[0];
        const countryCode =
          value === query.countryCode || countryOptions.some((country) => country.value === value)
            ? value
            : undefined;
        updateQuery({ countryCode });
      }
    },
    [countryOptions, query.countryCode, showCountryFilter, updateQuery],
  );

  const handlePageChange = useCallback(
    (targetPageIndex: number) => {
      const current = activePaginationState;
      if (
        targetPageIndex < 0 ||
        targetPageIndex > current.pageIndex + 1 ||
        (targetPageIndex > current.pageIndex && !nextCursor)
      ) {
        return;
      }

      const cursors = [...current.cursors];
      if (targetPageIndex > current.pageIndex && nextCursor) {
        cursors[targetPageIndex] = nextCursor;
      }
      const nextState: TaxAuthoritiesPaginationState = {
        filterKey,
        pageIndex: targetPageIndex,
        cursors,
      };
      setPaginationState(nextState);
      onQueryChange({ ...query, cursor: cursors[targetPageIndex] });
    },
    [activePaginationState, filterKey, nextCursor, onQueryChange, query],
  );

  const countryFilterError = countries.error ?? selectedCountryQuery.error;
  const isFiltered = Boolean(
    searchValue.trim() || query.q || query.kind || (showCountryFilter && query.countryCode),
  );
  const currentLimit = query.limit ?? 50;
  const pageSizeOptions = ([...PAGE_LIMIT_OPTIONS] as number[]).includes(currentLimit)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, currentLimit].sort((a, b) => a - b);
  const handleSearchChange = (value: string) => {
    onSearchChange(value);
    const nextQuery = { ...query, q: value.trim() || undefined };
    setPaginationState({
      filterKey: getPaginationFilterKey(nextQuery, view),
      pageIndex: 0,
      cursors: [undefined],
    });
    if (query.cursor) onQueryChange({ ...query, cursor: undefined });
  };

  return (
    <section className="min-w-0">
      {view === 'table' ? (
        <TaxAuthoritiesTable
          key="tax-authorities-table"
          data={data}
          query={query}
          nextCursor={nextCursor}
          isLoading={isLoading}
          pageIndex={activePaginationState.pageIndex}
          onPageChange={handlePageChange}
          onPageSizeChange={(limit) => updateQuery({ limit })}
          searchValue={searchValue}
          onSearchChange={onSearchChange}
          onQueryChange={onQueryChange}
          showCountryFilter={showCountryFilter}
          actions={actions}
          onRowClick={onRowClick}
          onUpdateTaxAuthority={onUpdateTaxAuthority}
          columnConfig={columnConfig}
          className={className}
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          skeletonRows={skeletonRows}
        />
      ) : (
        <>
          <div className="mb-5 space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full min-w-0 flex-1 sm:max-w-lg">
                <HugeiconsIcon
                  icon={Search01Icon}
                  className="text-muted-foreground inset-s-1 absolute top-1/2 size-4 -translate-y-1/2"
                  aria-hidden
                />
                <Input
                  value={searchValue}
                  onChange={(event) => handleSearchChange(event.target.value)}
                  placeholder={t('table.searchPlaceholder')}
                  aria-label={t('filters.search')}
                  className="border-input focus-visible:border-primary h-10 w-full rounded-none border-x-0 border-b border-t-0 bg-transparent pe-9 ps-8 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                />
                {searchValue ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t('actions.clearSearch')}
                    className="inset-e-0 absolute top-1 h-8 w-8 rounded-full"
                    onClick={() => handleSearchChange('')}
                  >
                    <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
                  </Button>
                ) : null}
              </div>
              <p className="text-muted-foreground shrink-0 text-sm" aria-live="polite">
                {t('page.currentPageCount', { count: data.length })}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {cardFilters.map((filter) => (
                <DataTableFacetedFilter
                  key={filter.columnId}
                  title={filter.title}
                  options={filter.options}
                  selectedValues={
                    filter.columnId === 'kind'
                      ? query.kind
                        ? [query.kind]
                        : []
                      : query.countryCode
                        ? [query.countryCode]
                        : []
                  }
                  singleSelect
                  isLoading={
                    filter.columnId === 'countryCode' &&
                    (countries.isFetching || selectedCountryQuery.isFetching)
                  }
                  onFacetChange={(values) => handleCardFacetChange(filter.columnId, values)}
                />
              ))}
              {isFiltered ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    handleSearchChange('');
                    updateQuery({
                      q: undefined,
                      kind: undefined,
                      ...(showCountryFilter ? { countryCode: undefined } : {}),
                    });
                  }}
                >
                  {t('actions.clearFilters')}
                </Button>
              ) : null}
            </div>
          </div>

          {showCountryFilter && countryFilterError ? (
            <ErrorState
              error={countryFilterError}
              title={t('filters.country')}
              onRetry={() => {
                if (countries.isError) void countries.refetch();
                else void selectedCountryQuery.refetch();
              }}
              isPending={countries.isFetching || selectedCountryQuery.isFetching}
              variant="inline"
              className="max-w-none"
            />
          ) : null}

          {isLoading ? (
            <TaxAuthorityCardsSkeleton count={skeletonRows} label={t('page.loading')} />
          ) : data.length ? (
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {data.map((record) => (
                <TaxAuthorityCard
                  key={record.id}
                  record={record}
                  country={countryByCode.get(record.countryCode)}
                  actions={actions}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BankIcon}
              title={query.q ? t('table.emptySearchTitle') : (emptyTitle ?? t('table.emptyTitle'))}
              description={
                query.q
                  ? t('table.emptySearchDescription')
                  : (emptyDescription ?? t('table.emptyDescription'))
              }
            />
          )}

          <DataTablePagination
            paginationMode="cursor"
            pageSizeOptions={pageSizeOptions}
            pageIndex={activePaginationState.pageIndex}
            pageSize={currentLimit}
            hasNextPage={Boolean(nextCursor)}
            paginationLoading={isLoading}
            pageSizeLabel={t('pagination.limit')}
            pageLabel={t('pagination.page', { current: activePaginationState.pageIndex + 1 })}
            onPageChange={handlePageChange}
            onPageSizeChange={(limit) => updateQuery({ limit })}
          />
        </>
      )}
    </section>
  );
}

/**
 * Squelette responsive affiché durant le chargement ou le rafraîchissement
 * des résultats de la vue cartes.
 *
 * @param props Nombre de cartes fantômes à afficher.
 * @returns Grille de cartes de chargement accessible.
 */
function TaxAuthorityCardsSkeleton({
  count,
  label,
}: {
  count: number;
  label: string;
}): ReactElement {
  return (
    <>
      <p className="sr-only" role="status">
        {label}
      </p>
      <div
        className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
        aria-hidden="true"
      >
        {Array.from({ length: count }, (_, index) => (
          <div
            key={index}
            className="border-border/70 flex min-h-56 flex-col gap-4 rounded-sm border p-4"
          >
            <div className="flex items-start gap-3">
              <Skeleton className="h-12 w-20 shrink-0 rounded-sm" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-3 w-2/5" />
              </div>
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
            <Skeleton className="mt-auto h-4 w-3/4" />
          </div>
        ))}
      </div>
    </>
  );
}

TaxAuthoritiesList.displayName = 'TaxAuthoritiesList';
