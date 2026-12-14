'use client';

/**
 * Catalogue plateforme des règles fiscales.
 *
 * Cette page orchestre la recherche, les filtres autorisés par l’API,
 * l’historique de curseurs, les vues cartes/tableau et les mutations. Les
 * métadonnées des jeux et obligations sont chargées une fois pour résoudre
 * les références sans requête par ligne dans le cas nominal.
 *
 * @module features/tax/rules/list
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import {
  Add01Icon,
  BankIcon,
  Cancel01Icon,
  File02Icon,
  Image01Icon,
  Menu01Icon,
  RefreshIcon,
  Search01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  PlatformRulesControllerListQuery,
  RuleResponse,
  RuleSetResponse,
  TaxObligationTypeResponse,
} from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Skeleton } from '@/components/common/skeleton';
import { DataTableFacetedFilter } from '@/components/tables/data-table-faceted-filter';
import { DataTablePagination } from '@/components/tables/data-table-pagination';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { LoadingState } from '@/components/layout/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useEnabledCountries } from '@/features/reference/hooks';
import {
  useDeleteTaxRule,
  useAllTaxObligationTypes,
  useAllTaxRuleSets,
  useTaxRules,
} from '@/features/tax/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { TaxRuleCard } from './card';
import { TaxRulesTable } from './table/table';

/** Requête initiale et taille standard des pages. */
const DEFAULT_QUERY: PlatformRulesControllerListQuery = { limit: 25 };
/** Limites acceptées par le contrat API et la pagination partagée. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];
/** Délai commun des recherches distantes dans les deux présentations. */
const SEARCH_DEBOUNCE_MS = 350;

/** Modes de présentation disponibles pour le catalogue. */
type RulesView = 'cards' | 'table';

/**
 * Présente les règles plateforme sous forme de cartes ou de tableau, avec
 * recherche et facettes distantes partagées entre les deux vues.
 *
 * @returns Page Tax avec chargement initial centré et squelettes de contenu
 *   adaptés aux actualisations.
 */
