// src/components/tables/index.ts

/**
 * @module tables/index
 * @description Point d'entrée des composants de tableau réutilisables.
 * Les colonnes et configurations métier appartiennent aux features et
 * s'appuient sur leurs contrats API.
 */

export { DataTable } from './data-table';
export { DraggableTableRow } from './data-table-draggable-row';
export type { DraggableTableRowProps } from './data-table-draggable-row';
export { DataTableToolbar } from './data-table-toolbar';
export { DataTableViewOptions } from './data-table-view-options';
export { DataTablePagination } from './data-table-pagination';
export { DataTableColumnHeader } from './data-table-column-header';
export { DataTableFacetedFilter } from './data-table-faceted-filter';
export { DataTableRowActions } from './data-table-row-actions';
export { DataTableSkeleton } from './data-table-skeleton';
export type { DataTableSkeletonProps } from './data-table-skeleton';
export { DragHandle } from './data-table-drag-handle';
export type { DragHandleProps } from './data-table-drag-handle';
export { DataTableEmpty } from './data-table-empty';
export { useDataTable } from './use-data-table';
export type { UseDataTableProps } from './use-data-table';
export type * from './types';
