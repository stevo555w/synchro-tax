'use client';

/**
 * Fabrique localisée de colonnes pour les catégories Marketplace globales et
 * organisationnelles. Les colonnes de détails et de mutations sont
 * configurables; les liens d'ouverture sont fournis par l'appelant afin de
 * respecter le périmètre et les routes d'overlay.
 *
 * Dépend de TanStack Table, des fabriques de colonnes partagées, des
 * composants de date/valeur indisponible et des traductions
 * `marketplace.categories.table`.
 */

import type { ColumnDef } from '@tanstack/react-table';
import Image from 'next/image';
import {
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  EyeIcon,
  Image01Icon,
  InformationCircleIcon,
  PencilEdit01Icon,
  PlusSignCircleIcon,
  Tag01Icon,
  StructureIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import { Icon } from '@/components/common/icon';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { createBadgeColumn, createCodeColumn, ReferenceLink } from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

import type {
  CategoriesColumnConfig,
  CategoryColumnId,
  CategoryRow,
  CategoryRowActions,
} from './types';

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes TanStack correspondant à la configuration reçue.
 * Les colonnes de nom, code et statut sont disponibles par défaut; l'appelant
 * peut retirer des métadonnées et actions selon la portée ou l'écran.
 *
 * @param actions      Callbacks du menu.
 * @param config       Inclusions/exclusions.
 * @param parentLookup Résolveur `parentId` → `CategoryRow` (optionnel).
 * @returns Colonnes localisées à fournir à `CategoriesTable`.
 */
export function useCategoriesColumns(
  actions?: CategoryRowActions,
  config: CategoriesColumnConfig = {},
  parentLookup?: (parentId: string) => CategoryRow | null,
  detailHref: (id: string) => string = (id) =>
    overlayPath(adminPaths.marketplaceCategories, { mode: 'view', id }),
): ColumnDef<CategoryRow>[] {
  const t = useTranslations('marketplace.categories.table');
  const tTables = useTranslations('tables');
  const locale = useLocale() as Locale;

  const columns: ColumnDef<CategoryRow>[] = [];

  // ── 1. Nom + image + code ─────────────────────────────────────────
  if (config.showName !== false) {
    columns.push({
      accessorKey: 'name',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.name')} icon={Tag01Icon} />
      ),
      cell: ({ row }) => {
        const category = row.original;
        return (
          <div className="flex min-w-56 items-center gap-3">
            <div className="bg-muted ring-border relative aspect-[4/3] w-16 shrink-0 overflow-hidden rounded-md ring-1">
              {config.showImage !== false && category.imageUrl ? (
                <Image
                  src={category.imageUrl}
                  alt=""
                  fill
                  unoptimized
                  sizes="64px"
                  className="object-cover"
                />
              ) : (
                <div className="from-primary/10 via-muted to-accent/15 flex size-full items-center justify-center bg-gradient-to-br">
                  <HugeiconsIcon icon={Tag01Icon} className="text-primary/50 size-5" aria-hidden />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <ReferenceLink
                href={detailHref(category.id)}
                className="block truncate text-sm font-medium"
              >
                {category.name}
              </ReferenceLink>
              <code className="text-muted-foreground block truncate font-mono text-xs">
                {category.code}
              </code>
            </div>
          </div>
        );
      },
      enableSorting: true,
      size: 310,
    });
  }

  // ── 2. Code (chip mono, immuable) ─────────────────────────────────
  if (config.showCode !== false) {
    columns.push(
      createCodeColumn<CategoryRow, string>({
        accessorKey: 'code',
        title: t('columns.code'),
        icon: Tag01Icon,
        textSize: 'xs',
        getTooltip: (code) => code,
        enableSorting: true,
        size: 130,
      }),
    );
  }

  if (config.showProductCount !== false) {
    columns.push({
      accessorKey: 'productCount',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.products')} icon={Tag01Icon} />
      ),
      cell: ({ row }) =>
        typeof row.original.productCount === 'number' ? (
          <span className="text-sm font-medium tabular-nums">
            {new Intl.NumberFormat(locale).format(row.original.productCount)}
          </span>
        ) : (
          <UnavailableValue label={t('values.notAvailable')} className="text-xs" />
        ),
      enableSorting: false,
      size: 110,
    });
  }

  // ── 3. Parent (lien ou racine) ────────────────────────────────────
  if (config.showParent !== false) {
    columns.push({
      accessorKey: 'parentId',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.parent')} icon={StructureIcon} />
      ),
      cell: ({ row }) => {
        const parentId = row.original.parentId;
        if (!parentId) {
          return (
            <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
              <HugeiconsIcon icon={StructureIcon} className="size-3.5 shrink-0" aria-hidden />
              {t('values.root')}
            </span>
          );
        }
        const parent = parentLookup?.(parentId) ?? null;
        return (
          <ReferenceLink
            href={detailHref(parentId)}
            className="inline-flex items-center gap-1.5 text-sm"
            title={parentId}
          >
            <HugeiconsIcon
              icon={StructureIcon}
              className="text-muted-foreground size-3.5 shrink-0"
              aria-hidden
            />
            <span className="truncate">{parent?.name ?? parentId.slice(0, 8)}</span>
          </ReferenceLink>
        );
      },
      enableSorting: false,
      size: 200,
    });
  }

  // ── 4. Description ────────────────────────────────────────────────
  if (config.showDescription !== false) {
    columns.push({
      accessorKey: 'description',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.description')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) =>
        row.original.description ? (
          <p
            className="text-muted-foreground max-w-72 truncate text-sm"
            title={row.original.description}
          >
            {row.original.description}
          </p>
        ) : (
          <UnavailableValue label={tTables('notProvided')} className="text-xs" />
        ),
      enableSorting: false,
      size: 240,
    });
  }

  // ── 5. Icône (chip mono) ──────────────────────────────────────────
  if (config.showIcon !== false) {
    columns.push({
      accessorKey: 'iconName',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.icon')} icon={Image01Icon} />
      ),
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <span className="bg-muted text-primary flex size-8 shrink-0 items-center justify-center rounded-sm">
            <Icon name={row.original.iconName ?? 'tag'} size={16} />
          </span>
          {row.original.iconName ? (
            <code className="text-muted-foreground font-mono text-xs">{row.original.iconName}</code>
          ) : (
            <UnavailableValue label={tTables('notProvided')} className="text-xs" />
          )}
        </div>
      ),
      enableSorting: false,
      size: 130,
    });
  }

  // ── 6. Ordre d'affichage ──────────────────────────────────────────
  if (config.showSortOrder !== false) {
    columns.push({
      accessorKey: 'sortOrder',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.sortOrder')} icon={Clock01Icon} />
      ),
      cell: ({ row }) => (
        <span className="font-mono text-sm tabular-nums">{row.original.sortOrder}</span>
      ),
      enableSorting: true,
      size: 100,
    });
  }

  // ── 7. Actif (badge) ─────────────────────────────────────────────
  if (config.showIsActive !== false) {
    columns.push(
      createBadgeColumn<CategoryRow, boolean>({
        accessorKey: 'isActive',
        title: t('columns.isActive'),
        icon: CheckmarkCircle02Icon,
        getColor: (isActive) => (isActive ? 'default' : 'outline'),
        getLabel: (isActive) => (isActive ? t('values.active') : t('values.inactive')),
        getIcon: (isActive) => (isActive ? CheckmarkCircle02Icon : CancelCircleIcon),
        enableSorting: true,
        size: 130,
      }),
    );
  }

  // ── 8. Dates ─────────────────────────────────────────────────────
  if (config.showCreatedAt !== false) {
    columns.push({
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.createdAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.createdAt} locale={locale} variant="datetime" />
      ),
      enableSorting: true,
      size: 185,
    });
  }

  if (config.showUpdatedAt !== false) {
    columns.push({
      accessorKey: 'updatedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.updatedAt')}
          icon={PencilEdit01Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.updatedAt} locale={locale} variant="datetime" />
      ),
      enableSorting: true,
      size: 185,
    });
  }

  // ── 9. Actions ────────────────────────────────────────────────────
  if (config.showActions !== false && actions && hasRowActions(actions)) {
    const rowActions = actions;
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => {
        const category = row.original;
        const customActions: Array<{
          label: string;
          icon: React.ReactNode;
          onClick?: (row: CategoryRow) => void;
          className?: string;
        }> = [];

        if (rowActions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onViewDetails,
          });
        }

        if (rowActions.onEdit) {
          customActions.push({
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: rowActions.onEdit,
          });
        }

        if (rowActions.onCreateChild) {
          customActions.push({
            label: t('actions.createChild'),
            icon: <HugeiconsIcon icon={PlusSignCircleIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onCreateChild,
          });
        }

        if (rowActions.onDelete && category.isActive) {
          customActions.push({
            label: t('actions.disable'),
            icon: <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: rowActions.onDelete,
          });
        }

        return <DataTableRowActions row={category} actions={{ customActions }} />;
      },
      enableSorting: false,
      enableHiding: false,
      size: 56,
    });
  }

  return columns;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

