'use client';

/**
 * @module tables/use-data-table
 * @description Hook personnalisé pour gérer l'état d'un tableau TanStack Table avec options avancées
 * @author Stive Junior
 * @version 1.0.0
 */

import * as React from 'react';
import {
  type ColumnFiltersState,
  type SortingState,
  type VisibilityState,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type OnChangeFn,
  type RowSelectionState,
} from '@tanstack/react-table';

/**
 * Options du hook {@link useDataTable}.
 *
 * @template TData Type des objets de ligne.
 * @template TValue Type des valeurs de colonnes.
 */
export interface UseDataTableProps<TData, TValue> {
  /** Données du tableau */
  data: TData[];
  /** Colonnes définies */
  columns: ColumnDef<TData, TValue>[];
  /** Activer la sélection des lignes */
  enableRowSelection?: boolean;
  /** État contrôlé des lignes sélectionnées. */
  rowSelection?: RowSelectionState;
  /** Callback de changement de sélection. */
  onRowSelectionChange?: (selection: RowSelectionState) => void;
  /** Taille de page par défaut */
  defaultPageSize?: number;
  /** Options de tailles de page */
  pageSizeOptions?: number[];
  /** Visibilité initiale des colonnes */
  initialColumnVisibility?: Record<string, boolean>;
  /** Fonction pour générer un identifiant unique pour chaque ligne (utilisé pour le drag & drop) */
  getRowId?: (row: TData, index: number) => string;
  /** Désactive la pagination locale lorsque les pages viennent du serveur. */
  manualPagination?: boolean;
  /** Nombre de pages fourni par le serveur. */
  pageCount?: number;
}

/**
 * Hook central pour la configuration d'une table TanStack.
 *
 * Il conserve la sélection, la visibilité, les filtres, le tri et la
 * pagination dans l'état React. La sélection peut être contrôlée par l'appelant
 * pour synchroniser les actions groupées; `getRowId` fournit alors des clés
 * stables entre les pages. `manualPagination` délègue le découpage des pages
 * au serveur tout en conservant l'instance TanStack.
 *
 * @template TData Type des objets de ligne.
 * @template TValue Type des valeurs de colonnes.
 * @param props Données, colonnes et options de comportement de la table.
 * @returns Instance TanStack et options de tailles de page.
 *
 * @example
 * ```tsx
 * const { table, pageSizeOptions } = useDataTable({
 *   data: rows,
 *   columns,
 *   enableRowSelection: true,
 *   getRowId: (row, index) => String(row.id ?? index),
 *   defaultPageSize: 10,
 * });
 * ```
 */
export function useDataTable<TData, TValue>({
  data,
  columns,
  enableRowSelection = true,
  rowSelection,
  onRowSelectionChange,
  defaultPageSize = 10,
  pageSizeOptions = [10, 20, 30, 40, 50],
  initialColumnVisibility = {},
  getRowId,
  manualPagination = false,
  pageCount,
}: UseDataTableProps<TData, TValue>) {
  const [internalRowSelection, setInternalRowSelection] = React.useState<RowSelectionState>({});
  const currentRowSelection = rowSelection ?? internalRowSelection;
  const handleRowSelectionChange = React.useCallback<OnChangeFn<RowSelectionState>>(
    (updater) => {
      const nextRowSelection =
        typeof updater === 'function' ? updater(currentRowSelection) : updater;
      if (rowSelection === undefined) setInternalRowSelection(nextRowSelection);
      onRowSelectionChange?.(nextRowSelection);
    },
    [currentRowSelection, onRowSelectionChange, rowSelection],
  );
  const [columnVisibility, setColumnVisibility] =
    React.useState<VisibilityState>(initialColumnVisibility);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [pagination, setPagination] = React.useState({
    pageIndex: 0,
    pageSize: defaultPageSize,
  });

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnVisibility,
      rowSelection: currentRowSelection,
      columnFilters,
      pagination,
    },
    initialState: {
      pagination: { pageSize: defaultPageSize },
    },
    enableRowSelection,
    onRowSelectionChange: handleRowSelectionChange,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
    manualPagination,
    pageCount,
    getRowId,
  });

  return {
    table,
    pageSizeOptions,
  };
}
