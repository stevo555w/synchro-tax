'use client';

/**
 * Table de consultation des invitations d’une organisation.
 *
 * La recherche du destinataire ou du code de rôle, les filtres de nature et
 * d’état, ainsi que la pagination sont exécutés par l’API plateforme.
 *
 * @module organizations/invitations/table/table
 */

import * as React from 'react';
import { Call02Icon, Time04Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { usePlatformOrganizationInvitationColumns } from './columns';
import type { InvitationsTableProps } from './types';

/** Tailles de page proposées par la liste plateforme des invitations. */
const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200] as const;
/** Natures acceptées par le filtre serveur des invitations. */
const INVITATION_KINDS = ['staff', 'customer', 'supplier'] as const;
/** États calculés acceptés par le filtre serveur des invitations. */
const INVITATION_STATUSES = ['pending', 'accepted', 'expired', 'revoked'] as const;

/**
 * Affiche une page d’invitations avec recherche, filtres et navigation keyset.
 *
 * @param props Lignes, query, curseur suivant et callbacks contrôlés par la page.
 * @returns Table d’audit en lecture seule avec filtres serveur.
 */
export function InvitationsTable(props: InvitationsTableProps): React.JSX.Element {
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
  const t = useTranslations('admin.organizationAudits.invitations');
  const statusesT = useTranslations('statuses');
  const tablesT = useTranslations('tables');
  const columns = usePlatformOrganizationInvitationColumns();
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
        columnId: 'status',
        title: t('filters.status'),
        singleSelect: true,
        options: INVITATION_STATUSES.map((status) => ({
          value: status,
          label: statusesT(status),
          icon: Time04Icon,
        })),
      },
      {
        columnId: 'invitationKind',
        title: t('filters.kind'),
        singleSelect: true,
        options: INVITATION_KINDS.map((kind) => ({
          value: kind,
          label:
            kind === 'staff'
              ? t('kinds.staff')
              : kind === 'customer'
                ? t('kinds.customer')
                : t('kinds.supplier'),
          icon: Call02Icon,
        })),
      },
    ],
    [statusesT, t],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const status = filters.status?.[0];
      const kind = filters.invitationKind?.[0];
      emitQueryChange({
        status: isInvitationStatus(status) ? status : undefined,
        kind: isInvitationKind(kind) ? kind : undefined,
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
      searchColumn="invitee"
      searchPlaceholder={t('searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      showSearch
      disableLocalSearch
      externalFilters={{
        status: query.status ? [query.status] : [],
        invitationKind: query.kind ? [query.kind] : [],
      }}
      onFiltersChange={handleFiltersChange}
      onResetFilters={() => {
        setSearchValue('');
        emitQueryChange({ q: undefined, status: undefined, kind: undefined });
      }}
      disableLocalFilters
    />
  );
}

/** Calcule la clé des critères qui rendent les curseurs mémorisés obsolètes. */
function getFilterKey(query: InvitationsTableProps['query']): string {
  return JSON.stringify([query.q ?? '', query.status ?? '', query.kind ?? '', query.limit ?? 50]);
}

/** Valide une valeur de facette avant de la transmettre à l’API. */
function isInvitationStatus(
  value: string | undefined,
): value is (typeof INVITATION_STATUSES)[number] {
  return value !== undefined && INVITATION_STATUSES.some((status) => status === value);
}

/** Valide une nature de facette avant de la transmettre à l’API. */
function isInvitationKind(value: string | undefined): value is (typeof INVITATION_KINDS)[number] {
  return value !== undefined && INVITATION_KINDS.some((kind) => kind === value);
}
