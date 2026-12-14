'use client';

/**
 * Affiche une page de grants d’accès avec filtres serveur et pagination par
 * curseur. La table ne charge pas les grants, ne traite pas les erreurs et
 * ne réalise aucune mutation; ces responsabilités appartiennent à l’appelant.
 * La recherche distante par membre est disponible dans la vue plateforme.
 *
 * Dépend de :
 *   - `DataTable` pour le rendu, les filtres à facettes et la pagination;
 *   - `CursorState` partagé pour mémoriser les curseurs déjà visités;
 *   - `useOrganizationGrantColumns` pour les références et actions de ligne.
 *
 * Utilisé par :
 *   - les pages d’audit plateforme et les vues organisationnelles des grants.
 */

import * as React from 'react';
import { CancelCircleIcon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { useOrganizationGrantColumns } from './columns';
import {
  ORGANIZATION_GRANT_STATUSES,
  type OrganizationGrantStatus,
  type OrganizationGrantsTableProps,
  type OrganizationGrantsTableQuery,
} from './types';

/** Tailles de page proposées par la table des grants. */
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

/**
 * Construit une clé stable pour les filtres qui invalident l’historique des
 * curseurs. Le curseur courant est exclu et les autres clés sont ordonnées.
 *
 * @param query Filtres et taille de page actuellement transmis au serveur.
 * @returns Clé sérialisée des paramètres qui déterminent les pages visitées.
 */
function getGrantsFilterKey(query: OrganizationGrantsTableQuery): string {
  return JSON.stringify(
    Object.entries(query)
      .filter(([key]) => key !== 'cursor')
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

/**
 * Vérifie une valeur reçue du filtre à facettes avant de l’envoyer au serveur.
 *
 * @param value Valeur sélectionnée dans l’interface.
 * @returns `true` uniquement pour un état supporté par l’API des grants.
 */
function isOrganizationGrantStatus(value: string | undefined): value is OrganizationGrantStatus {
  return value !== undefined && ORGANIZATION_GRANT_STATUSES.some((status) => status === value);
}

/**
 * Affiche les grants fournis par une page plateforme ou organisationnelle.
 *
 * Les changements de filtres et de pagination sont transmis comme une query
 * complète. La vue plateforme ne peut exposer que la consultation; les
 * callbacks de création et de révocation sont réservés au scope organisation.
 *
 * @param props Lignes, query courante, curseur suivant et callbacks du parent.
 * @returns Tableau paginé et filtrable sans dépendance au chargement réseau.
 */
export function OrganizationGrantsTable(props: OrganizationGrantsTableProps): React.JSX.Element {
  const {
    data,
    query,
    nextCursor,
    isLoading = false,
    onQueryChange,
    actions,
    onRowClick,
    className,
    emptyTitle,
    emptyDescription,
    skeletonRows = 8,
    scope,
  } = props;
  const t = useTranslations('admin.organizationAudits.grants');
  const tablesT = useTranslations('tables');
  const statusesT = useTranslations('statuses');
  const columns = useOrganizationGrantColumns({ scope, actions });
  const queryRef = React.useRef(query);
  const [memberSearchValue, setMemberSearchValue] = React.useState(query.memberSearch ?? '');

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const filterKey = getGrantsFilterKey(query);
  const [cursorState, setCursorState] = React.useState<CursorState>({
    filterKey,
    pageIndex: 0,
    cursors: [query.cursor],
  });
  const activeCursorState = React.useMemo<CursorState>(
    () =>
      cursorState.filterKey === filterKey
        ? cursorState
        : { filterKey, pageIndex: 0, cursors: [undefined] },
    [cursorState, filterKey],
  );

  const emitQueryChange = React.useCallback(
    (changes: Partial<OrganizationGrantsTableQuery>) => {
      const nextQuery: OrganizationGrantsTableQuery = {
        ...queryRef.current,
        ...changes,
        cursor: undefined,
      };
      queryRef.current = nextQuery;
      setCursorState({
        filterKey: getGrantsFilterKey(nextQuery),
        pageIndex: 0,
        cursors: [undefined],
      });
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    const normalizedSearch = memberSearchValue.trim();
    if (scope !== 'platform' || normalizedSearch === (query.memberSearch ?? '')) {
      return;
    }

    const timeout = window.setTimeout(
      () => emitQueryChange({ memberSearch: normalizedSearch || undefined }),
      350,
    );
    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, memberSearchValue, query.memberSearch, scope]);

  const handlePageChange = React.useCallback(
    (targetPageIndex: number) => {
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

      const nextQuery: OrganizationGrantsTableQuery = {
        ...queryRef.current,
        cursor: cursors[targetPageIndex],
      };
      queryRef.current = nextQuery;
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'status',
        title: t('columns.status'),
        singleSelect: true,
        options: [
          {
            value: 'active',
            label: statusesT('active'),
            icon: CheckmarkCircle02Icon,
          },
          {
            value: 'revoked',
            label: statusesT('revoked'),
            icon: CancelCircleIcon,
          },
        ],
      },
    ],
    [statusesT, t],
  );
  const externalFilters = React.useMemo(
    () => ({ status: query.status ? [query.status] : [] }),
    [query.status],
  );
  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const value = filters.status?.[0];
      emitQueryChange({
        status: isOrganizationGrantStatus(value) ? value : undefined,
      });
    },
    [emitQueryChange],
  );
  const handleResetFilters = React.useCallback(() => {
    if (scope === 'platform') {
      setMemberSearchValue('');
    }
    emitQueryChange({
      membershipId: undefined,
      ...(scope === 'platform' ? { memberSearch: undefined } : {}),
      roleId: undefined,
      status: undefined,
    });
  }, [emitQueryChange, scope]);

  const pageSize = query.limit ?? 50;
  const pageSizeOptions = PAGE_SIZE_OPTIONS.includes(pageSize as (typeof PAGE_SIZE_OPTIONS)[number])
    ? PAGE_SIZE_OPTIONS
    : [...PAGE_SIZE_OPTIONS, pageSize].sort((left, right) => left - right);
  const searchIsPending =
    scope === 'platform' && memberSearchValue.trim() !== (query.memberSearch ?? '');

  return (
    <DataTable
      columns={columns}
      data={data}
      className={className}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={[...pageSizeOptions]}
      pageIndex={activeCursorState.pageIndex}
      pageSize={pageSize}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isLoading || searchIsPending}
      pageSizeLabel={tablesT('rowsPerPage')}
      pageLabel={tablesT('cursorPage', { current: activeCursorState.pageIndex + 1 })}
      onPageChange={handlePageChange}
      onPageSizeChange={(limit) => emitQueryChange({ limit })}
      isLoading={isLoading || searchIsPending}
      skeletonRows={skeletonRows}
      onRowClick={onRowClick}
      searchColumn="membershipId"
      searchPlaceholder={t('searchMember')}
      searchValue={memberSearchValue}
      onSearchChange={setMemberSearchValue}
      showSearch={scope === 'platform'}
      disableLocalSearch={scope === 'platform'}
      facetedFilters={facetedFilters}
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      onResetFilters={handleResetFilters}
      disableLocalFilters
    />
  );
}
