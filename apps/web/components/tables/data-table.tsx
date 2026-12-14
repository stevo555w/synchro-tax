'use client';

/**
 * @module tables/data-table
 * @description Tableau de données complet avec sélection, pagination, tri, filtres, drag & drop
 */

import * as React from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { flexRender, type ColumnDef } from '@tanstack/react-table';
import { useTranslations } from 'next-intl';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@workspace/ui/components/table';
import { DataTablePagination } from './data-table-pagination';
import { DataTableToolbar } from './data-table-toolbar';
import { DataTableSkeleton } from './data-table-skeleton';
import { DragHandle } from './data-table-drag-handle';
import { DataTableRowActions } from './data-table-row-actions';
import { useDataTable } from './use-data-table';
import { DataTableEmpty } from './data-table-empty';
import { cn } from '@workspace/ui/lib/utils';
import type { DataTableProps } from './types';
import { Checkbox } from '@workspace/ui/components/checkbox';
import { DraggableTableRow } from './data-table-draggable-row';
import { useIsMobile } from '@/hooks/use-media-query';

/**
 * Tableau de données complet avec toutes les fonctionnalités :
 * - Sélection des lignes (checkbox)
 * - Pagination
 * - Tri des colonnes
 * - Filtrage textuel et facetté
 * - Recherche et filtres contrôlés pour les requêtes distantes
 * - Personnalisation des colonnes visibles
 * - Chargement squelette
 * - Glisser-déposer pour réordonner les lignes (optionnel)
 * - Actions contextuelles sur chaque ligne
 * - Pagination locale ou manuelle côté serveur
 *
 * @example
 * ```tsx
 * const columns: ColumnDef<User>[] = [
 *   {
 *     accessorKey: "name",
 *     header: ({ column }) => <DataTableColumnHeader column={column} title="Nom" />,
 *   },
 *   {
 *     accessorKey: "email",
 *     header: "Email",
 *   },
 * ];
 *
 * <DataTable
 *   columns={columns}
 *   data={users}
 *   enableRowSelection
 *   enableDragAndDrop
 *   onReorder={(newData) => setUsers(newData)}
 *   rowActions={{
 *     onEdit: (user) => console.log(user),
 *     onDelete: (user) => console.log(user),
 *   }}
 * />
 * ```
 *
 * @template TData Type des objets de ligne.
 * @template TValue Type des valeurs de colonne.
 * @param props Colonnes, données, options de rendu et comportements du tableau.
 * @returns Le tableau complet, un squelette de chargement ou un état vide.
 */
