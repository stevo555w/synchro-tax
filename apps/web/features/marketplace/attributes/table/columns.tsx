/**
 * Colonnes localisées du tableau des définitions d'attributs Marketplace.
 *
 * Chaque colonne montre une propriété utile à l'administration: nom, code,
 * domaine, type, valeurs autorisées, caractère obligatoire, ordre, statut et
 * dernière mise à jour. La recherche du nom couvre également le code stable.
 * Les actions sont transmises à la page appelante, qui possède les mutations
 * et la confirmation de désactivation. L'ouverture de la fiche et du
 * formulaire passe par le ResourceOverlay partagé.
 *
 * Dépend de :
 *   - `@tanstack/react-table` et `@workspace/contracts`;
 *   - les composants partagés de tableau, date et valeur indisponible;
 *   - les messages `marketplace.attributes.table` et
 *     `marketplace.productTypes`.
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
  Menu01Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { AttributeDefinitionResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { Spinner } from '@/components/common/loading';
import type { Locale } from '@/i18n/routing';

import { AttributeAllowedValuesPreview } from '../allowed-values-preview';
import { ATTRIBUTE_SCOPE_PRESENTATION, ATTRIBUTE_VALUE_TYPE_PRESENTATION } from '../presentation';
import type { AttributeDefinitionColumnId, AttributeDefinitionTableActions } from './types';

/**
 * Construit les colonnes triables et localisées des définitions.
 *
 * @param actions Callbacks fournis par la page pour chaque action de ligne.
 * @param isMutating Désactive les actions pendant une mutation en cours.
 * @returns Colonnes TanStack adaptées au catalogue global d'attributs.
 */
export function useAttributeDefinitionColumns(
  actions: AttributeDefinitionTableActions,
  isMutating: boolean,
): ColumnDef<AttributeDefinitionResponse>[] {
  const t = useTranslations('marketplace.attributes');
  const tableT = useTranslations('marketplace.attributes.table');
  const productTypeT = useTranslations('marketplace.productTypes');
  const locale = useLocale() as Locale;

  return [
    {
      accessorKey: 'name',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={tableT('columns.name')} icon={Tag01Icon} />
      ),
      filterFn: (row, _columnId, filterValue) => {
        const search = String(filterValue ?? '')
          .trim()
          .toLocaleLowerCase(locale);
        if (!search) return true;
        return `${row.original.name} ${row.original.code}`
          .toLocaleLowerCase(locale)
          .includes(search);
      },
      cell: ({ row }) => (
        <span className="block min-w-32 truncate text-sm font-medium">{row.original.name}</span>
      ),
      enableSorting: true,
      size: 190,
    },
    {
      accessorKey: 'code',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={tableT('columns.code')} icon={Tag01Icon} />
      ),
      cell: ({ row }) => (
        <code className="text-muted-foreground block max-w-24 truncate font-mono text-xs">
          {row.original.code}
        </code>
      ),
      enableSorting: true,
      size: 105,
    },
    {
      accessorKey: 'productTypeScope',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={tableT('columns.scope')} icon={Tag01Icon} />
      ),
      cell: ({ row }) => {
        const presentation = ATTRIBUTE_SCOPE_PRESENTATION[row.original.productTypeScope];
        return (
          <Badge
            variant="outline"
            className={`gap-1.5 whitespace-nowrap rounded-full ${presentation.badgeClassName}`}
          >
            <HugeiconsIcon icon={presentation.icon} className="size-3.5" aria-hidden />
            {productTypeT(`scopes.${row.original.productTypeScope}`)}
          </Badge>
        );
      },
      enableSorting: true,
      size: 165,
    },
    {
      accessorKey: 'valueType',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tableT('columns.valueType')}
          icon={Menu01Icon}
        />
      ),
      cell: ({ row }) => {
        const presentation = ATTRIBUTE_VALUE_TYPE_PRESENTATION[row.original.valueType];
        return (
          <Badge
            variant="outline"
            className={`gap-1.5 whitespace-nowrap rounded-full ${presentation.badgeClassName}`}
          >
            <HugeiconsIcon icon={presentation.icon} className="size-3.5" aria-hidden />
            {t(`valueTypes.${row.original.valueType}`)}
          </Badge>
        );
      },
      enableSorting: true,
      size: 145,
    },
    {
      accessorKey: 'possibleValues',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tableT('columns.possibleValues')}
          icon={Menu01Icon}
        />
      ),
      cell: ({ row }) => {
        const values = row.original.possibleValues ?? [];
        if (values.length === 0) {
          return <UnavailableValue label={tableT('noPossibleValues')} className="text-xs" />;
        }

        return (
          <AttributeAllowedValuesPreview
            values={values}
            label={tableT('columns.possibleValues')}
            valueClassName={
              ATTRIBUTE_VALUE_TYPE_PRESENTATION[row.original.valueType].badgeClassName
            }
            moreLabel={(count) => tableT('moreValues', { count })}
          />
        );
      },
      enableSorting: false,
      size: 300,
    },
    {
      accessorKey: 'isRequired',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tableT('columns.required')}
          icon={CheckmarkCircle02Icon}
        />
      ),
      cell: ({ row }) => {
        const isRequired = row.original.isRequired;
        return (
          <Badge variant={isRequired ? 'default' : 'outline'} className="gap-1.5 rounded-full">
            <HugeiconsIcon
              icon={isRequired ? CheckmarkCircle02Icon : CancelCircleIcon}
              className="size-3.5"
              aria-hidden
            />
            {t(isRequired ? 'status.required' : 'status.optional')}
          </Badge>
        );
      },
      enableSorting: true,
      size: 130,
    },
    {
      accessorKey: 'sortOrder',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tableT('columns.sortOrder')}
          icon={Clock01Icon}
        />
      ),
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">{row.original.sortOrder}</span>
      ),
      enableSorting: true,
      size: 105,
    },
    {
      accessorKey: 'isActive',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tableT('columns.status')}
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
      enableSorting: true,
      size: 125,
    },
    {
      accessorKey: 'updatedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tableT('columns.updatedAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => <DateDisplay value={row.original.updatedAt} variant="datetime" />,
      enableSorting: true,
      size: 175,
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">{tableT('columns.actions')}</span>,
      cell: ({ row }) => (
        <DataTableRowActions
          row={row.original}
          actions={{
            onEdit: actions.onEdit,
            canEdit: () => !isMutating,
            customActions: [
              {
                label: t(row.original.isActive ? 'actions.disable' : 'actions.enable'),
                icon: isMutating ? (
                  <Spinner size="sm" />
                ) : (
                  <HugeiconsIcon
                    icon={row.original.isActive ? CancelCircleIcon : CheckmarkCircle02Icon}
                    className="size-4"
                    aria-hidden
                  />
                ),
                disabled: isMutating,
                className: row.original.isActive ? 'text-destructive' : undefined,
                onClick: (definition) =>
                  definition.isActive
                    ? actions.onRequestDisable(definition)
                    : actions.onEnable(definition),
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
 * Calcule la visibilité initiale des colonnes facultativement masquées.
 *
 * @param hiddenColumns Identifiants des colonnes à masquer à l'ouverture.
 * @returns État de visibilité accepté par TanStack Table.
 */
export function getAttributeDefinitionInitialColumnVisibility(
  hiddenColumns: readonly AttributeDefinitionColumnId[] = [],
): Record<string, boolean> {
  const visibility: Record<string, boolean> = {};
  for (const columnId of hiddenColumns) visibility[columnId] = false;
  return visibility;
}
