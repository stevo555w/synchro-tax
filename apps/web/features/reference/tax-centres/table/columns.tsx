'use client';

/**
 * @module reference/tax-centres/table/columns
 * @description Fabrique les colonnes de lecture et d'édition inline des
 * centres fiscaux.
 *
 * Le `code` reste immuable et est donc présenté en lecture seule. Le nom,
 * la catégorie, la ville et le statut peuvent être mis à jour uniquement
 * lorsque `onUpdateTaxCentre` est fourni. L'administration parente est
 * affichée comme avatar + nom + pays/type pour conserver le contexte.
 *
 * Toutes les colonnes supportent les options de visibilité de
 * `TaxCentreColumnConfig`; la colonne actions n'est créée que lorsqu'au
 * moins une action est réellement disponible.
 *
 * Dépend de :
 * - `@tanstack/react-table` (`ColumnDef`)
 * - `next-intl` (`useTranslations`)
 * - `zod` (`z`)
 * - `@hugeicons/core-free-icons`
 * - `@/components/tables/factory`
 *
 * Utilisé par :
 * - `./table.tsx`
 */
import {
  Building03Icon,
  CheckmarkCircle02Icon,
  City01Icon,
  CodeIcon,
  InformationCircleIcon,
  MapPinIcon,
  PencilEdit01Icon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { StatusBadge } from '@/components/common/status-badge';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createAvatarWithTextColumn,
  createCodeColumn,
  createEditableColumn,
  getTextInitials,
} from '@/components/tables/factory';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import type { TaxCentreColumnsOptions, TaxCentreRow } from './types';

