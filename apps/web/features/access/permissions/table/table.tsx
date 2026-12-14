'use client';

/**
 * Rôle : **Tables de Permissions et associations de rôles**. Ce module
 * contient le catalogue paginé des permissions et la table relationnelle
 * des permissions associées à un rôle.
 *
 * ## Catalogue paginé
 *
 * La recherche, le filtre de portée et la pagination par curseur sont
 * contrôlés par cette table. Les codes et les portées restent en lecture
 * seule; les descriptions modifiées sont validées puis transmises à la page
 * via son callback de mutation.
 *
 * ## Permissions d’un rôle
 *
 * La table relationnelle est prop-driven : la page charge et assemble le
 * détail du rôle, le catalogue complet et les associations. Le composant
 * conserve uniquement l’état local de recherche et de pagination; la sélection
 * utilise la colonne native de `DataTable` et reste contrôlée ici pour les
 * actions groupées.
 * Les ajouts et retraits sont transmis à la page pour remplacement atomique;
 * les retraits exigent une confirmation.
 *
 * Dépend de :
 *   - `DataTable`, `ErrorState` et `CursorState` pour le rendu et les états;
 *   - `usePermissionsColumns` et `useRolePermissionsColumns` pour les
 *     colonnes, badges, édition en ligne et sélection des associations;
 *   - `Button`, `Checkbox` et les dialogs partagés pour les actions du rôle.
 *
 * Utilisé par :
 *   - la page `/admin/access/permissions`, sous l’en-tête du catalogue.
 *   - la page `/admin/access/roles/[id]/permissions`, pour les associations
 *     du rôle parent.
 */

