'use client';

/**
 * Rôle : **Fabriques des colonnes des tables de Permissions**. Ce module
 * construit les colonnes du catalogue paginé et celles de la table
 * relationnelle des permissions associées à un rôle.
 *
 * ## Catalogue des permissions
 *
 * Le code et la description restent lisibles en entier. La portée utilise
 * un badge avec une icône explicite; seule la description est modifiable.
 *
 * ## Permissions associées à un rôle
 *
 * La table relationnelle réutilise le catalogue complet comme source de
 * libellés, mais garde ses propres colonnes afin d’ajouter l’association :
 *
 * - **Code** : identifiant métier complet, affiché en police monospace avec
 *   retour à la ligne pour les codes longs; il n’est jamais tronqué.
 * - **Niveau d’accès** : badge avec icône de bouclier pour la portée
 *   plateforme, de bâtiment pour la portée organisation et d’information
 *   pour une permission déjà assignée dont la portée n’est plus connue.
 * - **Description** : texte complet, multiligne, avec l’attribut `title`
 *   comme aide supplémentaire et sans abréviation.
 * - **Sélection** : fournie par la colonne de sélection native de
 *   `DataTable`, placée avant les colonnes métier.
 * - **Texte de recherche** : champ calculé code + description, masqué dans
 *   la table mais utilisé par la recherche locale de `DataTable`.
 *
 * Dépend de :
 *   - `next-intl` pour les libellés traduits;
 *   - `@hugeicons/core-free-icons` et `@hugeicons/react` pour les icônes
 *     sémantiques des badges de portée;
 *   - `@workspace/ui/components/badge` pour les badges relationnels;
 *   - `zod` pour valider la description avant sa persistance;
 *   - `DataTableColumnHeader` et les fabriques partagées pour les en-têtes,
 *     badges et cellules modifiables;
 *   - `updatePermission` pour déduire le corps de mutation attendu.
 *
 * Utilisé par :
 *   - `permissions/table/table.tsx`, qui transmet les callbacks de
 *     modification du catalogue et du brouillon relationnel.
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  EyeIcon,
  Building03Icon,
  CodeIcon,
  File02Icon,
  FingerprintScanIcon,
  InformationCircleIcon,
  Shield01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createBadgeColumn,
  createCodeColumn,
  createEditableColumn,
} from '@/components/tables/factory';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

import type {
  PermissionsColumnsOptions,
  PermissionTableRow,
  RolePermissionTableRow,
} from './types';

/**
 * Construit les colonnes du catalogue de permissions.
 *
 * Les tailles sont fixées pour préserver la lisibilité du code, des badges
 * de portée et des descriptions longues. Le tri est désactivé sur les
 * descriptions, qui sont des textes libres.
 *
 * @param options Callback qui enregistre la description modifiée.
 * @returns Colonnes typées selon les lignes paginées des permissions.
 */
export function usePermissionsColumns(
  options: PermissionsColumnsOptions,
): ColumnDef<PermissionTableRow>[] {
  const t = useTranslations('admin.accessControl.tables.permissions');

  return [
    createCodeColumn<PermissionTableRow, string>({
      accessorKey: 'code',
      title: t('columns.code'),
      icon: CodeIcon,
      textSize: 'sm',
      wrapText: true,
      getTooltip: (code) => code,
      getHref: (code) => overlayPath(adminPaths.permissions, { mode: 'view', id: code }),
      size: 230,
    }),
    createBadgeColumn<PermissionTableRow, PermissionTableRow['scopeKind']>({
      accessorKey: 'scopeKind',
      title: t('columns.scopeKind'),
      icon: Shield01Icon,
      getColor: (scope) => (scope === 'platform' ? 'default' : 'secondary'),
      getLabel: (scope) => t(`values.${scope}`),
      getIcon: (scope) => (scope === 'platform' ? Shield01Icon : Building03Icon),
      size: 150,
    }),
    createEditableColumn<PermissionTableRow, string>({
      accessorKey: 'description',
      title: t('columns.description'),
      icon: InformationCircleIcon,
      editType: 'textarea',
      schema: z.string().trim().min(3).max(500),
      onSave: (row, description) => options.onUpdatePermission(row, { description }),
      renderRead: (description) => (
        <span className="wrap-break-word whitespace-normal text-sm leading-5" title={description}>
          {description}
        </span>
      ),
      enableSorting: false,
      size: 460,
    }),
    {
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => (
        <DataTableRowActions
          row={row.original}
          actions={{
            customActions: [
              {
                label: t('actions.viewDetails'),
                icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
                onClick: options.onViewDetails,
              },
            ],
            onEdit: options.onEdit,
            onDelete: options.onDelete,
          }}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 56,
    },
  ];
}

/**
 * Construit les colonnes localisées de la table relationnelle du rôle.
 *
 * La colonne de recherche est une projection interne qui évite d’étendre
 * les filtres à plusieurs colonnes ou de présenter les codes techniques
 * comme une deuxième colonne visible.
 *
 * @returns Colonnes typées pour le code, la portée, la description et la
 *   colonne de recherche masquée. `DataTable` ajoute en tête sa colonne
 *   native de sélection des lignes.
 */
export function useRolePermissionsColumns(): ColumnDef<RolePermissionTableRow>[] {
  const t = useTranslations('admin.accessControl.rolePermissions');
  const tPermissions = useTranslations('admin.accessControl.tables.permissions');

  return [
    createCodeColumn<RolePermissionTableRow, string>({
      accessorKey: 'code',
      title: t('columns.code'),
      icon: FingerprintScanIcon,
      textSize: 'sm',
      wrapText: true,
      getTooltip: (code) => code,
      size: 230,
    }),
    createBadgeColumn<RolePermissionTableRow, RolePermissionTableRow['scopeKind']>({
      accessorKey: 'scopeKind',
      title: t('columns.scopeKind'),
      icon: Building03Icon,
      getColor: (scope) => (scope === 'platform' ? 'default' : 'secondary'),
      getLabel: (scope) =>
        scope === 'unknown' ? t('unknownScope') : tPermissions(`values.${scope}`),
      getIcon: (scope) =>
        scope === 'platform'
          ? Shield01Icon
          : scope === 'organization'
            ? Building03Icon
            : InformationCircleIcon,
      size: 170,
    }),
    {
      accessorKey: 'description',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.description')} icon={File02Icon} />
      ),
      cell: ({ row }) => (
        <p
          className="wrap-break-word whitespace-normal text-sm leading-5"
          title={row.original.description}
        >
          {row.original.description}
        </p>
      ),
      enableSorting: false,
      size: 460,
    },
    {
      accessorKey: 'searchText',
      header: () => null,
      cell: () => null,
      enableSorting: false,
      enableHiding: false,
      size: 0,
    },
  ];
}