export function TaxRulesList(): ReactElement {
  const t = useTranslations('admin.tax.rules');
  const locale = useLocale();
  const [query, setQuery] = useState<PlatformRulesControllerListQuery>(DEFAULT_QUERY);
  const [view, setView] = useState<RulesView>('cards');
  const [searchValue, setSearchValue] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [cursorHistory, setCursorHistory] = useState<Array<string | undefined>>([undefined]);
  const [deleting, setDeleting] = useState<RuleResponse | null>(null);

  const rules = useTaxRules(query, { placeholderData: keepPreviousData });
  const ruleSetsQuery = useAllTaxRuleSets({}, { placeholderData: keepPreviousData });
  const obligationTypesQuery = useAllTaxObligationTypes({}, { placeholderData: keepPreviousData });
  const countriesQuery = useEnabledCountries();
  const remove = useDeleteTaxRule();

  const records = rules.data?.items ?? [];
  const nextCursor = rules.data?.nextCursor ?? null;
  const ruleSets = useMemo(() => ruleSetsQuery.data ?? [], [ruleSetsQuery.data]);
  const obligationTypes = useMemo(
    () => obligationTypesQuery.data ?? [],
    [obligationTypesQuery.data],
  );
  const obligationTypesById = useMemo(
    () =>
      new Map(
        obligationTypes.map((obligationType: TaxObligationTypeResponse) => [
          obligationType.id,
          obligationType,
        ]),
      ),
    [obligationTypes],
  );
  const countries = useMemo(() => countriesQuery.data ?? [], [countriesQuery.data]);
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ruleSetsById = useMemo(
    () => new Map(ruleSets.map((ruleSet) => [ruleSet.id, ruleSet])),
    [ruleSets],
  );
  const countryByCode = useMemo(
    () => new Map(countries.map((country) => [country.code, country])),
    [countries],
  );
  const authorityById = useMemo(
    () =>
      new Map(
        obligationTypes.flatMap((obligationType) =>
          obligationType.authority
            ? [[obligationType.authority.id, obligationType.authority] as const]
            : [],
        ),
      ),
    [obligationTypes],
  );

  const resetPagination = useCallback(() => {
    setPageIndex(0);
    setCursorHistory([undefined]);
  }, []);

  const updateQuery = useCallback(
    (changes: Partial<PlatformRulesControllerListQuery>) => {
      setQuery((current) => ({ ...current, ...changes, cursor: undefined }));
      resetPagination();
    },
    [resetPagination],
  );

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchValue(value);
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
      searchTimeout.current = setTimeout(() => {
        updateQuery({ q: value.trim() || undefined });
        searchTimeout.current = null;
      }, SEARCH_DEBOUNCE_MS);
    },
    [updateQuery],
  );

  useEffect(
    () => () => {
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
    },
    [],
  );

  const handlePageChange = useCallback(
    (targetPageIndex: number) => {
      if (
        targetPageIndex < 0 ||
        targetPageIndex > pageIndex + 1 ||
        (targetPageIndex > pageIndex && !nextCursor)
      ) {
        return;
      }

      const cursor =
        targetPageIndex > pageIndex ? (nextCursor ?? undefined) : cursorHistory[targetPageIndex];
      if (targetPageIndex > pageIndex && cursor) {
        setCursorHistory((current) => {
          const next = [...current];
          next[targetPageIndex] = cursor;
          return next;
        });
      }
      setPageIndex(targetPageIndex);
      setQuery((current) => ({ ...current, cursor }));
    },
    [cursorHistory, nextCursor, pageIndex],
  );

  const handlePageSizeChange = (limit: number) => updateQuery({ limit });
  const handleTableQueryChange = (nextQuery: PlatformRulesControllerListQuery) => {
    updateQuery({
      q: nextQuery.q,
      ruleSetId: nextQuery.ruleSetId,
      obligationTypeId: nextQuery.obligationTypeId,
      limit: nextQuery.limit,
    });
  };

  const filterOptions = useMemo<FacetedFilterConfig[]>(() => {
    const ruleSetOptions = ruleSets.map((ruleSet: RuleSetResponse) => {
      const country = countryByCode.get(ruleSet.countryCode);
      const authority = ruleSet.authorityId ? authorityById.get(ruleSet.authorityId) : undefined;
      const countryName = country
        ? getLocalizedCountryName(
            country.code,
            locale,
            locale.startsWith('fr') ? country.nameFr : country.nameEn,
          )
        : ruleSet.countryCode;
      return {
        value: ruleSet.id,
        label: `${ruleSet.name} · ${ruleSet.code} v${ruleSet.version} · ${countryName}`,
        icon: BankIcon,
        imageUrl: authority?.logoUrl ?? country?.logoUrl ?? undefined,
        fallbackImageUrls: [country?.logoUrl].filter((logoUrl): logoUrl is string =>
          Boolean(logoUrl),
        ),
      };
    });
    const obligationOptions = obligationTypes.map((obligationType) => {
      const country = obligationType.countryCode
        ? countryByCode.get(obligationType.countryCode)
        : obligationType.authority
          ? countryByCode.get(obligationType.authority.countryCode)
          : undefined;
      return {
        value: obligationType.id,
        label: `${obligationType.label} · ${obligationType.code}`,
        icon: BankIcon,
        imageUrl:
          obligationType.logoUrl ??
          obligationType.authority?.logoUrl ??
          country?.logoUrl ??
          undefined,
        fallbackImageUrl: obligationType.logoUrl
          ? (obligationType.authority?.logoUrl ?? undefined)
          : undefined,
        fallbackImageUrls: [country?.logoUrl].filter((logoUrl): logoUrl is string =>
          Boolean(logoUrl),
        ),
      };
    });

    return [
      {
        columnId: 'ruleSetId',
        title: t('filters.ruleSet'),
        singleSelect: true,
        options: ruleSetOptions,
        isLoading: ruleSetsQuery.isFetching,
      },
      {
        columnId: 'obligationTypeId',
        title: t('filters.obligationType'),
        singleSelect: true,
        options: obligationOptions,
        isLoading: obligationTypesQuery.isFetching,
      },
    ];
  }, [
    countryByCode,
    authorityById,
    locale,
    obligationTypes,
    obligationTypesQuery.isFetching,
    ruleSets,
    ruleSetsQuery.isFetching,
    t,
  ]);

  const openDetails = useCallback((id: string) => {
    setOverlayTarget({ mode: 'view', id });
  }, []);
  const editRule = useCallback((id: string) => {
    setOverlayTarget({ mode: 'edit', id });
  }, []);
  const createRule = useCallback(() => {
    setOverlayTarget({ mode: 'create' });
  }, []);

  const requestDelete = useCallback(
    (record: RuleResponse) => {
      remove.reset();
      setDeleting(record);
    },
    [remove],
  );

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync({ id: deleting.id });
      setDeleting(null);
    } catch {
      // L’erreur de mutation reste visible dans la confirmation ouverte.
    }
  };

  const clearFilters = () => {
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = null;
    setSearchValue('');
    updateQuery({ q: undefined, ruleSetId: undefined, obligationTypeId: undefined });
  };
  const handleCardFacetChange = (columnId: string, values: string[]) => {
    if (columnId === 'ruleSetId') updateQuery({ ruleSetId: values[0] });
    if (columnId === 'obligationTypeId') updateQuery({ obligationTypeId: values[0] });
  };

  const hasFilters = Boolean(
    searchValue.trim() || query.q || query.ruleSetId || query.obligationTypeId,
  );
  const isRefreshing =
    rules.isFetching ||
    ruleSetsQuery.isFetching ||
    obligationTypesQuery.isFetching ||
    countriesQuery.isFetching;
  const pageSize = query.limit ?? 25;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((left, right) => left - right);

  if (rules.isPending && !rules.data) {
    return (
      <PageContainer as="main" size="wide" className="flex min-h-full flex-col">
        <LoadingState
          variant="centered"
          label={t('page.loading')}
          description={t('page.loadingDescription')}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={File02Icon}
        description={t('page.description')}
        className="mb-6"
        badges={
          rules.data ? [{ label: t('page.currentPageCount', { count: records.length }) }] : []
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
                onClick={() => setView('cards')}
              >
                <HugeiconsIcon icon={Image01Icon} className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant={view === 'table' ? 'secondary' : 'ghost'}
                className="h-9 min-w-10 px-2"
                aria-pressed={view === 'table'}
                aria-label={t('actions.tableView')}
                onClick={() => setView('table')}
              >
                <HugeiconsIcon icon={Menu01Icon} className="size-4" aria-hidden />
              </Button>
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2"
              onClick={() => {
                void rules.refetch();
                void ruleSetsQuery.refetch();
                void obligationTypesQuery.refetch();
                void countriesQuery.refetch();
              }}
              disabled={isRefreshing}
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRefreshing ? 'size-4 motion-safe:animate-spin' : 'size-4'}
                aria-hidden
              />
              {isRefreshing ? t('actions.refreshing') : t('actions.refresh')}
            </Button>
            <Button type="button" className="h-10 gap-2" onClick={createRule}>
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.create')}
            </Button>
          </div>
        }
      />

      {rules.isError && (
        <ErrorState
          error={rules.error}
          title={t('page.loadError')}
          onRetry={() => void rules.refetch()}
          isPending={rules.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {ruleSetsQuery.isError && (
        <ErrorState
          error={ruleSetsQuery.error}
          title={t('page.ruleSetsError')}
          onRetry={() => void ruleSetsQuery.refetch()}
          isPending={ruleSetsQuery.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {obligationTypesQuery.isError && (
        <ErrorState
          error={obligationTypesQuery.error}
          title={t('page.obligationTypesError')}
          onRetry={() => void obligationTypesQuery.refetch()}
          isPending={obligationTypesQuery.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {countriesQuery.isError && (
        <ErrorState
          error={countriesQuery.error}
          title={t('page.countriesError')}
          onRetry={() => void countriesQuery.refetch()}
          isPending={countriesQuery.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {remove.isError && !deleting && (
        <ErrorState
          error={remove.error}
          retryable={false}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {view === 'cards' ? (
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
                {searchValue && (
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
                )}
              </div>
              <p className="text-muted-foreground shrink-0 text-sm">
                {t('page.currentPageCount', { count: records.length })}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {filterOptions.map((filter) => (
                <DataTableFacetedFilter
                  key={filter.columnId}
                  title={filter.title}
                  options={filter.options}
                  singleSelect
                  isLoading={filter.isLoading}
                  selectedValues={
                    filter.columnId === 'ruleSetId'
                      ? query.ruleSetId
                        ? [query.ruleSetId]
                        : []
                      : query.obligationTypeId
                        ? [query.obligationTypeId]
                        : []
                  }
                  onFacetChange={(values) => handleCardFacetChange(filter.columnId, values)}
                />
              ))}
              {hasFilters && (
                <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                  {t('actions.clearFilters')}
                </Button>
              )}
            </div>
          </div>

          {rules.isFetching && !rules.isError ? (
            <RuleCardsSkeleton label={t('page.loading')} />
          ) : records.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {records.map((record) => (
                <TaxRuleCard
                  key={record.id}
                  record={record}
                  ruleSet={ruleSetsById.get(record.ruleSetId)}
                  countries={countries}
                  obligationType={obligationTypesById.get(record.obligationTypeId)}
                  actions={{
                    onView: openDetails,
                    onEdit: editRule,
                    onDelete: requestDelete,
                    isPending: remove.isPending,
                  }}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={BankIcon}
              title={hasFilters ? t('table.emptySearchTitle') : t('table.emptyTitle')}
              description={
                hasFilters ? t('table.emptySearchDescription') : t('table.emptyDescription')
              }
              actionLabel={hasFilters ? t('actions.clearFilters') : t('actions.create')}
              onAction={hasFilters ? clearFilters : createRule}
            />
          )}

          <DataTablePagination
            paginationMode="cursor"
            pageIndex={pageIndex}
            pageSize={pageSize}
            pageSizeOptions={pageSizeOptions}
            hasNextPage={Boolean(nextCursor)}
            paginationLoading={rules.isFetching}
            pageSizeLabel={t('pagination.limit')}
            pageLabel={t('pagination.page', { current: pageIndex + 1 })}
            onPageChange={handlePageChange}
            onPageSizeChange={handlePageSizeChange}
          />
        </>
      ) : (
        <TaxRulesTable
          data={records}
          query={query}
          nextCursor={nextCursor}
          ruleSetsById={ruleSetsById}
          obligationTypesById={obligationTypesById}
          countries={countries}
          facetedFilters={filterOptions}
          searchValue={searchValue}
          isLoading={!rules.isError && rules.isFetching}
          pageIndex={pageIndex}
          onQueryChange={handleTableQueryChange}
          onSearchChange={handleSearchChange}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
          actions={{
            onView: openDetails,
            onEdit: editRule,
            onDelete: requestDelete,
            isPending: remove.isPending,
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleting(null);
        }}
        onConfirm={confirmDelete}
        title={t('confirmations.delete.title')}
        description={
          deleting
            ? t('confirmations.delete.description', { label: deleting.obligationLabel })
            : undefined
        }
        confirmLabel={t('actions.delete')}
        cancelLabel={t('actions.cancel')}
        variant="destructive"
        isPending={remove.isPending}
      >
        {remove.isError && (
          <ErrorState
            error={remove.error}
            retryable={false}
            variant="compact"
            className="max-w-none"
          />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}

/**
 * Squelettes de cartes conservant la grille pendant le chargement d’une page
 * ou d’un changement de filtre.
 *
 * @param props Libellé accessible de l’état de chargement.
 * @returns Grille squelettique sans remplacement plein écran de la page.
 */
function RuleCardsSkeleton({ label }: { label: string }): ReactElement {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label={label}>
      {Array.from({ length: 3 }, (_, index) => (
        <article
          key={index}
          className="border-border/70 flex min-w-0 flex-col gap-4 rounded-xl border p-4"
        >
          <div className="flex items-start gap-3">
            <Skeleton className="h-11 w-24 shrink-0 rounded-sm" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-6 w-28 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-9 w-full" />
        </article>
      ))}
    </div>
  );
}

TaxRulesList.displayName = 'TaxRulesList';