import * as React from 'react';
import {
  Add01Icon,
  Building03Icon,
  Cancel01Icon,
  Delete02Icon,
  FloppyDiskIcon,
  InformationCircleIcon,
  Shield01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import type { RowSelectionState } from '@tanstack/react-table';
import { Button } from '@workspace/ui/components/button';
import { Checkbox } from '@workspace/ui/components/checkbox';

import { Input } from '@workspace/ui/components/input';
import { Spinner } from '@/components/common/loading';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@workspace/ui/components/sheet';

import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { FormField } from '@/components/form/form-field';
import { DataTable } from '@/components/tables/data-table';
import type { CursorState, FacetedFilterConfig } from '@/components/tables/types';

import { usePermissionsColumns, useRolePermissionsColumns } from './columns';
import type {
  PermissionsTableProps,
  PermissionsTableQuery,
  RolePermissionTableRow,
  RolePermissionsTableProps,
} from './types';

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const SEARCH_DEBOUNCE_MS = 350;

/**
 * Produit une empreinte stable des filtres qui détermine l’historique de
 * pagination actuellement valide.
 *
 * Le curseur est exclu de l’empreinte : il représente la position dans les
 * résultats et non un changement de filtre. Les clés restantes sont triées
 * avant la sérialisation afin que leur ordre d’insertion ne modifie pas
 * l’empreinte.
 *
 * @param query Paramètres de liste courants des permissions.
 * @returns Clé sérialisée des filtres et de la taille de page.
 */
function getPermissionsFilterKey(query: PermissionsTableQuery): string {
  return JSON.stringify(
    Object.entries(query)
      .filter(([key]) => key !== 'cursor')
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

/**
 * Affiche le catalogue des permissions avec les filtres serveur, la
 * pagination par curseur et la modification en ligne des descriptions.
 *
 * Les changements de filtres réinitialisent la position de pagination.
 * La recherche est conservée dans un état contrôlé distinct de la requête
 * réseau afin que la saisie demeure immédiate pendant le délai d’attente.
 * La page orchestre la query, la mutation et les erreurs.
 *
 * @param props Données, query et actions contrôlées par la page d’administration.
 * @returns Tableau prop-driven de permissions avec filtres et pagination.
 */
export function PermissionsTable({
  className,
  data,
  query,
  nextCursor,
  isLoading,
  onQueryChange,
  onUpdatePermission,
  onViewDetails,
  onEdit,
  onDelete,
}: PermissionsTableProps) {
  const t = useTranslations('admin.accessControl.tables.permissions');
  const [searchValue, setSearchValue] = React.useState(query.q ?? '');
  const queryRef = React.useRef(query);

  React.useEffect(() => {
    queryRef.current = query;
  }, [query]);

  const filterKey = getPermissionsFilterKey(query);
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
    (changes: Partial<PermissionsTableQuery>) => {
      const nextQuery = { ...queryRef.current, ...changes, cursor: undefined };
      queryRef.current = nextQuery;
      const nextFilterKey = getPermissionsFilterKey(nextQuery);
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
    (changes: Partial<PermissionsTableQuery>) => {
      setSearchValue('');
      emitQueryChange({ ...changes, q: undefined });
    },
    [emitQueryChange],
  );
  const pageSize = query.limit ?? 50;
  const isSearchPending = searchValue.trim() !== (query.q ?? '');

  const columns = usePermissionsColumns({
    onUpdatePermission,
    onViewDetails,
    onEdit,
    onDelete,
  });

  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'scopeKind',
        title: t('filters.scopeKind'),
        singleSelect: true,
        options: [
          { value: 'organization', label: t('values.organization'), icon: Building03Icon },
          { value: 'platform', label: t('values.platform'), icon: Shield01Icon },
        ],
      },
    ],
    [t],
  );
  const externalFilters = React.useMemo(
    () => ({
      scopeKind: query.scopeKind ? [query.scopeKind] : [],
    }),
    [query.scopeKind],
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
      const value = filters.scopeKind?.[0];
      const scopeKind = value === 'organization' || value === 'platform' ? value : undefined;
      emitQueryChange({ scopeKind });
    },
    [emitQueryChange],
  );

  const handleResetFilters = React.useCallback(
    () => resetQuery({ scopeKind: undefined }),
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
        searchColumn="code"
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

/**
 * Rend la table des permissions transmises par la page du rôle.
 *
 * La page orchestre toutes les queries et la mutation. Cette table reçoit
 * le catalogue complet et les associations déjà assemblées, préserve les
 * codes absents du catalogue et conserve localement la recherche, la facette,
 * la pagination et les sélections.
 *
 * Les ajouts et retraits appellent le callback de la page, qui persiste
 * toujours la liste complète par remplacement atomique. Les rôles système
 * restent en lecture seule.
 *
 * ## Traductions
 *
 * Utilise `admin.accessControl.rolePermissions` pour les actions, dialogs
 * et états vides, ainsi que `admin.accessControl.tables.permissions` pour
 * la facette et les contrôles curseur.
 *
 * @param props Associations, catalogue, état de modification et callback
 *   contrôlés par la page de gestion du rôle.
 * @returns Actions d’ajout/retrait et table filtrable avec sélection native
 *   des lignes en tête de tableau.
 */
export function RolePermissionsTable({
  data,
  catalog,
  canEdit,
  isLoading,
  isSaving,
  mutationError,
  onSetPermissions,
}: RolePermissionsTableProps) {
  const t = useTranslations('admin.accessControl.rolePermissions');
  const tPermissionTable = useTranslations('admin.accessControl.tables.permissions');
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({});
  const [selectedToAdd, setSelectedToAdd] = React.useState<string[]>([]);
  const [addSearch, setAddSearch] = React.useState('');
  const [addOverlayOpen, setAddOverlayOpen] = React.useState(false);
  const [removeDialogOpen, setRemoveDialogOpen] = React.useState(false);
  const [mutationAction, setMutationAction] = React.useState<'add' | 'remove' | null>(null);
  const [searchValue, setSearchValue] = React.useState('');
  const [scopeFilter, setScopeFilter] = React.useState<
    RolePermissionTableRow['scopeKind'] | undefined
  >();
  const [pageIndex, setPageIndex] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(20);
  const assignedCodes = React.useMemo(() => data.map((row) => row.code), [data]);
  const assignedCodeSet = React.useMemo(() => new Set(assignedCodes), [assignedCodes]);
  const selectedRemovalSet = React.useMemo(
    () => new Set(assignedCodes.filter((code) => rowSelection[code])),
    [assignedCodes, rowSelection],
  );

  const toggleAdditionSelection = React.useCallback(
    (permissionCode: string, isSelected: boolean) => {
      setSelectedToAdd((current) => {
        const next = new Set(current);
        if (isSelected) next.add(permissionCode);
        else next.delete(permissionCode);
        return [...next];
      });
    },
    [],
  );

  const removeSelectedPermissions = React.useCallback(async () => {
    if (!canEdit || selectedRemovalSet.size === 0 || isSaving) return;

    const selected = selectedRemovalSet;
    const permissionCodes = assignedCodes.filter((code) => !selected.has(code)).sort();
    setMutationAction('remove');
    try {
      await onSetPermissions(permissionCodes);
      setRowSelection({});
      setRemoveDialogOpen(false);
      setMutationAction(null);
      setPageIndex(0);
    } catch {
      // The page exposes the mutation error in this dialog.
    }
  }, [assignedCodes, canEdit, isSaving, onSetPermissions, selectedRemovalSet]);

  const addSelectedPermissions = React.useCallback(async () => {
    if (!canEdit || selectedToAdd.length === 0 || isSaving) return;

    const permissionCodes = [...new Set([...assignedCodes, ...selectedToAdd])].sort();
    setMutationAction('add');
    try {
      await onSetPermissions(permissionCodes);
      setSelectedToAdd([]);
      setAddOverlayOpen(false);
      setAddSearch('');
      setMutationAction(null);
      setPageIndex(0);
    } catch {
      // The page exposes the mutation error in this dialog.
    }
  }, [assignedCodes, canEdit, isSaving, onSetPermissions, selectedToAdd]);

  const filteredRows = React.useMemo(() => {
    const search = searchValue.trim().toLocaleLowerCase();
    return data.filter(
      (row) =>
        (!search || row.searchText.toLocaleLowerCase().includes(search)) &&
        (!scopeFilter || row.scopeKind === scopeFilter),
    );
  }, [data, scopeFilter, searchValue]);
  const pageRows = React.useMemo(
    () => filteredRows.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize),
    [filteredRows, pageIndex, pageSize],
  );
  const hasNextPage = (pageIndex + 1) * pageSize < filteredRows.length;
  const availablePermissions = React.useMemo(() => {
    const query = addSearch.trim().toLowerCase();
    return catalog.filter(
      (permission) =>
        !assignedCodeSet.has(permission.code) &&
        (!query ||
          permission.code.toLowerCase().includes(query) ||
          permission.description.toLowerCase().includes(query)),
    );
  }, [addSearch, assignedCodeSet, catalog]);

  const columns = useRolePermissionsColumns();
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'scopeKind',
        title: tPermissionTable('filters.scopeKind'),
        options: [
          {
            value: 'organization',
            label: tPermissionTable('values.organization'),
            icon: Building03Icon,
          },
          { value: 'platform', label: tPermissionTable('values.platform'), icon: Shield01Icon },
          { value: 'unknown', label: t('unknownScope'), icon: InformationCircleIcon },
        ],
      },
    ],
    [t, tPermissionTable],
  );
  const externalFilters = React.useMemo(
    () => ({ scopeKind: scopeFilter ? [scopeFilter] : [] }),
    [scopeFilter],
  );
  const handleFiltersChange = React.useCallback((filters: Record<string, string[]>) => {
    const value = filters.scopeKind?.[0];
    setScopeFilter(
      value === 'organization' || value === 'platform' || value === 'unknown' ? value : undefined,
    );
    setPageIndex(0);
  }, []);
  const handleResetFilters = React.useCallback(() => {
    setSearchValue('');
    setScopeFilter(undefined);
    setPageIndex(0);
  }, []);
  const handleSearchChange = React.useCallback((value: string) => {
    setSearchValue(value);
    setPageIndex(0);
  }, []);
  const handlePageChange = React.useCallback(
    (targetPageIndex: number) => {
      if (targetPageIndex < 0 || targetPageIndex > pageIndex + 1) return;
      if (targetPageIndex > pageIndex && !hasNextPage) return;
      setPageIndex(targetPageIndex);
    },
    [hasNextPage, pageIndex],
  );
  const handlePageSizeChange = React.useCallback((value: number) => {
    setPageSize(value);
    setPageIndex(0);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="destructive"
            className="h-10 gap-2"
            disabled={!canEdit || selectedRemovalSet.size === 0 || isSaving}
            onClick={() => {
              setMutationAction(null);
              setRemoveDialogOpen(true);
            }}
          >
            <HugeiconsIcon icon={Delete02Icon} className="size-4" aria-hidden />
            {t('removeSelected', { count: selectedRemovalSet.size })}
          </Button>
          <Button
            type="button"
            className="h-10 gap-2"
            disabled={!canEdit || isSaving}
            onClick={() => {
              setMutationAction(null);
              setSelectedToAdd([]);
              setAddSearch('');
              setAddOverlayOpen(true);
            }}
          >
            <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
            {t('addPermissions')}
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={pageRows}
        emptyTitle={t('emptyTitle')}
        emptyDescription={t('emptyDescription')}
        searchColumn="searchText"
        searchPlaceholder={t('searchPlaceholder')}
        searchValue={searchValue}
        onSearchChange={handleSearchChange}
        disableLocalSearch
        facetedFilters={facetedFilters}
        externalFilters={externalFilters}
        onFiltersChange={handleFiltersChange}
        disableLocalFilters
        onResetFilters={handleResetFilters}
        initialColumnVisibility={{ searchText: false }}
        manualPagination
        paginationMode="cursor"
        pageSizeOptions={[10, 20, 50, 100]}
        pageIndex={pageIndex}
        pageSize={pageSize}
        hasNextPage={hasNextPage}
        totalRows={filteredRows.length}
        paginationLoading={isLoading || isSaving}
        pageSizeLabel={tPermissionTable('pagination.limit')}
        pageLabel={tPermissionTable('pagination.page', { current: pageIndex + 1 })}
        onPageChange={handlePageChange}
        onPageSizeChange={handlePageSizeChange}
        enableRowSelection={canEdit}
        rowSelection={rowSelection}
        onRowSelectionChange={setRowSelection}
        getRowId={(row) => row.code}
        isLoading={isLoading || isSaving}
      />

      <Sheet
        open={addOverlayOpen}
        onOpenChange={(open) => {
          if (!open && isSaving) return;
          setAddOverlayOpen(open);
          if (open) return;
          setSelectedToAdd([]);
          setAddSearch('');
          setMutationAction(null);
        }}
      >
        <SheetContent className="w-[min(42rem,calc(100vw-1rem))] gap-0 overflow-hidden p-6 sm:max-w-none">
          <SheetHeader className="px-0 pb-4 pr-10 pt-0">
            <SheetTitle>{t('addDialogTitle')}</SheetTitle>
            <SheetDescription>{t('addDialogDescription')}</SheetDescription>
          </SheetHeader>
          <FormField
            id="role-permission-search"
            label={t('addSearchPlaceholder')}
            variant="underline"
          >
            <Input
              id="role-permission-search"
              value={addSearch}
              onChange={(event) => setAddSearch(event.target.value)}
              placeholder={t('addSearchPlaceholder')}
              disabled={isSaving}
              className="h-10"
            />
          </FormField>
          <div className="no-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto rounded-md border p-2">
            {availablePermissions.length === 0 ? (
              <p className="text-muted-foreground px-2 py-6 text-center text-sm">
                {t('addDialogEmpty')}
              </p>
            ) : (
              availablePermissions.map((permission) => {
                const isSelected = selectedToAdd.includes(permission.code);
                return (
                  <label
                    key={permission.code}
                    className="hover:bg-muted/60 flex cursor-pointer items-start gap-3 rounded-sm p-2"
                  >
                    <Checkbox
                      checked={isSelected}
                      aria-label={t('selectPermission', { code: permission.code })}
                      disabled={isSaving}
                      onCheckedChange={(checked) =>
                        toggleAdditionSelection(permission.code, checked === true)
                      }
                    />
                    <span className="min-w-0 space-y-1">
                      <code className="block break-all font-mono text-sm">{permission.code}</code>
                      <span className="text-muted-foreground block text-xs">
                        {permission.description}
                      </span>
                    </span>
                  </label>
                );
              })
            )}
          </div>
          {mutationError && mutationAction === 'add' && (
            <ErrorState error={mutationError} variant="compact" retryable={false} />
          )}
          <SheetFooter className="flex-row justify-end border-t px-0 pb-0 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setAddOverlayOpen(false)}
              disabled={isSaving}
              className="h-10 gap-2"
            >
              <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
              {t('cancel')}
            </Button>
            <Button
              type="button"
              onClick={addSelectedPermissions}
              disabled={selectedToAdd.length === 0 || isSaving}
              aria-busy={isSaving || undefined}
              className="h-10 gap-2"
            >
              {isSaving ? (
                <Spinner size="sm" />
              ) : (
                <HugeiconsIcon icon={FloppyDiskIcon} className="size-4" aria-hidden />
              )}
              {isSaving ? t('saving') : t('addSelected', { count: selectedToAdd.length })}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={removeDialogOpen}
        onOpenChange={(open) => {
          if (!open && isSaving) return;
          setRemoveDialogOpen(open);
          if (!open) setMutationAction(null);
        }}
        onConfirm={removeSelectedPermissions}
        title={t('removeDialogTitle')}
        description={t('removeDialogDescription', { count: selectedRemovalSet.size })}
        confirmLabel={t('removeConfirm')}
        cancelLabel={t('cancel')}
        variant="destructive"
        isPending={isSaving}
      >
        {mutationError && mutationAction === 'remove' && (
          <ErrorState error={mutationError} variant="compact" retryable={false} />
        )}
      </ConfirmDialog>
    </div>
  );
}
