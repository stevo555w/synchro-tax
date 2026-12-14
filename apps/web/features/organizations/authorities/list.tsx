'use client';

/**
 * Liste les rattachements d'une organisation en table ou en cartes.
 * La présentation est locale; le parent conserve la responsabilité du
 * chargement réseau et de l'ouverture des fiches.
 *
 * @module features/organizations/authorities/table/list
 */

import { useMemo, useState } from 'react';
import {
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Globe02Icon,
  GridViewIcon,
  Search01Icon,
  TableIcon,
  Building03Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { Skeleton } from '@workspace/ui/components/skeleton';
import { DataTablePagination } from '@/components/tables/data-table-pagination';
import { DataTableFacetedFilter } from '@/components/tables/data-table-faceted-filter';

import { OrganizationAuthoritiesTable } from './table/table';
import type {
  OrganizationAuthoritiesQuery,
  OrganizationAuthoritiesTableProps,
  OrganizationAuthorityRow,
} from './table/types';
import { OrganizationAuthorityCard } from './card';

type AuthorityView = 'table' | 'cards';

function AuthorityViewToggle({
  view,
  onChange,
}: {
  view: AuthorityView;
  onChange: (view: AuthorityView) => void;
}) {
  const t = useTranslations('admin.organizationAudits.authorities');
  return (
    <div
      className="border-border flex shrink-0 items-center rounded-lg border"
      role="group"
      aria-label={t('viewLabel')}
    >
      <Button
        type="button"
        variant={view === 'cards' ? 'secondary' : 'ghost'}
        className="h-9 min-w-10 px-2"
        aria-pressed={view === 'cards'}
        aria-label={t('views.cards')}
        onClick={() => onChange('cards')}
      >
        <HugeiconsIcon icon={GridViewIcon} className="size-4" aria-hidden />
      </Button>
      <Button
        type="button"
        variant={view === 'table' ? 'secondary' : 'ghost'}
        className="h-9 min-w-10 px-2"
        aria-pressed={view === 'table'}
        aria-label={t('views.table')}
        onClick={() => onChange('table')}
      >
        <HugeiconsIcon icon={TableIcon} className="size-4" aria-hidden />
      </Button>
    </div>
  );
}

/**
 * Affiche les administrations rattachées dans une vue choisie par
 * l'utilisateur, avec recherche locale sur leurs références associées.
 *
 * @param props Données de l'API et interaction de consultation.
 * @returns Recherche, sélecteur de vue et table ou grille de cartes.
 */
export function OrganizationAuthoritiesList({
  data,
  isLoading = false,
  onRowClick,
  query = {},
  nextCursor = null,
  pageIndex: controlledPageIndex,
  onPageChange,
  onPageSizeChange,
  onQueryChange,
  searchValue: controlledSearchValue,
  onSearchChange,
}: OrganizationAuthoritiesTableProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.authorities');
  const auditT = useTranslations('admin.organizationAudits');
  const [view, setView] = useState<AuthorityView>('cards');
  const [internalSearch, setInternalSearch] = useState('');
  const search = controlledSearchValue ?? internalSearch;
  const handleSearchChange = onSearchChange ?? setInternalSearch;
  const [internalPageIndex, setInternalPageIndex] = useState(0);
  const pageIndex = controlledPageIndex ?? internalPageIndex;
  const [internalPageSize, setInternalPageSize] = useState(query.limit ?? 50);
  const pageSize = query.limit ?? internalPageSize;
  const setPageIndex = onPageChange ?? setInternalPageIndex;
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredData = useMemo(
    () =>
      normalizedSearch
        ? data.filter((authority) => matchesAuthority(authority, normalizedSearch))
        : data,
    [data, normalizedSearch],
  );
  const pageCount = Math.max(1, Math.ceil(filteredData.length / pageSize));
  const activePageIndex = controlledPageIndex ?? pageIndex;
  const visibleData =
    controlledPageIndex === undefined
      ? filteredData.slice(activePageIndex * pageSize, (activePageIndex + 1) * pageSize)
      : filteredData;

  const facetedFilters = [
    {
      columnId: 'status',
      title: t('columns.status'),
      singleSelect: true,
      options: [
        { value: 'active', label: t('statuses.active'), icon: CheckmarkCircle02Icon },
        { value: 'suspended', label: t('statuses.suspended'), icon: CheckmarkCircle02Icon },
        { value: 'deregistered', label: t('statuses.deregistered'), icon: CheckmarkCircle02Icon },
      ],
    },
    {
      columnId: 'kind',
      title: t('columns.kind'),
      singleSelect: true,
      options: [
        { value: 'tax', label: t('kinds.tax'), icon: Globe02Icon },
        { value: 'customs', label: t('kinds.customs'), icon: Globe02Icon },
        { value: 'social_security', label: t('kinds.social_security'), icon: Globe02Icon },
        { value: 'treasury', label: t('kinds.treasury'), icon: Building03Icon },
        { value: 'other', label: t('kinds.other'), icon: Building03Icon },
      ],
    },
    {
      columnId: 'isPrimary',
      title: t('columns.primary'),
      singleSelect: true,
      options: [
        { value: 'true', label: t('primary'), icon: CheckmarkCircle02Icon },
        { value: 'false', label: t('secondary'), icon: CheckmarkCircle02Icon },
      ],
    },
  ];

  return (
    <div className="space-y-4">
      {view === 'cards' && (
        <div className="mb-5 space-y-3">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full min-w-0 flex-1 sm:max-w-lg">
              <HugeiconsIcon
                icon={Search01Icon}
                className="text-muted-foreground absolute left-1 top-1/2 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(event) => {
                  handleSearchChange(event.currentTarget.value);
                  setPageIndex(0);
                }}
                placeholder={t('searchPlaceholder')}
                aria-label={t('searchPlaceholder')}
                className="border-input focus-visible:border-primary h-10 w-full rounded-none border-x-0 border-b border-t-0 bg-transparent pe-9 ps-8 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
              />
              {search && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-0 top-1 size-8 rounded-full"
                  onClick={() => {
                    handleSearchChange('');
                    setPageIndex(0);
                  }}
                  aria-label={t('clearSearch')}
                >
                  <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
                </Button>
              )}
            </div>
            <AuthorityViewToggle view={view} onChange={setView} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {facetedFilters.map((filter) => (
              <DataTableFacetedFilter
                key={filter.columnId}
                title={filter.title}
                options={filter.options}
                singleSelect
                selectedValues={
                  filter.columnId === 'status'
                    ? query.status
                      ? [query.status]
                      : []
                    : filter.columnId === 'kind'
                      ? query.kind
                        ? [query.kind]
                        : []
                      : query.isPrimary
                        ? [query.isPrimary]
                        : []
                }
                onFacetChange={(values) => {
                  if (filter.columnId === 'status') {
                    onQueryChange?.({
                      ...query,
                      cursor: undefined,
                      status: values[0] as OrganizationAuthoritiesQuery['status'],
                    });
                  } else if (filter.columnId === 'kind') {
                    onQueryChange?.({
                      ...query,
                      cursor: undefined,
                      kind: values[0] as OrganizationAuthoritiesQuery['kind'],
                    });
                  } else {
                    onQueryChange?.({
                      ...query,
                      cursor: undefined,
                      isPrimary: values[0] as OrganizationAuthoritiesQuery['isPrimary'],
                    });
                  }
                }}
              />
            ))}
            {(query.status || query.kind || query.isPrimary || search) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  handleSearchChange('');
                  onQueryChange?.({
                    limit: query.limit,
                  });
                }}
              >
                {t('clearFilters')}
              </Button>
            )}
          </div>
        </div>
      )}

      {isLoading && view === 'cards' ? (
        <AuthorityCardsSkeleton label={t('loading')} />
      ) : view === 'table' ? (
        <OrganizationAuthoritiesTable
          data={filteredData}
          isLoading={isLoading}
          onRowClick={onRowClick}
          emptyTitle={data.length === 0 ? t('emptyTitle') : t('noSearchResults')}
          emptyDescription={
            data.length === 0 ? t('emptyDescription') : t('noSearchResultsDescription')
          }
          searchValue={search}
          searchPlaceholder={t('searchPlaceholder')}
          onSearchChange={(value) => {
            setSearch(value);
            setPageIndex(0);
          }}
          extraActions={<AuthorityViewToggle view={view} onChange={setView} />}
          pageSize={pageSize}
          query={query}
          nextCursor={nextCursor}
          pageIndex={activePageIndex}
          onPageChange={setPageIndex}
          onQueryChange={onQueryChange}
          facetedFilters={facetedFilters}
          onPageSizeChange={(size) => {
            onPageSizeChange?.(size);
            if (!onPageSizeChange) setInternalPageSize(size);
            setPageIndex(0);
          }}
        />
      ) : filteredData.length === 0 ? (
        <div
          role="status"
          className="bg-card border-border/70 rounded-xl border border-dashed px-5 py-10 text-center"
        >
          <h3 className="font-semibold">
            {data.length === 0 ? t('emptyTitle') : t('noSearchResults')}
          </h3>
          <p className="text-muted-foreground mx-auto mt-1 max-w-md text-sm">
            {data.length === 0 ? t('emptyDescription') : t('noSearchResultsDescription')}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleData.map((authority) => (
            <OrganizationAuthorityCard
              key={authority.id}
              authority={authority}
              unavailable={auditT('unavailable')}
              onView={onRowClick ? () => onRowClick(authority) : undefined}
            />
          ))}
        </div>
      )}
      {view === 'cards' && filteredData.length > 0 && (
        <DataTablePagination
          paginationMode={controlledPageIndex === undefined ? 'pages' : 'cursor'}
          pageCount={controlledPageIndex === undefined ? pageCount : undefined}
          totalRows={controlledPageIndex === undefined ? filteredData.length : undefined}
          pageIndex={activePageIndex}
          pageSize={pageSize}
          pageSizeOptions={[10, 25, 50, 100]}
          hasNextPage={Boolean(nextCursor)}
          pageSizeLabel={t('pagination.limit')}
          pageLabel={t('pagination.page', { current: activePageIndex + 1, total: pageCount })}
          onPageChange={setPageIndex}
          onPageSizeChange={(size) => {
            onPageSizeChange?.(size);
            if (!onPageSizeChange) setInternalPageSize(size);
            setPageIndex(0);
          }}
        />
      )}
    </div>
  );
}

