'use client';

/**
 * @module tables/data-table-view-options
 * @description Menu de visibilité des colonnes masquables d'un tableau.
 */

import { Settings02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { Button } from '@workspace/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@workspace/ui/components/dropdown-menu';
import type { DataTableViewOptionsProps } from './types';

/**
 * Permet à l'utilisateur d'afficher ou masquer les colonnes configurées comme
 * masquables sur l'instance TanStack fournie.
 *
 * @template TData Type des objets de ligne.
 * @param props Instance TanStack dont les colonnes contrôlent la visibilité.
 * @returns Le déclencheur et le menu des colonnes visibles.
 */
export function DataTableViewOptions<TData>({ table }: DataTableViewOptionsProps<TData>) {
  const t = useTranslations('tables');
  const trigger = (
    <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 text-xs shadow-sm">
      <HugeiconsIcon icon={Settings02Icon} className="size-4" aria-hidden="true" />
      <span>{t('columns')}</span>
    </Button>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="end" className="w-[180px]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('visibleColumns')}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {table
            .getAllColumns()
            .filter((column) => column.getCanHide() && column.accessorFn !== undefined)
            .map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                className="capitalize"
                checked={column.getIsVisible()}
                onCheckedChange={(checked) => column.toggleVisibility(checked)}
              >
                {column.id}
              </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
