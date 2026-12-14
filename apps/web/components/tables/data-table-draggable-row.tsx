'use client';

/**
 * @module tables/data-table-draggable-row
 * @description Ligne TanStack compatible avec le réordonnancement par glisser-déposer.
 */

import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { flexRender, type Row } from '@tanstack/react-table';
import type { MouseEvent } from 'react';
import { TableCell, TableRow } from '@workspace/ui/components/table';
import { cn } from '@workspace/ui/lib/utils';
import { DragHandle } from './data-table-drag-handle';

/**
 * Propriétés de {@link DraggableTableRow}.
 *
 * @template TData Type des objets de ligne.
 */
export interface DraggableTableRowProps<TData> {
  /** Ligne TanStack dont les cellules visibles sont rendues. */
  row: Row<TData>;
  /** Indique si la ligne doit recevoir l'état visuel sélectionné. */
  isSelected?: boolean;
  /** Appelé lors d'un clic sur la ligne, sauf si celui-ci provient d'un contrôle interactif. */
  onRowClick?: (rowData: TData) => void;
  /** Classes CSS additionnelles appliquées à la ligne. */
  className?: string;
}

/**
 * Rend une ligne triable pour le contexte dnd-kit parent et conserve le rendu
 * défini par les cellules TanStack.
 *
 * @template TData Type des objets de ligne.
 * @param props Ligne, état de sélection et callback de clic.
 * @returns Une ligne de tableau réordonnable.
 */
export function DraggableTableRow<TData>({
  row,
  isSelected = false,
  onRowClick,
  className,
}: DraggableTableRowProps<TData>) {
  const { setNodeRef, transform, transition, isDragging } = useSortable({ id: row.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const handleClick = (event: MouseEvent<HTMLTableRowElement>) => {
    if ((event.target as HTMLElement).closest('button,input,[role="checkbox"]')) return;
    onRowClick?.(row.original);
  };

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      data-state={isSelected ? 'selected' : undefined}
      data-dragging={isDragging}
      className={cn(
        'group/row relative z-0 cursor-pointer transition-colors',
        'hover:bg-primary/5',
        isDragging && 'z-10 cursor-grabbing opacity-80',
        className,
      )}
      onClick={handleClick}
    >
      {row.getVisibleCells().map((cell) => (
        <TableCell key={cell.id}>
          {cell.column.id === 'drag' ? (
            <DragHandle id={row.id} />
          ) : (
            flexRender(cell.column.columnDef.cell, cell.getContext())
          )}
        </TableCell>
      ))}
    </TableRow>
  );
}