/** Construit les colonnes complètes du référentiel des centres fiscaux. */
export function useTaxCentreColumns(options: TaxCentreColumnsOptions): ColumnDef<TaxCentreRow>[] {
  const t = useTranslations('admin.reference.taxCentres');
  const config = options.columnConfig ?? {};
  const update = options.onUpdateTaxCentre;
  const isEditable = update !== undefined;
  const columns: ColumnDef<TaxCentreRow>[] = [];

  if (config.showAuthority !== false) {
    columns.push(
      createAvatarWithTextColumn<TaxCentreRow>({
        accessorKey: 'authorityId',
        title: t('table.authority'),
        icon: Building03Icon,
        getAvatarUrl: () => options.authority.logoUrl ?? undefined,
        getInitials: () => getTextInitials(options.authority.name),
        getPrimaryText: () => options.authority.name,
        getPrimaryHref: () =>
          overlayPath(adminPaths.referenceTaxAuthorities, {
            mode: 'view',
            id: options.authority.id,
          }),
        getSecondaryText: () => `${options.authority.countryCode} · ${options.authority.kind}`,
        avatarSize: 'sm',
        avatarShape: 'wide',
        avatarBackgroundClassName: 'bg-white',
        enableSorting: false,
        size: 260,
      }),
    );
  }

  if (config.showCode !== false) {
    columns.push(
      createCodeColumn<TaxCentreRow, string>({
        accessorKey: 'code',
        title: t('table.code'),
        icon: CodeIcon,
        textSize: 'xs',
        getTooltip: (code, row) => `${code} — ${row.name}`,
        size: 180,
      }),
    );
  }

  if (config.showName !== false) {
    columns.push(
      isEditable
        ? createEditableColumn<TaxCentreRow, string>({
            accessorKey: 'name',
            title: t('table.name'),
            icon: City01Icon,
            editType: 'text',
            schema: z.string().trim().min(1, t('validation.required')).max(200),
            renderRead: (name) => (
              <span className="max-w-80 truncate text-sm font-medium">{name}</span>
            ),
            onSave: (centre, name) => update!(centre, { name: name.trim() }),
            enableSorting: true,
            size: 280,
          })
        : {
            accessorKey: 'name',
            header: ({ column }) => (
              <DataTableColumnHeader column={column} title={t('table.name')} icon={City01Icon} />
            ),
            cell: ({ row }) => (
              <span className="max-w-80 truncate text-sm font-medium">{row.original.name}</span>
            ),
            enableSorting: true,
            size: 280,
          },
    );
  }

  if (config.showCategory !== false) {
    columns.push(
      isEditable
        ? createEditableColumn<TaxCentreRow, string | null>({
            accessorKey: 'category',
            title: t('table.category'),
            icon: Tag01Icon,
            editType: 'text',
            schema: z.preprocess((value) => value ?? null, z.string().trim().max(100).nullable()),
            renderRead: (category) => (
              <span className="text-muted-foreground text-xs">
                {category?.trim() || t('table.notProvided')}
              </span>
            ),
            onSave: (centre, category) => {
              const normalized = category?.trim() ?? '';
              return update!(centre, { category: normalized || null });
            },
            enableSorting: true,
            size: 140,
          })
        : {
            accessorKey: 'category',
            header: ({ column }) => (
              <DataTableColumnHeader column={column} title={t('table.category')} icon={Tag01Icon} />
            ),
            cell: ({ row }) => (
              <span className="text-muted-foreground text-xs">
                {row.original.category ?? t('table.notProvided')}
              </span>
            ),
            enableSorting: true,
            size: 140,
          },
    );
  }

  if (config.showCity !== false) {
    columns.push(
      isEditable
        ? createEditableColumn<TaxCentreRow, string | null>({
            accessorKey: 'city',
            title: t('table.city'),
            icon: MapPinIcon,
            editType: 'text',
            schema: z.preprocess((value) => value ?? null, z.string().trim().max(100).nullable()),
            renderRead: (city) => (
              <span className="text-muted-foreground text-xs">
                {city?.trim() || t('table.notProvided')}
              </span>
            ),
            onSave: (centre, city) => {
              const normalized = city?.trim() ?? '';
              return update!(centre, { city: normalized || null });
            },
            enableSorting: true,
            size: 160,
          })
        : {
            accessorKey: 'city',
            header: ({ column }) => (
              <DataTableColumnHeader column={column} title={t('table.city')} icon={MapPinIcon} />
            ),
            cell: ({ row }) => (
              <span className="text-muted-foreground text-xs">
                {row.original.city ?? t('table.notProvided')}
              </span>
            ),
            enableSorting: true,
            size: 160,
          },
    );
  }

  if (config.showStatus !== false) {
    columns.push(
      isEditable
        ? createEditableColumn<TaxCentreRow, boolean>({
            accessorKey: 'isActive',
            title: t('table.status'),
            icon: CheckmarkCircle02Icon,
            editType: 'switch',
            schema: z.boolean(),
            renderRead: (isActive) => <StatusBadge status={isActive ? 'active' : 'inactive'} />,
            onSave: (centre, isActive) => update!(centre, { isActive }),
            enableSorting: true,
            size: 120,
          })
        : {
            accessorKey: 'isActive',
            header: ({ column }) => (
              <DataTableColumnHeader
                column={column}
                title={t('table.status')}
                icon={CheckmarkCircle02Icon}
              />
            ),
            cell: ({ row }) => (
              <StatusBadge status={row.original.isActive ? 'active' : 'inactive'} />
            ),
            enableSorting: true,
            size: 120,
          },
    );
  }

  const actions = options.actions;
  if (
    config.showActions !== false &&
    actions &&
    (actions.onViewDetails || actions.onEdit || actions.onDelete)
  ) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.actions')} icon={PencilEdit01Icon} />
      ),
      cell: ({ row }) => (
        <DataTableRowActions
          row={row.original}
          actions={{
            onDelete: actions.onDelete,
            customActions: [
              ...(actions.onViewDetails
                ? [
                    {
                      label: t('actions.viewDetails'),
                      icon: (
                        <HugeiconsIcon
                          icon={InformationCircleIcon}
                          className="size-4"
                          aria-hidden
                        />
                      ),
                      onClick: actions.onViewDetails,
                    },
                  ]
                : []),
              ...(actions.onEdit
                ? [
                    {
                      label: t('actions.edit'),
                      icon: (
                        <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
                      ),
                      onClick: actions.onEdit,
                    },
                  ]
                : []),
            ],
          }}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 56,
    });
  }

  return columns;
}
