'use client';

/**
 * Catalogue de lecture des régimes applicables au tenant courant.
 *
 * L’API détermine elle-même la portée pays depuis la session active; l’UUID
 * d’organisation fourni ici sert uniquement au cache et à la navigation.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { EyeIcon, File02Icon, Flag02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  RegimesControllerListQuery,
  RegimesControllerListResponse,
  TaxRegimeResponse,
} from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { DataTable } from '@/components/tables/data-table';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import type { CursorState, CustomRowAction } from '@/components/tables/types';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useCountry } from '@/features/reference/hooks';
import { useDebounce } from '@/hooks/use-debounce';
import { orgPaths } from '@/lib/constants/routes';
import { useRouter } from '@/i18n/navigation';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];
const SEARCH_DEBOUNCE_MS = 350;

/** Sérialise les filtres qui déterminent les curseurs mémorisés. */
function getFilterKey(query: RegimesControllerListQuery): string {
  return JSON.stringify([query.q ?? '', query.limit ?? 50]);
}

/**
 * Rend les régimes actifs fournis par l’API du tenant.
 *
 * @param props Page courante, curseur, tenant de cache et état de recherche.
 * @returns Table paginée avec navigation vers la fiche organisationnelle.
 */
export function OrganizationRegimesTable({
  organizationId,
  data,
  query,
  nextCursor,
  isLoading,
  onQueryChange,
}: {
  organizationId: string;
  data: TaxRegimeResponse[];
  query: RegimesControllerListQuery;
  nextCursor: RegimesControllerListResponse['nextCursor'];
  isLoading: boolean;
  onQueryChange: (query: RegimesControllerListQuery) => void;
}) {
  const t = useTranslations('tax.regimes');
  const locale = useLocale();
  const router = useRouter();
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
    (changes: Partial<RegimesControllerListQuery>) => {
      const next = { ...queryRef.current, ...changes, cursor: undefined };
      queryRef.current = next;
      setCursorState({ filterKey: getFilterKey(next), pageIndex: 0, cursors: [undefined] });
      onQueryChange(next);
    },
    [onQueryChange],
  );

  useEffect(() => {
    const q = debouncedSearch.trim();
    if (q === (query.q ?? '')) return;
    emitQueryChange({ q: q || undefined });
  }, [debouncedSearch, emitQueryChange, query.q]);

  const handlePageChange = useCallback(
    (pageIndex: number) => {
      if (
        pageIndex < 0 ||
        pageIndex > activeCursorState.pageIndex + 1 ||
        (pageIndex > activeCursorState.pageIndex && !nextCursor)
      ) {
        return;
      }
      const cursors = [...activeCursorState.cursors];
      if (pageIndex > activeCursorState.pageIndex && nextCursor) cursors[pageIndex] = nextCursor;
      const next = { ...queryRef.current, cursor: cursors[pageIndex] };
      queryRef.current = next;
      setCursorState({ filterKey, pageIndex, cursors });
      onQueryChange(next);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  const columns = useMemo<ColumnDef<TaxRegimeResponse>[]>(
    () => [
      {
        accessorKey: 'label',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.regime')} icon={File02Icon} />
        ),
        cell: ({ row }) => (
          <div className="min-w-52">
            <button
              type="button"
              className="text-start font-medium underline-offset-4 hover:underline"
              onClick={() => router.push(orgPaths(organizationId).taxRegimeDetail(row.original.id))}
            >
              {row.original.label}
            </button>
            <code className="text-muted-foreground mt-1 block font-mono text-xs">
              {row.original.code}
            </code>
          </div>
        ),
        enableSorting: false,
        size: 260,
        meta: { skeletonKind: 'text' },
      },
      {
        accessorKey: 'countryCode',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.country')} icon={Flag02Icon} />
        ),
        cell: ({ row }) => (
          <ResolvedRegimeCountry
            code={row.original.countryCode}
            globalLabel={t('values.global')}
            locale={locale}
          />
        ),
        enableSorting: false,
        size: 180,
        meta: { skeletonKind: 'text' },
      },
      {
        accessorKey: 'description',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.description')} icon={File02Icon} />
        ),
        cell: ({ row }) => (
          <span className="text-muted-foreground block max-w-80 truncate text-sm">
            {row.original.description || t('values.noDescription')}
          </span>
        ),
        enableSorting: false,
        size: 280,
        meta: { skeletonKind: 'text' },
      },
      {
        accessorKey: 'updatedAt',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.updatedAt')} icon={File02Icon} />
        ),
        cell: ({ row }) => (
          <DateDisplay value={row.original.updatedAt} locale={locale} variant="short" />
        ),
        enableSorting: false,
        size: 145,
        meta: { skeletonKind: 'date' },
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.actions')} icon={EyeIcon} />
        ),
        cell: ({ row }) => {
          const action: CustomRowAction<TaxRegimeResponse> = {
            label: t('actions.view'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: () => router.push(orgPaths(organizationId).taxRegimeDetail(row.original.id)),
          };
          return <DataTableRowActions row={row.original} actions={{ customActions: [action] }} />;
        },
        enableSorting: false,
        enableHiding: false,
        size: 64,
        meta: { skeletonKind: 'actions' },
      },
    ],
    [locale, organizationId, router, t],
  );

  const pageSize = query.limit ?? 50;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((a, b) => a - b);

  return (
    <DataTable<TaxRegimeResponse, unknown>
      data={data}
      columns={columns}
      emptyTitle={query.q ? t('table.emptySearchTitle') : t('table.emptyTitle')}
      emptyDescription={query.q ? t('table.emptySearchDescription') : t('table.emptyDescription')}
      emptyIcon={Flag02Icon}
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
      onResetFilters={() => {
        setSearchValue('');
        emitQueryChange({ q: undefined });
      }}
      onRowClick={(regime) => router.push(orgPaths(organizationId).taxRegimeDetail(regime.id))}
    />
  );
}

/** Résout le code pays dans le cache partagé et indique clairement l’erreur. */
function ResolvedRegimeCountry({
  code,
  globalLabel,
  locale,
}: {
  code: string | null;
  globalLabel: string;
  locale: string;
}) {
  const query = useCountry(code ?? '', { enabled: Boolean(code) });
  if (!code) return <Badge variant="outline">{globalLabel}</Badge>;
  if (query.isError) {
    return (
      <span className="text-destructive text-sm" title={query.error.message}>
        {code}
      </span>
    );
  }
  const countryByCode = query.data ? { [query.data.code]: query.data } : {};
  return (
    <CountryCodeDisplay
      code={code}
      countryByCode={countryByCode}
      displayLocale={locale}
      globalLabel={globalLabel}
    />
  );
}
