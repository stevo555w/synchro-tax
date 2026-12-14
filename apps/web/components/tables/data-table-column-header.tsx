'use client';

/**
 * @module tables/data-table-column-header
 * @description En-tête de colonne avec icône sémantique, tri et visibilité.
 */

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  MoreHorizontalIcon,
  TableIcon,
  UnfoldMoreIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { Button } from '@workspace/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@workspace/ui/components/dropdown-menu';
import { cn } from '@workspace/ui/lib/utils';
import type { DataTableColumnHeaderProps } from './types';

/**
 * Affiche le titre avec l'icône explicitement fournie par la ressource.
 * Les colonnes sans icône explicitement configurée gardent le fallback
 * générique, sans déduire une icône globale depuis leur identifiant.
 * Affiche ensuite les actions de tri et de visibilité disponibles.
 * Le menu reste disponible sur mobile.
 *
 * @template TData Type des objets de ligne.
 * @template TValue Type de la valeur portée par la colonne.
 * @param props Colonne TanStack et options de présentation.
 * @returns L'en-tête de colonne correspondant à l'appareil et aux capacités de la colonne.
 */
export function DataTableColumnHeader<TData, TValue>({
  column,
  title,
  icon,
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  const t = useTranslations('tables');
  const sorted = column.getIsSorted();
  const canSort = column.getCanSort();
  const canHide = column.getCanHide();
  const titleIcon = icon ?? TableIcon;
  const sortIcon =
    sorted === 'desc' ? ArrowDown01Icon : sorted === 'asc' ? ArrowUp01Icon : UnfoldMoreIcon;
  const trigger = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="data-popup-open:bg-accent -ml-3 h-8"
      aria-label={title}
    >
      <HugeiconsIcon icon={titleIcon} className="mr-1 size-4" aria-hidden="true" />
      <span>{title}</span>
      {canSort ? (
        <HugeiconsIcon icon={sortIcon} className="ml-2 size-4" aria-hidden="true" />
      ) : (
        <HugeiconsIcon icon={MoreHorizontalIcon} className="ml-2 size-4" aria-hidden="true" />
      )}
    </Button>
  );

  if (!canSort && !canHide) {
    return (
      <div className={cn('flex items-center gap-2', className)}>
        <HugeiconsIcon icon={titleIcon} className="text-muted-foreground size-4" aria-hidden />
        <span>{title}</span>
      </div>
    );
  }

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger} />
        <DropdownMenuContent align="start" className="w-62 min-w-62 p-1">
          {canSort && (
            <>
              <DropdownMenuItem
                className="min-h-10 gap-2.5 px-3 text-sm"
                onClick={() => column.toggleSorting(false)}
              >
                <HugeiconsIcon icon={ArrowUp01Icon} className="size-4 shrink-0" aria-hidden />
                <span>{t('sortAscending')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                className="min-h-10 gap-2.5 px-3 text-sm"
                onClick={() => column.toggleSorting(true)}
              >
                <HugeiconsIcon icon={ArrowDown01Icon} className="size-4 shrink-0" aria-hidden />
                <span>{t('sortDescending')}</span>
              </DropdownMenuItem>
            </>
          )}
          {canSort && canHide && <DropdownMenuSeparator className="my-1.5" />}
          {canHide && (
            <DropdownMenuItem
              className="min-h-10 gap-2.5 px-3 text-sm"
              onClick={() => column.toggleVisibility(false)}
            >
              <HugeiconsIcon icon={ViewOffSlashIcon} className="size-4 shrink-0" aria-hidden />
              <span>{t('hideColumn')}</span>
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
