'use client';

/**
 * Tableau paginé de l’historique immuable des affectations fiscales du tenant.
 *
 * La période est affichée avec sa sémantique `[from, to)` et les références
 * régime, pays et utilisateur sont présentées sous forme lisible.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Cancel01Icon,
  Calendar03Icon,
  EyeIcon,
  File02Icon,
  Flag02Icon,
  UserIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  OrganizationRegimeAssignmentResponse,
  RegimeAssignmentsControllerListQuery,
  RegimeAssignmentsControllerListResponse,
} from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { DataTable } from '@/components/tables/data-table';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import type { CursorState, CustomRowAction } from '@/components/tables/types';
import { UserReferenceCell } from '@/components/tables/factory/user-reference-cell';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useCountry } from '@/features/reference/hooks';
import { useDebounce } from '@/hooks/use-debounce';
import { useRouter } from '@/i18n/navigation';
import { orgPaths } from '@/lib/constants/routes';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];
const SEARCH_DEBOUNCE_MS = 350;

/** Sérialise les filtres serveur qui réinitialisent la pile des curseurs. */
function getFilterKey(query: RegimeAssignmentsControllerListQuery): string {
  return JSON.stringify([query.q ?? '', query.effectiveOn ?? '', query.limit ?? 50]);
}

/**
 * Présente les affectations fournies par le contrôleur organisationnel.
 *
 * @param props Résultats de l’API, paramètres de recherche et route tenant.
 * @returns Table des périodes déclarées avec navigation vers leur fiche.
 */
export function RegimeAssignmentsTable({
  organizationId,
  data,
  query,
  nextCursor,
  isLoading,
  onQueryChange,
}: {
  organizationId: string;
  data: OrganizationRegimeAssignmentResponse[];
  query: RegimeAssignmentsControllerListQuery;
  nextCursor: RegimeAssignmentsControllerListResponse['nextCursor'];
  isLoading: boolean;
  onQueryChange: (query: RegimeAssignmentsControllerListQuery) => void;
}) {
  const t = useTranslations('tax.regimeAssignments');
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
    (changes: Partial<RegimeAssignmentsControllerListQuery>) => {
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

  const columns = useMemo<ColumnDef<OrganizationRegimeAssignmentResponse>[]>(
    () => [
      {
        accessorFn: (assignment) => assignment.regime.label,
        id: 'regime',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.regime')} icon={File02Icon} />
        ),
        cell: ({ row }) => (
          <div className="min-w-52">
            <span className="font-medium">{row.original.regime.label}</span>
            <code className="text-muted-foreground mt-1 block font-mono text-xs">
              {row.original.regime.code}
            </code>
          </div>
        ),
        enableSorting: false,
        size: 260,
        meta: { skeletonKind: 'text' },
      },
      {
        id: 'country',
        accessorFn: (assignment) => assignment.regime.countryCode ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.country')} icon={Flag02Icon} />
        ),
        cell: ({ row }) => (
          <ResolvedAssignmentCountry
            code={row.original.regime.countryCode}
            locale={locale}
            globalLabel={t('values.global')}
          />
        ),
        enableSorting: false,
        size: 180,
        meta: { skeletonKind: 'text' },
      },
      {
        id: 'validDuring',
        accessorFn: (assignment) => assignment.validDuring.from,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('table.validDuring')}
            icon={Calendar03Icon}
          />
        ),
        cell: ({ row }) => (
          <span className="flex min-w-48 flex-wrap items-center gap-1.5 text-sm">
            <DateDisplay value={row.original.validDuring.from} locale={locale} variant="short" />
            <span aria-hidden>→</span>
            {row.original.validDuring.to ? (
              <DateDisplay value={row.original.validDuring.to} locale={locale} variant="short" />
            ) : (
              <span className="text-muted-foreground">{t('values.openEnded')}</span>
            )}
          </span>
        ),
        enableSorting: false,
        size: 235,
        meta: { skeletonKind: 'date' },
      },
      {
        accessorKey: 'source',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.source')} icon={File02Icon} />
        ),
        cell: ({ row }) => <Badge variant="outline">{t(`sources.${row.original.source}`)}</Badge>,
        enableSorting: false,
        size: 190,
        meta: { skeletonKind: 'badge' },
      },
      {
        accessorKey: 'assignedBy',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.assignedBy')} icon={UserIcon} />
        ),
        cell: ({ row }) => (
          <UserReferenceCell
            userId={row.original.assignedBy}
            automatedLabel={t('values.system')}
            unavailableLabel={t('values.userUnavailable')}
          />
        ),
        enableSorting: false,
        size: 220,
        meta: { skeletonKind: 'avatarText' },
      },
      {
        id: 'actions',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.actions')} icon={EyeIcon} />
        ),
        cell: ({ row }) => {
          const action: CustomRowAction<OrganizationRegimeAssignmentResponse> = {
            label: t('actions.view'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: () =>
              router.push(orgPaths(organizationId).taxRegimeAssignmentDetail(row.original.id)),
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor="regime-effective-on" className="grid gap-1.5 text-sm font-medium">
          {t('filters.effectiveOn')}
          <input
            id="regime-effective-on"
            type="date"
            value={query.effectiveOn ?? ''}
            onChange={(event) => emitQueryChange({ effectiveOn: event.target.value || undefined })}
            className="border-input bg-background h-10 rounded-md border px-3 text-sm"
          />
        </label>
        {query.effectiveOn && (
          <button
            type="button"
            className="text-primary flex h-10 items-center gap-2 text-sm underline-offset-4 hover:underline"
            onClick={() => emitQueryChange({ effectiveOn: undefined })}
          >
            <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
            {t('actions.clearDate')}
          </button>
        )}
      </div>
      <DataTable<OrganizationRegimeAssignmentResponse, unknown>
        data={data}
        columns={columns}
        emptyTitle={
          query.q || query.effectiveOn ? t('table.emptySearchTitle') : t('table.emptyTitle')
        }
        emptyDescription={
          query.q || query.effectiveOn
            ? t('table.emptySearchDescription')
            : t('table.emptyDescription')
        }
        emptyIcon={Calendar03Icon}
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
        searchColumn="regime"
        searchPlaceholder={t('table.searchPlaceholder')}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        disableLocalSearch
        onResetFilters={() => {
          setSearchValue('');
          emitQueryChange({ q: undefined, effectiveOn: undefined });
        }}
        onRowClick={(assignment) =>
          router.push(orgPaths(organizationId).taxRegimeAssignmentDetail(assignment.id))
        }
      />
    </div>
  );
}

/** Résout la juridiction du régime depuis le cache pays partagé. */
function ResolvedAssignmentCountry({
  code,
  locale,
  globalLabel,
}: {
  code: string | null;
  locale: string;
  globalLabel: string;
}) {
  const country = useCountry(code ?? '', { enabled: Boolean(code) });
  if (!code) return <Badge variant="outline">{globalLabel}</Badge>;
  if (country.isError) {
    return (
      <span className="text-destructive text-sm" title={country.error.message}>
        {code}
      </span>
    );
  }
  return (
    <CountryCodeDisplay
      code={code}
      countryByCode={country.data ? { [country.data.code]: country.data } : {}}
      displayLocale={locale}
      globalLabel={globalLabel}
    />
  );
}
