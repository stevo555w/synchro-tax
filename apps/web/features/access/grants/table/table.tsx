'use client';

/**
 * Rôle : Affiche l’historique paginé des attributions de rôles plateforme.
 *
 * La recherche, le filtre de statut et la pagination par curseur sont
 * exécutés côté serveur. Les attributions actives et révoquées demeurent
 * consultables; cette table ne modifie pas l’historique.
 *
 * Dépend de :
 *   - la page `/admin/access/grants` pour fournir les données, la query,
 *     l’état de chargement et les callbacks;
 *   - `DataTable` et `CursorState` pour le rendu et les états;
 *   - `useGrantsColumns` pour afficher les personnes, rôles, statuts et dates.
 *
 * Utilisé par :
 *   - la page `/admin/access/grants`, sous l’en-tête de l’historique.
 */

import * as React from 'react';
import { CancelCircleIcon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { useGrantsColumns } from './columns';
import type { GrantsTableProps, GrantsTableQuery } from './types';

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const SEARCH_DEBOUNCE_MS = 350;

/**
 * Produit une empreinte stable des filtres qui détermine l’historique de
 * pagination actuellement valide.
 *
 * Le curseur est exclu de l’empreinte. Les autres paramètres sont ordonnés
 * par nom avant leur sérialisation.
 *
 * @param query Paramètres de liste courants des attributions.
 * @returns Clé sérialisée des filtres et de la taille de page.
 */
function getGrantsFilterKey(query: GrantsTableQuery): string {
  return JSON.stringify(
    Object.entries(query)
      .filter(([key]) => key !== 'cursor')
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

/**
 * Affiche l’historique paginé des attributions de rôles de la plateforme.
 *
 * La table conserve l’état immédiat de saisie séparément de la requête
 * réseau, transmet les changements à la page et permet de parcourir les
 * curseurs déjà visités. La query et les erreurs réseau restent gérées par
 * la page.
 *
 * @param props Données, query et actions contrôlées par la page d’administration.
 * @returns Tableau prop-driven d’audit avec recherche, filtre et pagination.
 */
export function GrantsTable({
  className,
  data,
  query,
  nextCursor,
  isLoading,
  onQueryChange,
  onViewDetails,
  onRevoke,
}: GrantsTableProps) {
  const t = useTranslations('admin.accessControl.tables.grants');
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);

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
    (changes: Partial<GrantsTableQuery>) => {
      const nextQuery = { ...queryRef.current, ...changes, cursor: undefined };
      queryRef.current = nextQuery;
      const nextFilterKey = getGrantsFilterKey(nextQuery);
      setCursorState({ filterKey: nextFilterKey, pageIndex: 0, cursors: [undefined] });
      onQueryChange(nextQuery);
    },
    [onQueryChange],
  );

  React.useEffect(() => {
    if (searchValue.trim() === (query.q ?? '')) return;

    const timeout = window.setTimeout(() => {
      emitQueryChange({ q: searchValue.trim() || undefined });
    }, SEARCH_DEBOUNCE_MS);

    return () => window.clearTimeout(timeout);
  }, [emitQueryChange, query.q, searchValue]);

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

      const nextQuery = {
        ...queryRef.current,
        cursor: cursors[targetPageIndex],
      };
      queryRef.current = nextQuery;
      setCursorState({ filterKey, pageIndex: targetPageIndex, cursors });
      onQueryChange(nextQuery);
    },
    [activeCursorState, filterKey, nextCursor, onQueryChange],
  );

  const handlePageSizeChange = React.useCallback(
    (pageSize: number) => emitQueryChange({ limit: pageSize }),
    [emitQueryChange],
  );

  const resetQuery = React.useCallback(
    (changes: Partial<GrantsTableQuery>) => {
      setSearchValue('');
      emitQueryChange({ ...changes, q: undefined });
    },
    [emitQueryChange],
  );
  const pageSize = query.limit ?? 50;
  const isSearchPending = searchValue.trim() !== (query.q ?? '');
  const columns = useGrantsColumns(onViewDetails, onRevoke);

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'revokedAt',
        title: t('filters.status'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.active'), icon: CheckmarkCircle02Icon },
          { value: 'false', label: t('values.revoked'), icon: CancelCircleIcon },
        ],
      },
    ],
    [t],
  );
  const externalFilters = React.useMemo(
    () => ({
      revokedAt: query.isActive ? [query.isActive] : [],
    }),
    [query.isActive],
  );
  const pageSizeOptions = React.useMemo(
    () =>
      PAGE_SIZE_OPTIONS.includes(pageSize)
        ? PAGE_SIZE_OPTIONS
        : [...PAGE_SIZE_OPTIONS, pageSize].sort((a, b) => a - b),
    [pageSize],
  );

  const handleFiltersChange = React.useCallback(
    (filters: Record<string, string[]>) => {
      const value = filters.revokedAt?.[0];
      const isActive = value === 'true' ? 'true' : value === 'false' ? 'false' : undefined;
      emitQueryChange({ isActive });
    },
    [emitQueryChange],
  );

  const handleResetFilters = React.useCallback(
    () => resetQuery({ isActive: undefined }),
    [resetQuery],
  );

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={data}
        className={className}
        emptyTitle={t('emptyTitle')}
        emptyDescription={t('emptyDescription')}
        searchColumn="userFullName"
        searchPlaceholder={t('searchPlaceholder')}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        disableLocalSearch
        facetedFilters={facetedFilters}
        externalFilters={externalFilters}
        onFiltersChange={handleFiltersChange}
        disableLocalFilters
        onResetFilters={handleResetFilters}
        enablePagination
        manualPagination
        paginationMode="cursor"
        pageSizeOptions={pageSizeOptions}
        pageIndex={activeCursorState.pageIndex}
        pageSize={pageSize}
        hasNextPage={Boolean(nextCursor)}
        paginationLoading={isLoading || isSearchPending}
        pageSizeLabel={t('pagination.limit')}
        pageLabel={t('pagination.page', { current: activeCursorState.pageIndex + 1 })}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        isLoading={isLoading || isSearchPending}
        enableRowSelection={false}
        onRowClick={onViewDetails}
      />
    </div>
  );
}
