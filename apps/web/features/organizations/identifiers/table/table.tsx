'use client';

/**
 * Table de lecture des identifiants officiels d’une organisation.
 *
 * La recherche dans le schéma et la valeur, le filtre de résultat et la
 * pagination utilisent la query serveur. Le composant ne charge pas les
 * données et ne réalise aucune mutation.
 *
 * @module organizations/identifiers/table/table
 */

import * as React from 'react';
import { CheckmarkBadge01Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { usePlatformOrganizationIdentifierColumns } from './columns';
import type { IdentifiersTableProps } from './types';

/** Tailles de page proposées par la liste plateforme des identifiants. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;
/** Valeurs reconnues par le filtre serveur de vérification. */
const VERIFICATION_RESULTS = ['pending', 'verified', 'failed', 'unavailable'] as const;

/**
 * Affiche une page serveur d’identifiants officiels, avec recherche et filtres.
 *
 * @param props Données, query, curseur suivant et callbacks contrôlés par la page.
 * @returns Table d’audit avec recherche distante, facettes et pagination keyset.
 */
export function IdentifiersTable(props: IdentifiersTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    onRowClick,
    emptyTitle,
    emptyDescription,
    emptyMessage,
    skeletonRows = 8,
  } = props;
  const t = useTranslations('admin.organizationAudits.identifiers');
  const statusesT = useTranslations('statuses');
  const tablesT = useTranslations('tables');
  const columns = usePlatformOrganizationIdentifierColumns();
  const queryRef = React.useRef(query);
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const filterKey = getFilterKey(query);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });
  const activeCursorState =
    cursorState.filterKey === filterKey
      ? cursorState
      : { filterKey, pageIndex: 0, cursors: [undefined] };

  const emitQueryChange = React.useCallback(
    (changes: Partial<typeof query>) => {
      const nextQuery = { ...queryRef.current, ...changes, cursor: undefined };
      queryRef.current = nextQuery;
      setCursorState({ filterKey: getFilterKey(nextQuery), pageIndex: 0, cursors: [undefined] });
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    const normalizedSearch = searchValue.trim();
    if (normalizedSearch === (query.q ?? '')) return;
    const timeout = window.setTimeout(
      () => emitQueryChange({ q: normalizedSearch || undefined }),
      350,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchValue]);

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'verificationResult',
        title: t('filters.verificationResult'),
        singleSelect: true,
        options: VERIFICATION_RESULTS.map((result) => ({
          value: result,
          label: statusesT(result),
          icon: CheckmarkCircle02Icon,
        })),
      },
      {
        columnId: 'active',
        title: t('filters.activity'),
        singleSelect: true,
        options: [{ value: 'true', label: t('activeOnly'), icon: CheckmarkBadge01Icon }],
      },
    ],
    [statusesT, t],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const result = filters.verificationResult?.[0];
      emitQueryChange({
        result: isVerificationResult(result) ? result : undefined,
        activeOnly: filters.active?.[0] === 'true' ? 'true' : undefined,
      });
    },
    [emitQueryChange],
  );

  const handlePageChange = (targetPageIndex: number) => {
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
  };

  const limit = query.limit ?? 50;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(limit as (typeof PAGE_LIMIT_OPTIONS)[number])
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, limit].sort((left, right) => left - right);
  const searchIsPending = searchValue.trim() !== (query.q ?? '');

  return (
    <DataTable
      columns={columns}
      data={data}
      className="w-full"
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      emptyMessage={emptyMessage}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={[...pageSizeOptions]}
      pageIndex={activeCursorState.pageIndex}
      pageSize={limit}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isLoading || searchIsPending}
      pageSizeLabel={tablesT('rowsPerPage')}
      pageLabel={tablesT('cursorPage', { current: activeCursorState.pageIndex + 1 })}
      onPageChange={handlePageChange}
      onPageSizeChange={(nextLimit) => emitQueryChange({ limit: nextLimit })}
      isLoading={isLoading || searchIsPending}
      skeletonRows={skeletonRows}
      onRowClick={onRowClick}
      facetedFilters={facetedFilters}
      searchColumn="value"
      searchPlaceholder={t('searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      showSearch
      disableLocalSearch
      externalFilters={{
        verificationResult: query.result ? [query.result] : [],
        active: query.activeOnly ? [query.activeOnly] : [],
      }}
      onFiltersChange={handleFiltersChange}
      onResetFilters={() => {
        setSearchValue('');
        emitQueryChange({ q: undefined, result: undefined, activeOnly: undefined });
      }}
      disableLocalFilters
    />
  );
}

/** Calcule la clé des critères qui rendent les curseurs mémorisés obsolètes. */
function getFilterKey(query: IdentifiersTableProps['query']): string {
  return JSON.stringify([
    query.q ?? '',
    query.result ?? '',
    query.activeOnly ?? '',
    query.schemeCode ?? '',
    query.limit ?? 50,
  ]);
}

/** Valide une valeur de facette avant de la transmettre au contrat serveur. */
function isVerificationResult(
  value: string | undefined,
): value is (typeof VERIFICATION_RESULTS)[number] {
  return value !== undefined && VERIFICATION_RESULTS.some((result) => result === value);
}
