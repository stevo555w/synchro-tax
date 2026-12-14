'use client';

/**
 * @module tables/data-table-drag-handle
 * @description Poignée accessible utilisée pour déplacer une ligne dans un tableau sortable.
 */

import { GripVerticalIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { useSortable } from '@dnd-kit/sortable';
import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

/**
 * Propriétés de {@link DragHandle}.
 */
export interface DragHandleProps {
  /** Identifiant unique de la ligne, identique à celui du parent sortable. */
  id: string | number;
  /** Classes additionnelles. */
  className?: string;
}

/**
 * Rend le contrôle qui transmet les événements pointeur et clavier à dnd-kit.
 *
 * @param props Identifiant sortable de la ligne et classes de présentation facultatives.
 * @returns Un bouton accessible de glisser-déposer.
 */
export function DragHandle({ id, className }: DragHandleProps) {
  const t = useTranslations('tables');
  const { attributes, listeners, isDragging } = useSortable({ id });

  return (
    <Button
      type="button"
      {...attributes}
      {...listeners}
      variant="ghost"
      size="icon"
      aria-label={t('moveRow')}
      className={cn(
        'text-muted-foreground size-7 cursor-grab hover:bg-transparent',
        isDragging && 'cursor-grabbing opacity-50',
        className,
      )}
      onClick={(event) => event.stopPropagation()}
    >
      <HugeiconsIcon icon={GripVerticalIcon} className="size-4" aria-hidden="true" />
    </Button>
  );
}