export function DataTable<TData, TValue>({
  // Props héritées de DataTableEmptyProps

  emptyIcon,
  emptyMessage,
  emptyDescription,
  EmptyIllustration,
  emptyTitle,
  EmptyActionIcon,
  createButtonText,
  resetButtonText,
  onCreateNew,
  canCreate = true,
  // Props héritées de DataTableToolbarProps
  searchColumn,
  showSearch = true,
  searchPlaceholder,
  facetedFilters = [],
  addButtonText,
  onAddClick,
  extraActions = [],
  // Props héritées de DataTablePaginationProps
  paginationMode = 'pages',
  pageSizeOptions = [5, 10, 20, 30, 40, 50],
  pageCount: apiPageCount,
  pageIndex: apiPageIndex = 0,
  pageSize: apiPageSize,
  totalRows,
  hasNextPage,
  paginationLoading = false,
  pageSizeLabel,
  pageLabel,
  onPageChange,
  onPageSizeChange,
  // Props propres
  columns,
  data,
  className,
  enableRowSelection = true,
  enablePagination = true,
  enableToolbar = true,
  enableDragAndDrop = false,
  defaultPageSize = 5,
  rowActions,
  initialColumnVisibility = {},
  isLoading = false,
  skeletonRows = 5,
  skeletonColumnKinds = [],
  onReorder,
  onRowClick,
  dragIdKey = 'id' as keyof TData,
  manualPagination = false,
  rowSelection,
  onRowSelectionChange,
  getRowId: getRowIdProp,

  searchValue,
  onSearchChange,
  onSearchKeyDown,
  disableLocalSearch = false,
  externalFilters,
  onFiltersChange,
  disableLocalFilters = false,
  onResetFilters,
}: DataTableProps<TData, TValue>) {
  const t = useTranslations('tables');
  const resolvedSearchPlaceholder = searchPlaceholder ?? t('searchPlaceholder');
  const resolvedAddButtonText = addButtonText ?? t('add');
  const [localDataState, setLocalDataState] = React.useState(() => ({
    source: data,
    rows: data,
  }));
  const resolvedData = localDataState.source === data ? localDataState.rows : data;
  const isMobile = useIsMobile();

  const enhancedColumns = React.useMemo(() => {
    let enhanced: ColumnDef<TData, TValue>[] = [...columns];

    // Colonne de sélection en tête du tableau
    if (enableRowSelection) {
      enhanced = [
        {
          id: 'select',
          header: ({ table }) => (
            <div className="flex items-center justify-center">
              <Checkbox
                checked={table.getIsAllPageRowsSelected()}
                indeterminate={table.getIsSomePageRowsSelected()}
                onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
                aria-label={t('selectAll')}
                className="translate-y-0.5"
              />
            </div>
          ),
          cell: ({ row }) => (
            <div className="flex items-center justify-center">
              <Checkbox
                checked={row.getIsSelected()}
                onCheckedChange={(value) => row.toggleSelected(!!value)}
                aria-label={t('selectRow')}
                className="translate-y-0.5"
              />
            </div>
          ),
          enableSorting: false,
          enableHiding: false,
          size: 40,
        },

        ...enhanced,
      ];
    }

    // Colonne de glissement (drag handle) en premier
    if (enableDragAndDrop) {
      enhanced = [
        {
          id: 'drag',
          header: () => null,
          cell: ({ row }) => <DragHandle id={row.id} />,
          enableSorting: false,
          enableHiding: false,
          size: 40,
        },
        ...enhanced,
      ];
    }

    const actionsIndex = enhanced.findIndex((col) => col.id === 'actions');
    let actionsColumn: ColumnDef<TData, TValue> | undefined;
    if (actionsIndex !== -1) {
      actionsColumn = enhanced[actionsIndex];
      enhanced.splice(actionsIndex, 1);
    }

    // Ajouter la colonne d'actions à la fin
    if (actionsColumn) {
      enhanced = [...enhanced, actionsColumn];
    } else if (rowActions) {
      enhanced = [
        ...enhanced,
        {
          id: 'actions',
          cell: ({ row }: { row: { original: TData } }) => (
            <DataTableRowActions row={row.original} actions={rowActions} />
          ),
          enableSorting: false,
          enableHiding: false,
          size: 50,
        },
      ];
    }

    return enhanced;
  }, [columns, enableDragAndDrop, enableRowSelection, rowActions, t]);

  // Fonction pour générer un identifiant unique pour chaque ligne (nécessaire pour le drag & drop)
  const getRowId = React.useCallback(
    (row: TData, index: number) => {
      const id = row[dragIdKey];
      return id != null ? String(id) : String(index);
    },
    [dragIdKey],
  );

  const { table, pageSizeOptions: psOptions } = useDataTable({
    data: resolvedData,
    columns: enhancedColumns,
    enableRowSelection,
    rowSelection,
    onRowSelectionChange,
    defaultPageSize,
    pageSizeOptions,
    initialColumnVisibility,
    getRowId: getRowIdProp ?? (enableDragAndDrop ? getRowId : undefined),
    manualPagination,
    pageCount: manualPagination ? apiPageCount : undefined,
  });
  const resolvedSearchColumn =
    searchColumn ?? table.getAllLeafColumns().find((column) => column.getCanFilter())?.id ?? '';

  // 2. Mémoïsation des IDs pour éviter les re-calculs qui font ramer dnd-kit

  const dataIds = React.useMemo<UniqueIdentifier[]>(
    () => resolvedData.map((item, index) => String(item[dragIdKey] ?? index)),
    [resolvedData, dragIdKey],
  );

  // 3. Capteurs optimisés
  const sortableId = React.useId();
  const sensors = useSensors(
    useSensor(MouseSensor, {}),
    useSensor(TouchSensor, {}),
    useSensor(KeyboardSensor, {}),
  );

  // Gestionnaire de fin de glissement
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = dataIds.indexOf(String(active.id));
      const newIndex = dataIds.indexOf(String(over.id));
      if (oldIndex < 0 || newIndex < 0) return;
      const newData = arrayMove(resolvedData, oldIndex, newIndex);
      setLocalDataState({ source: data, rows: newData });
      onReorder?.(newData);
    }
  }

  // ═══════════════════════════════════════════════════════════
  // DÉTERMINATION DES FILTRES ACTIFS (local + distant)
  // ═══════════════════════════════════════════════════════════
  const hasExternalFilters = React.useMemo(() => {
    const hasSearch = disableLocalSearch && !!searchValue?.trim();
    const hasFacets =
      disableLocalFilters && externalFilters
        ? Object.values(externalFilters).some((arr) => arr.length > 0)
        : false;
    return hasSearch || hasFacets;
  }, [disableLocalFilters, disableLocalSearch, externalFilters, searchValue]);

  const hasTanStackFilters =
    table.getState().columnFilters.length > 0 || !!table.getState().globalFilter;

  const effectiveHasFilters = hasExternalFilters || hasTanStackFilters;

  const handleResetFilters = React.useCallback(() => {
    if (onResetFilters) {
      onResetFilters();
      return;
    }

    if (disableLocalFilters) {
      onFiltersChange?.({});
    } else {
      table.resetColumnFilters();
    }
    if (disableLocalSearch) {
      onSearchChange?.('');
    } else {
      if (resolvedSearchColumn) table.getColumn(resolvedSearchColumn)?.setFilterValue('');
    }
  }, [
    disableLocalFilters,
    disableLocalSearch,
    onFiltersChange,
    onResetFilters,
    onSearchChange,
    table,
    resolvedSearchColumn,
  ]);

  const toolbar = enableToolbar ? (
    <DataTableToolbar
      table={table}
      searchColumn={resolvedSearchColumn}
      showSearch={showSearch}
      searchPlaceholder={resolvedSearchPlaceholder}
      extraActions={extraActions}
      facetedFilters={facetedFilters}
      addButtonText={resolvedAddButtonText}
      onAddClick={onAddClick}
      searchValue={searchValue}
      onSearchChange={onSearchChange}
      onSearchKeyDown={onSearchKeyDown}
      disableLocalSearch={disableLocalSearch}
      externalFilters={externalFilters}
      onFiltersChange={onFiltersChange}
      disableLocalFilters={disableLocalFilters}
      onResetFilters={handleResetFilters}
    />
  ) : null;

  // ═══════════════════════════════════════════════════════════
  // VÉRIFICATION DES LIGNES RÉELLEMENT AFFICHÉES
  // ═══════════════════════════════════════════════════════════
  const hasRows = table.getRowModel().rows.length > 0;

  if (isLoading) {
    return (
      <div className={cn('flex flex-col gap-4', className)}>
        {toolbar}
        <DataTableSkeleton
          columns={
            isMobile ? Math.min(enhancedColumns.length, 2) : Math.min(enhancedColumns.length, 8)
          }
          rows={skeletonRows}
          columnKinds={table
            .getVisibleLeafColumns()
            .slice(0, isMobile ? 2 : 8)
            .map(
              (column, index) =>
                column.columnDef.meta?.skeletonKind ?? skeletonColumnKinds[index] ?? 'text',
            )}
        />
      </div>
    );
  }

  // ── État vide (hors tableau) ──────────────────────────
  if (!hasRows) {
    return (
      <div className={cn('flex flex-col gap-4', className)}>
        {toolbar}
        <div className="bg-card/50 min-h-50 flex w-full items-center justify-center rounded-md p-8 backdrop-blur-sm">
          <DataTableEmpty
            table={table}
            emptyIcon={emptyIcon}
            hasFilters={effectiveHasFilters}
            canCreate={canCreate}
            emptyDescription={emptyDescription}
            emptyMessage={emptyMessage}
            emptyTitle={emptyTitle}
            onCreateNew={onCreateNew}
            createButtonText={createButtonText}
            EmptyActionIcon={EmptyActionIcon}
            resetButtonText={resetButtonText}
            onResetFilters={handleResetFilters}
            className="border-none"
            EmptyIllustration={EmptyIllustration}
          />
        </div>
      </div>
    );
  }

  // ── 2. RENDU DU TABLEAU AVEC DONNÉES SÉCURISÉES ────────────────────
  // ── Rendu normal du tableau (corps simplifié, pas de fallback) ──
  const tableContent = enableDragAndDrop ? (
    <DndContext
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={handleDragEnd}
      sensors={sensors}
      id={sortableId}
    >
      <div className="rounded-xs overflow-hidden border">
        <Table>
          <TableHeader className="bg-muted sticky top-0 z-10">
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead
                    key={header.id}
                    colSpan={header.colSpan}
                    style={{ width: header.getSize() }}
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            <SortableContext items={dataIds} strategy={verticalListSortingStrategy}>
              {table.getRowModel().rows.map((row) => (
                <DraggableTableRow
                  key={row.id}
                  row={row}
                  isSelected={row.getIsSelected()}
                  onRowClick={onRowClick}
                />
              ))}
            </SortableContext>
          </TableBody>
        </Table>
      </div>
    </DndContext>
  ) : (
    <div className="rounded-xs overflow-hidden border">
      <Table>
        <TableHeader className="bg-muted sticky top-0 z-10">
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  colSpan={header.colSpan}
                  style={{ width: header.getSize() }}
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow
              key={row.id}
              className={cn(
                'group/row cursor-pointer transition-colors',
                'hover:bg-primary/5',
                row.getIsSelected() && 'bg-primary/10',
              )}
              onClick={(event) => {
                if (
                  (event.target as HTMLElement).closest(
                    'a,button,input,[role="checkbox"],[data-row-click-ignore]',
                  )
                ) {
                  return;
                }
                onRowClick?.(row.original);
              }}
              data-state={row.getIsSelected() && 'selected'}
            >
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {toolbar}
      {tableContent}
      {enablePagination && (
        <DataTablePagination
          table={manualPagination ? undefined : table}
          paginationMode={paginationMode}
          pageSizeOptions={psOptions}
          pageCount={apiPageCount}
          pageIndex={apiPageIndex}
          pageSize={
            manualPagination ? apiPageSize : table.getState().pagination.pageSize || apiPageSize
          }
          totalRows={totalRows}
          hasNextPage={hasNextPage}
          paginationLoading={paginationLoading}
          pageSizeLabel={pageSizeLabel}
          pageLabel={pageLabel}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      )}
    </div>
  );
}