function hasRowActions(actions: CategoryRowActions | undefined): boolean {
  return Boolean(
    actions?.onViewDetails || actions?.onEdit || actions?.onCreateChild || actions?.onDelete,
  );
}

/**
 * Visibilité initiale des colonnes. `updatedAt` et `description` sont
 * masquées par défaut (activables via le column selector).
 *
 * @param config Options de colonnes désactivées pour l'écran courant.
 * @param hiddenColumns Identifiants masqués en plus des valeurs par défaut.
 * @returns Map TanStack des identifiants de colonnes vers leur visibilité.
 */
export function getCategoriesInitialColumnVisibility(
  config: CategoriesColumnConfig = {},
  hiddenColumns: CategoryColumnId[] = [],
): Record<string, boolean> {
  const hidden = new Set<string>(['updatedAt', 'description', ...hiddenColumns]);
  const visibility: Record<string, boolean> = {};
  for (const columnId of hidden) visibility[columnId] = false;

  if (config.showImage === false) visibility.imageUrl = false;
  if (config.showCode === false) visibility.code = false;
  if (config.showName === false) visibility.name = false;
  if (config.showParent === false) visibility.parentId = false;
  if (config.showProductCount === false) visibility.productCount = false;
  if (config.showDescription === false) visibility.description = false;
  if (config.showIcon === false) visibility.iconName = false;
  if (config.showSortOrder === false) visibility.sortOrder = false;
  if (config.showIsActive === false) visibility.isActive = false;
  if (config.showCreatedAt === false) visibility.createdAt = false;
  if (config.showUpdatedAt === false) visibility.updatedAt = false;

  return visibility;
}
