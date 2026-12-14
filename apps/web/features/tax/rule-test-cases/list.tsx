'use client';

/**
 * Catalogue plateforme des scénarios de test des règles fiscales.
 *
 * La page orchestre les filtres documentés par l’API, les curseurs de
 * pagination, les références aux règles/jeux/pays, les deux présentations et
 * les mutations réservées aux jeux de règles en brouillon.
 *
 * @module features/tax/rule-test-cases/list
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import {
  Add01Icon,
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
  PlatformRuleTestCasesControllerListQuery,
  RuleResponse,
  RuleSetResponse,
  RuleTestCaseResponse,
} from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Skeleton } from '@/components/common/skeleton';
import { LoadingState } from '@/components/layout/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { DataTableFacetedFilter } from '@/components/tables/data-table-faceted-filter';
import { DataTablePagination } from '@/components/tables/data-table-pagination';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { useEnabledCountries } from '@/features/reference/hooks';
import {
  useDeleteTaxRuleTestCase,
  useTaxRuleSets,
  useTaxRules,
  useTaxRuleTestCases,
} from '@/features/tax/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { TaxRuleTestCaseCard } from './card';
import { TaxRuleTestCasesTable } from './table/table';

/** Requête initiale et taille standard des pages. */
const DEFAULT_QUERY: PlatformRuleTestCasesControllerListQuery = { limit: 25 };
/** Limites acceptées par les contrôles de pagination partagés. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];
/** Délai de debounce de la recherche distante. */
const SEARCH_DEBOUNCE_MS = 350;

/** Présentations offertes dans l’en-tête du catalogue. */
type TestCasesView = 'cards' | 'table';

/**
 * Présente les scénarios avec recherche, facettes, pagination et actions.
 *
 * @returns Page Tax avec chargement initial centré et états actualisés locaux.
 */
