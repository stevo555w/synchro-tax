'use client';

/**
 * Table de consultation des vérifications d’une organisation.
 *
 * La recherche dans le type, la source et la référence externe, les facettes
 * et la pagination utilisent la query de l’API plateforme.
 *
 * @module organizations/verifications/table/table
 */

import * as React from 'react';
import {
  CheckmarkCircle02Icon,
  FileValidationIcon,
  Shield01Icon,
} from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { usePlatformOrganizationVerificationColumns } from './columns';
import type { VerificationsTableProps } from './types';

/** Tailles de page proposées par la liste plateforme des vérifications. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;
/** Types de contrôle acceptés par le filtre serveur. */
const VERIFICATION_TYPES = ['niu', 'identity', 'activity'] as const;
/** Résultats acceptés par le filtre serveur. */
const VERIFICATION_RESULTS = ['pending', 'verified', 'failed', 'unavailable'] as const;
/** Origines acceptées par le filtre serveur. */
const VERIFICATION_SOURCES = ['manual_review', 'integration'] as const;

/**
 * Affiche une page de vérifications avec recherche, filtres et pagination.
 *
 * @param props Lignes, query, curseur suivant et callbacks contrôlés par la page.
 * @returns Table d’audit en lecture seule avec filtres serveur.
 */
export function VerificationsTable(props: VerificationsTableProps): React.JSX.Element {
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
  const t = useTranslations('admin.organizationAudits.verifications');
  const statusesT = useTranslations('statuses');
  const tablesT = useTranslations('tables');
  const columns = usePlatformOrganizationVerificationColumns();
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
        columnId: 'checkType',
        title: t('filters.checkType'),
        singleSelect: true,
        options: VERIFICATION_TYPES.map((checkType) => ({
          value: checkType,
          label: t(`checkTypes.${checkType}`),
          icon: FileValidationIcon,
        })),
      },
      {
        columnId: 'result',
        title: t('filters.result'),
        singleSelect: true,
        options: VERIFICATION_RESULTS.map((result) => ({
          value: result,
          label: statusesT(result),
          icon: CheckmarkCircle02Icon,
        })),
      },
      {
        columnId: 'source',
        title: t('filters.source'),
        singleSelect: true,
        options: VERIFICATION_SOURCES.map((source) => ({
          value: source,
          label: t(`sources.${source}`),
          icon: Shield01Icon,
        })),
      },
    ],
    [statusesT, t],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const checkType = filters.checkType?.[0];
      const result = filters.result?.[0];
      const source = filters.source?.[0];
      emitQueryChange({
        checkType: isVerificationType(checkType) ? checkType : undefined,
        result: isVerificationResult(result) ? result : undefined,
        source: isVerificationSource(source) ? source : undefined,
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
      searchColumn="externalReference"
      searchPlaceholder={t('searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      showSearch
      disableLocalSearch
      externalFilters={{
        checkType: query.checkType ? [query.checkType] : [],
        result: query.result ? [query.result] : [],
        source: query.source ? [query.source] : [],
      }}
      onFiltersChange={handleFiltersChange}
      onResetFilters={() => {
        setSearchValue('');
        emitQueryChange({
          q: undefined,
          checkType: undefined,
          result: undefined,
          source: undefined,
        });
      }}
      disableLocalFilters
    />
  );
}

/** Calcule la clé des critères qui rendent les curseurs mémorisés obsolètes. */
function getFilterKey(query: VerificationsTableProps['query']): string {
  return JSON.stringify([
    query.q ?? '',
    query.checkType ?? '',
    query.result ?? '',
    query.source ?? '',
    query.limit ?? 50,
  ]);
}

/** Valide le type de contrôle avant de le transmettre à l’API. */
function isVerificationType(
  value: string | undefined,
): value is (typeof VERIFICATION_TYPES)[number] {
  return value !== undefined && VERIFICATION_TYPES.some((checkType) => checkType === value);
}

/** Valide le résultat avant de le transmettre à l’API. */
function isVerificationResult(
  value: string | undefined,
): value is (typeof VERIFICATION_RESULTS)[number] {
  return value !== undefined && VERIFICATION_RESULTS.some((result) => result === value);
}

/** Valide la source avant de la transmettre à l’API. */
function isVerificationSource(
  value: string | undefined,
): value is (typeof VERIFICATION_SOURCES)[number] {
  return value !== undefined && VERIFICATION_SOURCES.some((source) => source === value);
}
