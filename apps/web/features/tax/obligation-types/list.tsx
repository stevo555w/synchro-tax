'use client';

/**
 * Pages de consultation des types d’obligations pour la plateforme et les
 * organisations.
 *
 * La portée plateforme utilise le catalogue complet et ses mutations
 * d’administration; la portée organisationnelle utilise exclusivement les
 * endpoints de types applicables à la session et reste en lecture seule.
 * Les deux vues partagent la recherche, la pagination curseur et le sélecteur
 * segmenté cartes/tableau. Les facettes de catalogue ne sont rendues que dans
 * la barre d’outils du tableau plateforme.
 */
import { useCallback, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import {
  Add01Icon,
  BankIcon,
  Calendar03Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Flag02Icon,
  Image01Icon,
  Menu01Icon,
  RefreshIcon,
  Search01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  ObligationTypesControllerListQuery,
  TaxObligationTypeResponse,
} from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { Skeleton } from '@/components/common/skeleton';
import { DataTableFacetedFilter } from '@/components/tables/data-table-faceted-filter';
import { DataTablePagination } from '@/components/tables/data-table-pagination';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { useDebounce } from '@/hooks/use-debounce';
import { useEnabledCountries } from '@/features/reference/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';

import {
  useDeleteTaxObligationType,
  useOrganizationTaxObligationTypes,
  useTaxObligationTypes,
  useUpdateTaxObligationType,
} from '../hooks';
import { TaxObligationTypeCard } from './card';
import { OrganizationTaxObligationTypeDetailsDialog } from './organization-details';
import { TaxObligationTypesTable } from './table/table';
import { TAX_OBLIGATION_FREQUENCIES } from './table/types';
import type { TaxObligationTypesTableQuery } from './table/types';

/** Modes de présentation accessibles pour les deux portées du catalogue. */
type CatalogueView = 'cards' | 'table';

/** Taille initiale des pages de listes et de cartes. */
const DEFAULT_QUERY: TaxObligationTypesTableQuery = { limit: 25 };
/** Options de taille de page partagées avec le tableau. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];

/** Props de portée et d’isolation du cache de la liste des types. */
export type TaxObligationTypesListProps =
  | {
      /** Catalogue plateforme administrable. */
      scope: 'platform';
      /** L’identifiant d’organisation ne s’applique pas au catalogue global. */
      organizationId?: never;
    }
  | {
      /** Catalogue des types actifs applicables à une organisation. */
      scope: 'organization';
      /** UUID utilisé uniquement pour isoler le cache client. */
      organizationId: string;
    };

/**
 * Affiche les types dans la portée indiquée et orchestre recherche, filtres,
 * pagination, bascule de présentation et, pour la plateforme, mutations
 * d’administration.
 *
 * Les requêtes plateforme et organisationnelle sont distinctes et exclusives :
 * le serveur déduit le tenant de la session, tandis que `organizationId` ne
 * sert qu’à partitionner le cache TanStack Query.
 *
 * @param props Portée de consultation et identifiant organisationnel éventuel.
 * @returns Page responsive avec chargement initial et squelettes de rafraîchissement adaptés à la vue.
 */
export function TaxObligationTypesList({
  scope,
  organizationId,
}: TaxObligationTypesListProps): ReactElement {
  const t = useTranslations('admin.tax.obligationTypes');
  const organizationT = useTranslations('tax.obligationTypes');
  const locale = useLocale();
  const [query, setQuery] = useState<TaxObligationTypesTableQuery>(DEFAULT_QUERY);
  const [view, setView] = useState<CatalogueView>('cards');
  const [searchValue, setSearchValue] = useState('');
  const [cardCursors, setCardCursors] = useState<Array<string | undefined>>([undefined]);
  const [deleting, setDeleting] = useState<TaxObligationTypeResponse | null>(null);
  const [deactivating, setDeactivating] = useState<TaxObligationTypeResponse | null>(null);
  const [organizationDetailsId, setOrganizationDetailsId] = useState<string | null>(null);

  const debouncedSearch = useDebounce(searchValue, 350);
  const cardSearchValue = searchValue.trim();
  const cardQueryValue =
    cardSearchValue === (query.q ?? '') ? query.q : debouncedSearch.trim() || undefined;
  const listQuery = view === 'cards' ? { ...query, q: cardQueryValue } : query;
  const platformList = useTaxObligationTypes(listQuery, {
    enabled: scope === 'platform',
    placeholderData: keepPreviousData,
  });
  const organizationListQuery = useMemo<ObligationTypesControllerListQuery>(
    () => ({
      limit: listQuery.limit,
      cursor: listQuery.cursor,
      q: listQuery.q,
    }),
    [listQuery.cursor, listQuery.limit, listQuery.q],
  );
  const organizationList = useOrganizationTaxObligationTypes(
    organizationId ?? '',
    organizationListQuery,
    {
      enabled: scope === 'organization' && Boolean(organizationId),
      placeholderData: keepPreviousData,
    },
  );
  const list = scope === 'platform' ? platformList : organizationList;
  const countries = useEnabledCountries();
  const update = useUpdateTaxObligationType();
  const remove = useDeleteTaxObligationType();
  const records = list.data?.items ?? [];
  const nextCursor = list.data?.nextCursor ?? null;

  const countryOptions = useMemo(() => countries.data ?? [], [countries.data]);
  const cardFilters = useMemo<FacetedFilterConfig[]>(() => {
    if (scope !== 'platform') return [];

    return [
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
      ...(countryOptions.length
        ? [
            {
              columnId: 'countryCode',
              title: t('filters.country'),
              singleSelect: true,
              options: countryOptions.map((country) => ({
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
            },
          ]
        : []),
    ];
  }, [countryOptions, locale, scope, t]);

  const resetCardPagination = useCallback(() => {
    setCardCursors([undefined]);
  }, []);

  const updateCardQuery = useCallback(
    (changes: Partial<TaxObligationTypesTableQuery>) => {
      setQuery((current) => ({ ...current, ...changes, cursor: undefined }));
      resetCardPagination();
    },
    [resetCardPagination],
  );

  const handleCardPageChange = useCallback(
    (targetPageIndex: number) => {
      const currentPageIndex = cardCursors.length - 1;
      const nextCursor = list.data?.nextCursor ?? undefined;
      if (
        targetPageIndex < 0 ||
        targetPageIndex > currentPageIndex + 1 ||
        (targetPageIndex > currentPageIndex && !nextCursor)
      ) {
        return;
      }

      const cursor = targetPageIndex > currentPageIndex ? nextCursor : cardCursors[targetPageIndex];
      setCardCursors((current) =>
        targetPageIndex > currentPageIndex
          ? [...current, cursor]
          : current.slice(0, targetPageIndex + 1),
      );
      setQuery((current) => ({ ...current, cursor }));
    },
    [cardCursors, list.data?.nextCursor],
  );

  const handleViewChange = (nextView: CatalogueView) => {
    if (nextView === view) return;
    setView(nextView);
    if (nextView === 'cards') setSearchValue(query.q ?? '');
    setQuery((current) => ({
      ...current,
      ...(nextView === 'table' ? { q: searchValue.trim() || undefined } : {}),
      cursor: undefined,
    }));
    resetCardPagination();
  };

  const openDetails = useCallback((id: string) => {
    setOverlayTarget({ mode: 'view', id });
  }, []);
  const openOrganizationDetails = useCallback((id: string) => {
    setOrganizationDetailsId(id);
  }, []);
  const editRecord = useCallback((id: string) => {
    setOverlayTarget({ mode: 'edit', id });
  }, []);

  const toggleActive = useCallback(
    async (record: TaxObligationTypeResponse) => {
      if (update.isPending) return;
      update.reset();
      if (record.isActive) {
        setDeactivating(record);
        return;
      }
      try {
        await update.mutateAsync({
          id: record.id,
          body: { isActive: true },
        });
      } catch {
        // L’erreur de mutation est présentée au-dessus du catalogue.
      }
    },
    [update],
  );

  const confirmDeactivate = async () => {
    if (!deactivating) return;
    try {
      await update.mutateAsync({
        id: deactivating.id,
        body: { isActive: false },
      });
      setDeactivating(null);
    } catch {
      // L’erreur reste visible dans la confirmation ouverte.
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync({ id: deleting.id });
      setDeleting(null);
    } catch {
      // L’erreur de suppression reste visible dans la confirmation ouverte.
    }
  };

  const onTableQueryChange = useCallback(
    (nextQuery: TaxObligationTypesTableQuery) => {
      setQuery(
        scope === 'platform'
          ? nextQuery
          : {
              limit: nextQuery.limit,
              cursor: nextQuery.cursor,
              q: nextQuery.q,
            },
      );
      resetCardPagination();
    },
    [resetCardPagination, scope],
  );

  const isFiltered = Boolean(
    searchValue.trim() ||
    listQuery.q ||
    (scope === 'platform' &&
      (query.countryCode || query.frequency || query.isActive !== undefined)),
  );
  const clearCardFilters = () => {
    setSearchValue('');
    updateCardQuery({
      q: undefined,
      countryCode: undefined,
      frequency: undefined,
      isActive: undefined,
    });
  };
  const handleCardFacetChange = (columnId: string, values: string[]) => {
    if (columnId === 'frequency') {
      const frequency = TAX_OBLIGATION_FREQUENCIES.find((item) => item === values[0]);
      updateCardQuery({ frequency });
    } else if (columnId === 'isActive') {
      const activeValue = values[0];
      updateCardQuery({
        isActive: activeValue === 'true' || activeValue === 'false' ? activeValue : undefined,
      });
    } else if (columnId === 'countryCode') {
      updateCardQuery({ countryCode: values[0] });
    }
  };
  const isRefreshing = list.isFetching || countries.isFetching;
  const activeCount = records.filter((record) => record.isActive).length;
  const pageSize = query.limit ?? 25;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((left, right) => left - right);

  if (list.isPending && !list.data) {
    return (
      <PageContainer as="main" size="wide" className="flex min-h-full flex-col">
        <LoadingState
          variant="centered"
          label={scope === 'platform' ? t('page.loading') : organizationT('page.loading')}
          description={
            scope === 'platform'
              ? t('page.loadingDescription')
              : organizationT('page.loadingDescription')
          }
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={scope === 'platform' ? t('page.title') : organizationT('page.title')}
        eyebrow={scope === 'platform' ? t('page.eyebrow') : organizationT('page.eyebrow')}
        eyebrowIcon={BankIcon}
        description={
          scope === 'platform' ? t('page.description') : organizationT('page.description')
        }
        className="mb-6"
        badges={[
          ...(list.data
            ? [
                {
                  label:
                    scope === 'platform'
                      ? t('page.currentPageCount', { count: records.length })
                      : organizationT('page.currentPageCount', { count: records.length }),
                },
                ...(scope === 'platform'
                  ? [
                      {
                        label: t('page.activeOnPage', { count: activeCount }),
                      },
                    ]
                  : []),
              ]
            : []),
        ]}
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
                onClick={() => handleViewChange('cards')}
              >
                <HugeiconsIcon icon={Image01Icon} className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant={view === 'table' ? 'secondary' : 'ghost'}
                className="h-9 min-w-10 px-2"
                aria-pressed={view === 'table'}
                aria-label={t('actions.tableView')}
                onClick={() => handleViewChange('table')}
              >
                <HugeiconsIcon icon={Menu01Icon} className="size-4" aria-hidden />
              </Button>
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2"
              onClick={() => {
                void list.refetch();
                if (scope === 'platform') void countries.refetch();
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
            {scope === 'platform' ? (
              <Button
                type="button"
                className="h-10 gap-2"
                onClick={() => setOverlayTarget({ mode: 'create' })}
              >
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                {t('actions.create')}
              </Button>
            ) : null}
          </div>
        }
      />

      {list.isError && (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {scope === 'platform' && countries.isError && (
        <ErrorState
          error={countries.error}
          onRetry={() => void countries.refetch()}
          isPending={countries.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {update.isError && !deactivating && (
        <ErrorState
          error={update.error}
          retryable={false}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}

      {view === 'cards' && (
        <div className="mb-5 space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full min-w-0 flex-1 sm:max-w-lg">
              <div className="relative">
                <HugeiconsIcon
                  icon={Search01Icon}
                  className="text-muted-foreground inset-s-1 absolute top-1/2 size-4 -translate-y-1/2"
                  aria-hidden
                />
                <Input
                  value={searchValue}
                  onChange={(event) => {
                    setSearchValue(event.target.value);
                    setQuery((current) => ({ ...current, cursor: undefined }));
                    resetCardPagination();
                  }}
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
                    onClick={() => {
                      setSearchValue('');
                      updateCardQuery({ q: undefined });
                    }}
                  >
                    <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
            </div>
            {!list.isPending && !list.isPlaceholderData && !list.isError && (
              <p className="text-muted-foreground text-sm">
                {scope === 'platform'
                  ? t('page.currentPageCount', { count: records.length })
                  : organizationT('page.currentPageCount', { count: records.length })}
              </p>
            )}
          </div>
          {scope === 'platform' && (
            <div className="flex flex-wrap items-center gap-2">
              {cardFilters.map((filter) => (
                <DataTableFacetedFilter
                  key={filter.columnId}
                  title={filter.title}
                  options={filter.options}
                  singleSelect
                  selectedValues={
                    filter.columnId === 'frequency'
                      ? query.frequency
                        ? [query.frequency]
                        : []
                      : filter.columnId === 'isActive'
                        ? query.isActive === undefined
                          ? []
                          : [query.isActive]
                        : query.countryCode
                          ? [query.countryCode]
                          : []
                  }
                  onFacetChange={(values) => handleCardFacetChange(filter.columnId, values)}
                />
              ))}
              {isFiltered && (
                <Button type="button" variant="ghost" size="sm" onClick={clearCardFilters}>
                  {t('actions.clearFilters')}
                </Button>
              )}
            </div>
          )}
          {scope === 'organization' && isFiltered && (
            <div className="flex justify-end">
              <Button type="button" variant="ghost" size="sm" onClick={clearCardFilters}>
                {t('actions.clearFilters')}
              </Button>
            </div>
          )}
        </div>
      )}

      {view === 'table' ? (
        <TaxObligationTypesTable
          key={`obligation-types-table-${scope}`}
          scope={scope}
          data={records}
          query={query}
          nextCursor={nextCursor}
          isLoading={!list.isError && list.isFetching}
          onQueryChange={onTableQueryChange}
          onViewDetails={scope === 'organization' ? openOrganizationDetails : undefined}
          countries={countryOptions}
          actions={
            scope === 'platform'
              ? {
                  onViewDetails: openDetails,
                  onEdit: editRecord,
                  onDelete: (id) => {
                    const record = records.find((item) => item.id === id);
                    if (record) {
                      remove.reset();
                      setDeleting(record);
                    }
                  },
                  onToggleActive: (record) => void toggleActive(record),
                  isUpdating: update.isPending,
                }
              : undefined
          }
        />
      ) : list.isFetching && !list.isError ? (
        <ObligationTypeCardsSkeleton
          label={scope === 'platform' ? t('page.loading') : organizationT('page.loading')}
        />
      ) : records.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {records.map((record) => (
            <TaxObligationTypeCard
              key={record.id}
              record={record}
              onViewDetails={scope === 'organization' ? openOrganizationDetails : undefined}
              actions={
                scope === 'platform'
                  ? {
                      isUpdating: update.isPending,
                      onViewDetails: openDetails,
                      onEdit: editRecord,
                      onDelete: (id) => {
                        remove.reset();
                        setDeleting(records.find((item) => item.id === id) ?? record);
                      },
                      onToggleActive: (item) => void toggleActive(item),
                    }
                  : undefined
              }
            />
          ))}
        </div>
      ) : list.isError && !list.data ? null : (
        <EmptyState
          icon={BankIcon}
          title={t(isFiltered ? 'table.emptySearchTitle' : 'table.emptyTitle')}
          description={
            scope === 'platform'
              ? t(isFiltered ? 'table.emptySearchDescription' : 'table.emptyDescription')
              : organizationT(isFiltered ? 'page.emptySearchDescription' : 'page.emptyDescription')
          }
          action={
            !isFiltered && scope === 'platform' ? (
              <Button
                type="button"
                onClick={() => setOverlayTarget({ mode: 'create' })}
                className="gap-2"
              >
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                {t('actions.create')}
              </Button>
            ) : undefined
          }
        />
      )}
      {view === 'cards' && records.length > 0 && (
        <DataTablePagination
          paginationMode="cursor"
          pageIndex={cardCursors.length - 1}
          pageSize={pageSize}
          pageSizeOptions={pageSizeOptions}
          hasNextPage={Boolean(nextCursor)}
          paginationLoading={list.isFetching}
          pageSizeLabel={t('pagination.limit')}
          pageLabel={t('pagination.page', { current: cardCursors.length })}
          onPageChange={handleCardPageChange}
          onPageSizeChange={(limit) => updateCardQuery({ limit })}
        />
      )}

      {scope === 'organization' && organizationId && organizationDetailsId ? (
        <OrganizationTaxObligationTypeDetailsDialog
          organizationId={organizationId}
          id={organizationDetailsId}
          onClose={() => setOrganizationDetailsId(null)}
        />
      ) : null}

      {scope === 'platform' ? (
        <>
          <ConfirmDialog
            open={Boolean(deleting)}
            onOpenChange={(open) => {
              if (!open && !remove.isPending) setDeleting(null);
            }}
            onConfirm={confirmDelete}
            isPending={remove.isPending}
            title={t('confirmDelete.title')}
            description={t('confirmDelete.description', { label: deleting?.label ?? '' })}
            confirmLabel={t('actions.delete')}
            cancelLabel={t('actions.cancel')}
            variant="destructive"
          >
            {remove.isError && (
              <ErrorState error={remove.error} retryable={false} variant="compact" />
            )}
          </ConfirmDialog>

          <ConfirmDialog
            open={Boolean(deactivating)}
            onOpenChange={(open) => {
              if (!open && !update.isPending) setDeactivating(null);
            }}
            onConfirm={confirmDeactivate}
            isPending={update.isPending}
            title={t('confirmDeactivate.title')}
            description={t('confirmDeactivate.description', {
              label: deactivating?.label ?? '',
            })}
            confirmLabel={t('actions.deactivate')}
            cancelLabel={t('actions.cancel')}
            variant="destructive"
          >
            {update.isError && (
              <ErrorState error={update.error} retryable={false} variant="compact" />
            )}
          </ConfirmDialog>
        </>
      ) : null}
    </PageContainer>
  );
}

TaxObligationTypesList.displayName = 'TaxObligationTypesList';

/**
 * Squelette de grille calqué sur la carte d’un type d’obligation.
 *
 * @param label Annonce accessible du chargement en arrière-plan.
 * @returns Une grille de cartes placeholder.
 */
function ObligationTypeCardsSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: 3 }, (_, index) => (
        <article
          key={index}
          aria-hidden="true"
          className="bg-card/20 border-border/70 flex min-w-0 flex-col overflow-hidden rounded-sm border shadow-sm"
        >
          <header className="flex min-w-0 items-start gap-3 p-3">
            <Skeleton className="size-12 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="size-8 shrink-0 rounded-md" />
          </header>
          <div className="flex gap-2 px-3">
            <Skeleton className="h-6 w-16 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
          <div className="flex-1 space-y-3 p-3">
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-4/5" />
            </div>
            <div className="border-border/70 space-y-2 border-t pt-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-4 w-3/4" />
          </div>
          <footer className="border-border/70 bg-muted/20 flex items-center justify-between gap-3 border-t px-4 py-3">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-28 rounded-md" />
          </footer>
        </article>
      ))}
    </div>
  );
}
