/**
 * Colonnes localisées du tableau des types de produits du référentiel global.
 *
 * Chaque colonne expose un tri cohérent, un en-tête iconifié et une cellule
 * adaptée à la donnée (icône résolue, badge de scope/statut, compteur ou date).
 * La recherche de la colonne Libellé couvre aussi le code stable. Les actions
 * de ligne ouvrent les overlays fournis par la page appelante.
 *
 * Dépend de :
 *   - `@tanstack/react-table` (contrats de colonnes);
 *   - `@workspace/contracts` (`ProductTypeResponse`);
 *   - composants communs de tableau, date et résolution d'icône;
 *   - `marketplace.productTypes` et `marketplace.productTypes.table`
 *     (messages localisés).
 *
 * Utilisé par :
 *   - `./table.tsx`.
 */

'use client';

import type { ColumnDef } from '@tanstack/react-table';
import {
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  EyeIcon,
  Image01Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { ProductTypeResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { Icon } from '@/components/common/icon';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { ReferenceLink } from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

import type { ProductTypeColumnId, ProductTypeTableActions } from './types';

/**
 * Construit les colonnes affichables et triables du référentiel.
 *
 * @param actions Callbacks de navigation vers la fiche et le formulaire.
 * @returns Colonnes TanStack localisées, avec une colonne d'actions finale.
 */
export function useProductTypesColumns(
  actions: ProductTypeTableActions,
): ColumnDef<ProductTypeResponse>[] {
  const t = useTranslations('marketplace.productTypes.table');
  const productTypeT = useTranslations('marketplace.productTypes');
  const locale = useLocale() as Locale;

  return [
    {
      accessorKey: 'label',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.name')} icon={Tag01Icon} />
      ),
      filterFn: (row, _columnId, filterValue) => {
        const search = String(filterValue ?? '')
          .trim()
          .toLocaleLowerCase(locale);
        if (!search) return true;
        return `${row.original.label} ${row.original.code}`
          .toLocaleLowerCase(locale)
          .includes(search);
      },
      cell: ({ row }) => (
        <ReferenceLink
          href={overlayPath(adminPaths.marketplaceProductTypes, {
            mode: 'view',
            id: row.original.code,
          })}
          className="block min-w-36 truncate text-sm font-medium"
        >
          {row.original.label}
        </ReferenceLink>
      ),
      enableSorting: true,
      size: 210,
    },
    {
      accessorKey: 'code',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.code')} icon={Tag01Icon} />
      ),
      cell: ({ row }) => (
        <code className="text-muted-foreground font-mono text-xs">{row.original.code}</code>
      ),
      enableSorting: true,
      size: 150,
    },
    {
      accessorKey: 'iconName',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.icon')} icon={Image01Icon} />
      ),
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <span className="bg-muted text-primary flex size-8 shrink-0 items-center justify-center rounded-md dark:bg-blue-500/25 dark:text-white">
            <Icon name={row.original.iconName ?? row.original.code} size={16} />
          </span>
          {row.original.iconName ? (
            <code className="text-muted-foreground font-mono text-xs">{row.original.iconName}</code>
          ) : (
            <UnavailableValue label={t('values.defaultIcon')} className="text-xs" />
          )}
        </div>
      ),
      enableSorting: false,
      size: 150,
    },
    {
      accessorKey: 'scope',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.scope')} icon={Tag01Icon} />
      ),
      cell: ({ row }) => (
        <Badge variant="outline" className="gap-1.5 rounded-full">
          <HugeiconsIcon icon={Tag01Icon} className="size-3.5" aria-hidden />
          {productTypeT(`scopes.${row.original.scope}`)}
        </Badge>
      ),
      filterFn: (row, columnId, filterValue) => {
        const selected = Array.isArray(filterValue) ? filterValue : [];
        return selected.length === 0 || selected.includes(String(row.getValue(columnId)));
      },
      enableSorting: true,
      size: 150,
    },
    {
      accessorKey: 'attributeDefinitionCount',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.attributes')} icon={Tag01Icon} />
      ),
      cell: ({ row }) => (
        <Badge variant="secondary" className="gap-1.5 rounded-full tabular-nums">
          <HugeiconsIcon icon={Tag01Icon} className="size-3.5" aria-hidden />
          {new Intl.NumberFormat(locale).format(row.original.attributeDefinitionCount)}
        </Badge>
      ),
      enableSorting: true,
      size: 140,
    },
    {
      accessorKey: 'sortOrder',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.sortOrder')} icon={Clock01Icon} />
      ),
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">{row.original.sortOrder}</span>
      ),
      enableSorting: true,
      size: 110,
    },
    {
      accessorKey: 'isActive',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.status')}
          icon={CheckmarkCircle02Icon}
        />
      ),
      cell: ({ row }) => {
        const isActive = row.original.isActive;
        return (
          <Badge variant={isActive ? 'default' : 'secondary'} className="gap-1.5 rounded-full">
            <HugeiconsIcon
              icon={isActive ? CheckmarkCircle02Icon : CancelCircleIcon}
              className="size-3.5"
              aria-hidden
            />
            {productTypeT(isActive ? 'status.active' : 'status.inactive')}
          </Badge>
        );
      },
      filterFn: (row, columnId, filterValue) => {
        const selected = Array.isArray(filterValue) ? filterValue : [];
        return selected.length === 0 || selected.includes(String(row.getValue(columnId)));
      },
      enableSorting: true,
      size: 125,
    },
    {
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.createdAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => <DateDisplay value={row.original.createdAt} variant="datetime" />,
      enableSorting: true,
      size: 180,
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">{t('columns.actions')}</span>,
      cell: ({ row }) => (
        <DataTableRowActions
          row={row.original}
          actions={{
            onEdit: (productType) => actions.onEdit(productType.code),
            customActions: [
              {
                label: t('actions.viewDetails'),
                icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
                onClick: (productType) => actions.onViewDetails(productType.code),
              },
              {
                label: productTypeT('detail.manageAttributes'),
                icon: <HugeiconsIcon icon={Tag01Icon} className="size-4" aria-hidden />,
                onClick: (productType) => actions.onManageAttributes(productType.code),
              },
            ],
          }}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 52,
    },
  ];
}

/**
 * Construit la visibilité initiale des colonnes facultativement cachées.
 *
 * @param hiddenColumns Identifiants de colonnes à masquer à l'ouverture.
 * @returns État de visibilité accepté par TanStack Table.
 */
export function getProductTypeInitialColumnVisibility(
  hiddenColumns: readonly ProductTypeColumnId[] = [],
): Record<string, boolean> {
  const visibility: Record<string, boolean> = {};
  for (const columnId of hiddenColumns) visibility[columnId] = false;
  return visibility;
}