export function TaxRuleTestCasesList(): ReactElement {
  const t = useTranslations('admin.tax.ruleTestCases');
  const locale = useLocale();
  const [query, setQuery] = useState<PlatformRuleTestCasesControllerListQuery>(DEFAULT_QUERY);
  const [view, setView] = useState<TestCasesView>('cards');
  const [searchValue, setSearchValue] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [cursorHistory, setCursorHistory] = useState<Array<string | undefined>>([undefined]);
  const [deleting, setDeleting] = useState<RuleTestCaseResponse | null>(null);

  const testCasesQuery = useTaxRuleTestCases(query, { placeholderData: keepPreviousData });
  const rulesQuery = useTaxRules({ limit: 200 }, { placeholderData: keepPreviousData });
  const ruleSetsQuery = useTaxRuleSets({ limit: 200 }, { placeholderData: keepPreviousData });
  const countriesQuery = useEnabledCountries();
  const remove = useDeleteTaxRuleTestCase();

  const records = testCasesQuery.data?.items ?? [];
  const nextCursor = testCasesQuery.data?.nextCursor ?? null;
  const rules = useMemo(() => rulesQuery.data?.items ?? [], [rulesQuery.data?.items]);
  const ruleSets = useMemo(() => ruleSetsQuery.data?.items ?? [], [ruleSetsQuery.data?.items]);
  const countries = useMemo(() => countriesQuery.data ?? [], [countriesQuery.data]);
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rulesById = useMemo(() => new Map(rules.map((rule) => [rule.id, rule])), [rules]);
  const ruleSetsById = useMemo(
    () => new Map(ruleSets.map((ruleSet) => [ruleSet.id, ruleSet])),
    [ruleSets],
  );
  const countryByCode = useMemo(
    () => new Map(countries.map((country) => [country.code, country])),
    [countries],
  );

  const resetPagination = useCallback(() => {
    setPageIndex(0);
    setCursorHistory([undefined]);
  }, []);

  const updateQuery = useCallback(
    (changes: Partial<PlatformRuleTestCasesControllerListQuery>) => {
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

  const handleTableQueryChange = (nextQuery: PlatformRuleTestCasesControllerListQuery) => {
    updateQuery({
      q: nextQuery.q,
      ruleId: nextQuery.ruleId,
      ruleSetId: nextQuery.ruleSetId,
      limit: nextQuery.limit,
    });
  };

  const filterOptions = useMemo<FacetedFilterConfig[]>(() => {
    const ruleOptions = rules.map((rule: RuleResponse) => {
      const ruleSet = ruleSetsById.get(rule.ruleSetId);
      const country = ruleSet ? countryByCode.get(ruleSet.countryCode) : undefined;
      const countryName = country
        ? getLocalizedCountryName(
            country.code,
            locale,
            locale.startsWith('fr') ? country.nameFr : country.nameEn,
          )
        : (ruleSet?.countryCode ?? '');
      return {
        value: rule.id,
        label: [
          `${rule.obligationLabel} · ${rule.obligationCode}`,
          ruleSet ? `${ruleSet.name} · ${ruleSet.code} v${ruleSet.version}` : undefined,
          countryName || undefined,
        ]
          .filter(Boolean)
          .join(' · '),
        icon: File02Icon,
      };
    });
    const ruleSetOptions = ruleSets.map((ruleSet: RuleSetResponse) => {
      const country = countryByCode.get(ruleSet.countryCode);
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
        icon: File02Icon,
      };
    });

    return [
      {
        columnId: 'ruleId',
        title: t('filters.rule'),
        singleSelect: true,
        options: ruleOptions,
      },
      {
        columnId: 'ruleSetId',
        title: t('filters.ruleSet'),
        singleSelect: true,
        options: ruleSetOptions,
      },
    ];
  }, [countryByCode, locale, ruleSets, ruleSetsById, rules, t]);

  const openDetails = useCallback((id: string) => setOverlayTarget({ mode: 'view', id }), []);
  const editTestCase = useCallback((id: string) => setOverlayTarget({ mode: 'edit', id }), []);
  const testTestCase = useCallback(
    (id: string) => setOverlayTarget({ mode: 'edit', id, formView: 'test' }),
    [],
  );
  const createTestCase = useCallback(() => setOverlayTarget({ mode: 'create' }), []);

  const requestDelete = useCallback(
    (record: RuleTestCaseResponse) => {
      remove.reset();
      setDeleting(record);
    },
    [remove],
  );

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync({ id: deleting.id, idempotencyKey: crypto.randomUUID() });
      setDeleting(null);
    } catch {
      // L’erreur reste visible dans la confirmation ouverte.
    }
  };

  const clearFilters = () => {
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    searchTimeout.current = null;
    setSearchValue('');
    updateQuery({ q: undefined, ruleId: undefined, ruleSetId: undefined });
  };

  const handleCardFacetChange = (columnId: string, values: string[]) => {
    if (columnId === 'ruleId') updateQuery({ ruleId: values[0] });
    if (columnId === 'ruleSetId') updateQuery({ ruleSetId: values[0] });
  };

  const hasFilters = Boolean(searchValue.trim() || query.q || query.ruleId || query.ruleSetId);
  const isRefreshing =
    testCasesQuery.isFetching ||
    rulesQuery.isFetching ||
    ruleSetsQuery.isFetching ||
    countriesQuery.isFetching;
  const pageSize = query.limit ?? 25;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((left, right) => left - right);

  if (testCasesQuery.isPending && !testCasesQuery.data) {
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
          testCasesQuery.data
            ? [{ label: t('page.currentPageCount', { count: records.length }) }]
            : []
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
                void testCasesQuery.refetch();
                void rulesQuery.refetch();
                void ruleSetsQuery.refetch();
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
            <Button type="button" className="h-10 gap-2" onClick={createTestCase}>
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.create')}
            </Button>
          </div>
        }
      />

      {testCasesQuery.isError && (
        <ErrorState
          error={testCasesQuery.error}
          title={t('page.loadError')}
          onRetry={() => void testCasesQuery.refetch()}
          isPending={testCasesQuery.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {rulesQuery.isError && (
        <ErrorState
          error={rulesQuery.error}
          title={t('page.rulesError')}
          onRetry={() => void rulesQuery.refetch()}
          isPending={rulesQuery.isFetching}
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
        <ErrorState error={remove.error} retryable={false} variant="inline" className="mb-5" />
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
                  selectedValues={
                    filter.columnId === 'ruleId'
                      ? query.ruleId
                        ? [query.ruleId]
                        : []
                      : query.ruleSetId
                        ? [query.ruleSetId]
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

          {testCasesQuery.isFetching && !testCasesQuery.isError ? (
            <TestCaseCardsSkeleton label={t('page.loading')} />
          ) : records.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {records.map((record) => (
                <TaxRuleTestCaseCard
                  key={record.id}
                  record={record}
                  rule={rulesById.get(record.ruleId)}
                  ruleSet={ruleSetsById.get(record.ruleSetId)}
                  countries={countries}
                  actions={{
                    onView: openDetails,
                    onTest: testTestCase,
                    onEdit: editTestCase,
                    onDelete: requestDelete,
                    isPending: remove.isPending,
                  }}
                />
              ))}
            </div>
          ) : testCasesQuery.isError && !testCasesQuery.data ? null : (
            <EmptyState
              icon={File02Icon}
              title={hasFilters ? t('table.emptySearchTitle') : t('table.emptyTitle')}
              description={
                hasFilters ? t('table.emptySearchDescription') : t('table.emptyDescription')
              }
              action={
                hasFilters ? (
                  <Button type="button" variant="outline" onClick={clearFilters}>
                    {t('actions.clearFilters')}
                  </Button>
                ) : (
                  <Button type="button" className="gap-2" onClick={createTestCase}>
                    <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                    {t('actions.create')}
                  </Button>
                )
              }
            />
          )}

          {records.length > 0 && (
            <DataTablePagination
              paginationMode="cursor"
              pageIndex={pageIndex}
              pageSize={pageSize}
              pageSizeOptions={pageSizeOptions}
              hasNextPage={Boolean(nextCursor)}
              paginationLoading={testCasesQuery.isFetching}
              pageSizeLabel={t('pagination.limit')}
              pageLabel={t('pagination.page', { current: pageIndex + 1 })}
              onPageChange={handlePageChange}
              onPageSizeChange={(limit) => updateQuery({ limit })}
            />
          )}
        </>
      ) : testCasesQuery.isError && !testCasesQuery.data ? null : (
        <TaxRuleTestCasesTable
          data={records}
          query={query}
          nextCursor={nextCursor}
          rulesById={rulesById}
          ruleSetsById={ruleSetsById}
          countries={countries}
          facetedFilters={filterOptions}
          searchValue={searchValue}
          isLoading={!testCasesQuery.isError && testCasesQuery.isFetching}
          pageIndex={pageIndex}
          onQueryChange={handleTableQueryChange}
          onSearchChange={handleSearchChange}
          onPageChange={handlePageChange}
          onPageSizeChange={(limit) => updateQuery({ limit })}
          actions={{
            onView: openDetails,
            onTest: testTestCase,
            onEdit: editTestCase,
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
          deleting ? t('confirmations.delete.description', { label: deleting.name }) : undefined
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
 * Squelettes de cartes pendant le chargement ou le changement de filtre.
 *
 * @param props Libellé de statut accessible pour la grille.
 * @returns Trois cartes squelettiques conformes à la densité de la vue.
 */
function TestCaseCardsSkeleton({ label }: { label: string }): ReactElement {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label={label}>
      {Array.from({ length: 3 }, (_, index) => (
        <article
          key={index}
          className="border-border/60 flex min-w-0 flex-col gap-3 rounded-sm border p-4"
        >
          <div className="flex items-start gap-3">
            <Skeleton className="h-10 w-24 shrink-0 rounded-sm" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="size-8 rounded-md" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-12 w-full" />
        </article>
      ))}
    </div>
  );
}
