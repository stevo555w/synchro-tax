'use client';

/**
 * Rôle : Affiche et administre le catalogue paginé des rôles système et
 * personnalisés.
 *
 * La recherche et les filtres sont envoyés au serveur. La pagination utilise
 * ses curseurs opaques. Le libellé des rôles est modifiable par un
 * administrateur plateforme;
 * chaque ligne permet également d’ouvrir les permissions de son rôle.
 *
 * Dépend de :
 *   - la page `/admin/access/roles` pour fournir les données, la query,
 *     l’état de chargement et les callbacks;
 *   - `DataTable` et `CursorState` pour le rendu et les états;
 *   - `useRolesColumns` pour les valeurs lisibles, badges et actions;
 *   - le callback `onViewPermissions` pour ouvrir les permissions associées.
 *
 * Utilisé par :
 *   - la page `/admin/access/roles`, sous l’en-tête du catalogue.
 */

import * as React from 'react';
import { Building03Icon, Shield01Icon, UserGroupIcon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { useRolesColumns } from './columns';
import type { RolesTableProps, RolesTableQuery } from './types';

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const SEARCH_DEBOUNCE_MS = 350;

/**
 * Produit une empreinte stable des filtres qui détermine l’historique de
 * pagination actuellement valide.
 *
 * Le curseur est exclu de l’empreinte. Les autres paramètres sont ordonnés
 * par nom avant leur sérialisation.
 *
 * @param query Paramètres de liste courants des rôles.
 * @returns Clé sérialisée des filtres et de la taille de page.
 */
function getRolesFilterKey(query: RolesTableQuery): string {
  return JSON.stringify(
    Object.entries(query)
      .filter(([key]) => key !== 'cursor')
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

/**
 * Affiche les rôles système ou les rôles personnalisés d’une organisation.
 *
 * La recherche, les filtres et la pagination sont contrôlés par la table et
 * transmis à la page. Les queries et mutations restent dans cette dernière;
 * le callback de modification persiste uniquement le libellé, sans toucher
 * aux clés d'identité du rôle.
 *
 * @param props Données, query et actions contrôlées par la page d’administration.
 * @returns Tableau prop-driven de rôles avec recherche, filtres et pagination.
 */
export function RolesTable({
  className,
  data,
  query,
  nextCursor,
  isLoading,
  canManage,
  isOrganizationContext = false,
  showSystemFilter = true,
  onQueryChange,
  onUpdateRole,
  onViewDetails,
  onEdit,
  onDelete,
  onViewPermissions,
}: RolesTableProps) {
  const t = useTranslations('admin.accessControl.tables.roles');
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const filterKey = getRolesFilterKey(query);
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
    (changes: Partial<RolesTableQuery>) => {
      const nextQuery = { ...queryRef.current, ...changes, cursor: undefined };
      queryRef.current = nextQuery;
      const nextFilterKey = getRolesFilterKey(nextQuery);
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
    (changes: Partial<RolesTableQuery>) => {
      setSearchValue('');
      emitQueryChange({ ...changes, q: undefined });
    },
    [emitQueryChange],
  );
  const pageSize = query.limit ?? 50;
  const isSearchPending = searchValue.trim() !== (query.q ?? '');

  const columns = useRolesColumns({
    canManage,
    isOrganizationContext,
    onUpdateRole,
    onViewDetails,
    onEdit,
    onDelete,
    onViewPermissions,
  });

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(() => {
    const filters: FacetedFilterConfig[] = [
      {
        columnId: 'scopeKind',
        title: t('filters.scopeKind'),
        singleSelect: true,
        options: [
          { value: 'organization', label: t('values.organization'), icon: Building03Icon },
          { value: 'platform', label: t('values.platform'), icon: Shield01Icon },
        ],
      },
    ];
    if (showSystemFilter) {
      filters.push({
        columnId: 'isSystem',
        title: t('filters.isSystem'),
        singleSelect: true,
        options: [
          { value: 'true', label: t('values.system'), icon: Shield01Icon },
          { value: 'false', label: t('values.custom'), icon: UserGroupIcon },
        ],
      });
    }
    return filters;
  }, [showSystemFilter, t]);
  const externalFilters = React.useMemo(
    () => ({
      scopeKind: query.scopeKind ? [query.scopeKind] : [],
      isSystem: query.isSystem === undefined ? [] : [String(query.isSystem)],
    }),
    [query.isSystem, query.scopeKind],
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
      const scopeValue = filters.scopeKind?.[0];
      const scopeKind =
        scopeValue === 'organization' || scopeValue === 'platform' ? scopeValue : undefined;
      const systemValue = filters.isSystem?.[0];
      const isSystem =
        systemValue === 'true' ? 'true' : systemValue === 'false' ? 'false' : undefined;
      emitQueryChange({ scopeKind, isSystem });
    },
    [emitQueryChange],
  );

  const handleResetFilters = React.useCallback(
    () => resetQuery({ scopeKind: undefined, isSystem: undefined }),
    [resetQuery],
  );

  return (
    <div className="space-y-4">
      <DataTable
        columns={columns}
        data={data}
        className={className}
        initialColumnVisibility={{ id: false }}
        emptyTitle={t('emptyTitle')}
        emptyDescription={t('emptyDescription')}
        searchColumn="label"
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