/** Maintient la grille de cartes pendant le chargement initial des rattachements. */
function AuthorityCardsSkeleton({ label }: { label: string }): React.JSX.Element {
  return (
    <div
      role="status"
      aria-label={label}
      aria-busy="true"
      className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: 6 }, (_, index) => (
        <article
          key={index}
          aria-hidden="true"
          className="bg-card flex min-h-64 min-w-0 flex-col overflow-hidden rounded-xl border"
        >
          <div className="bg-muted/30 flex items-center gap-3 border-b p-4">
            <Skeleton className="size-12 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          </div>
          <div className="flex flex-1 flex-col gap-4 p-4">
            <div className="flex gap-2">
              <Skeleton className="h-6 w-28 rounded-full" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-4 w-1/3" />
            </div>
            <Skeleton className="mt-auto h-4 w-24" />
          </div>
        </article>
      ))}
    </div>
  );
}

/** Recherche dans les champs de rattachement et les données associées. */
function matchesAuthority(authority: OrganizationAuthorityRow, query: string): boolean {
  const searchableValues = [
    authority.authority.name,
    authority.authority.code,
    authority.authority.countryCode,
    authority.authority.kind,
    authority.centre?.name,
    authority.centre?.code,
    authority.centre?.city,
    ...authority.identifiers.flatMap((identifier) => [identifier.schemeCode, identifier.value]),
    ...authority.regimeAssignments.map(({ regime }) => `${regime.label} ${regime.code}`),
  ];

  return searchableValues.some((value) => value?.toLocaleLowerCase().includes(query));
}
