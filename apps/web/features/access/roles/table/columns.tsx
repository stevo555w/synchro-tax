'use client';

/**
 * Rôle : Fabrique les colonnes du catalogue des rôles, avec libellé
 * modifiable, portée et type de rôle présentés avec des icônes.
 *
 * Le code et l’identifiant d’organisation restent visibles dans leur
 * intégralité. Le menu d’actions expose le détail et les permissions. Un
 * administrateur plateforme peut modifier le libellé des rôles système;
 * les rôles personnalisés se gèrent dans leur organisation.
 *
 * Dépend de :
 *   - `next-intl` pour les libellés de colonnes et les valeurs traduites;
 *   - `zod` pour valider le libellé modifié;
 *   - `DateDisplay` pour localiser la date de création;
 *   - `DataTableRowActions` pour le menu des permissions;
 *   - les fabriques de colonnes partagées pour l’édition et les badges.
 *
 * Utilisé par :
 *   - `roles/table/table.tsx`, qui transmet la mutation du libellé et
 *     l’action de navigation vers les permissions du rôle.
 */

import {
  Building03Icon,
  Calendar03Icon,
  EyeIcon,
  FingerprintScanIcon,
  Globe02Icon,
  Key01Icon,
  Shield01Icon,
  TextFontIcon,
  UserGroupIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import { DateDisplay } from '@/components/common/date-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createBadgeColumn,
  createCodeColumn,
  createEditableColumn,
  ReferenceLink,
} from '@/components/tables/factory';
import { resourceOverlayPath } from '@/lib/constants/routes';

import type { Locale } from '@/i18n/routing';
import type { updateRole } from '../api';
import type { RoleTableRow } from './types';
import { Badge } from '@workspace/ui/components/badge';

/**
 * Enregistre le libellé modifié d’un rôle système.
 *
 * @param row Ligne typée par la réponse paginée des rôles.
 * @param body Corps de mise à jour conforme au contrat partagé.
 * @returns Une promesse résolue après l’enregistrement réussi.
 */
export type UpdateRoleRow = (
  row: RoleTableRow,
  body: Parameters<typeof updateRole>[1],
) => Promise<void>;

/**
 * Dépendances nécessaires à la construction des colonnes de rôles.
 *
 * @property onUpdateRole Enregistre le libellé après validation.
 */
export interface RolesColumnsOptions {
  /** Autorise les actions de gestion permises dans le contexte courant. */
  canManage: boolean;
  /** Indique que la table est limitée aux rôles personnalisés d’une organisation. */
  isOrganizationContext: boolean;
  /** Persiste le libellé d'un rôle système. */
  onUpdateRole: UpdateRoleRow;
  /** Ouvre la fiche détaillée du rôle. */
  onViewDetails: (row: RoleTableRow) => void;
  /** Ouvre le formulaire d’édition du libellé du rôle. */
  onEdit: (row: RoleTableRow) => void;
  /** Demande confirmation avant la suppression d’un rôle personnalisé. */
  onDelete: (row: RoleTableRow) => void;
  /** Ouvre la liste complète des permissions du rôle choisi. */
  onViewPermissions: (row: RoleTableRow) => void;
}

/**
 * Construit les colonnes localisées du catalogue de rôles.
 *
 * Les valeurs métier affichées dans les badges sont traduites; les codes
 * techniques et les identifiants d’organisation restent intégraux.
 *
 * @param options Callbacks de modification du libellé et de navigation vers
 *   les permissions associées.
 * @returns Colonnes typées selon les lignes paginées des rôles.
 */
export function useRolesColumns(options: RolesColumnsOptions): ColumnDef<RoleTableRow>[] {
  const t = useTranslations('admin.accessControl.tables.roles');
  const locale = useLocale() as Locale;

  const columns: ColumnDef<RoleTableRow>[] = [
    createCodeColumn<RoleTableRow, string>({
      accessorKey: 'id',
      title: t('columns.id'),
      icon: FingerprintScanIcon,
      textSize: 'xs',
      wrapText: true,
      getTooltip: (id) => id,
      size: 190,
    }),
    createCodeColumn<RoleTableRow, string>({
      accessorKey: 'code',
      title: t('columns.code'),
      icon: Key01Icon,
      textSize: 'sm',
      wrapText: true,
      getTooltip: (code) => code,
      size: 210,
    }),
    createEditableColumn<RoleTableRow, string>({
      accessorKey: 'label',
      title: t('columns.label'),
      icon: TextFontIcon,
      editType: 'text',
      schema: z.string().trim().min(2).max(120),
      onSave: (row, label) => options.onUpdateRole(row, { label }),
      isReadOnly: (role) =>
        !options.canManage || (options.isOrganizationContext ? role.isSystem : !role.isSystem),
      renderRead: (label) => <span className="font-medium">{label}</span>,
      size: 240,
    }),
    createBadgeColumn<RoleTableRow, RoleTableRow['scopeKind']>({
      accessorKey: 'scopeKind',
      title: t('columns.scopeKind'),
      icon: Shield01Icon,
      getColor: (scope) => (scope === 'platform' ? 'default' : 'secondary'),
      getLabel: (scope) => t(`values.${scope}`),
      getIcon: (scope) => (scope === 'platform' ? Shield01Icon : Building03Icon),
      size: 145,
    }),
    createBadgeColumn<RoleTableRow, boolean>({
      accessorKey: 'isSystem',
      title: t('columns.isSystem'),
      icon: UserGroupIcon,
      getColor: (isSystem) => (isSystem ? 'outline' : 'secondary'),
      getLabel: (isSystem) => t(isSystem ? 'values.system' : 'values.custom'),
      getIcon: (isSystem) => (isSystem ? Shield01Icon : UserGroupIcon),
      size: 130,
    }),
    {
      accessorKey: 'organizationId',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.organizationId')}
          icon={Globe02Icon}
        />
      ),
      cell: ({ row }) => {
        const organizationId = row.original.organizationId;
        return organizationId ? (
          <ReferenceLink
            href={resourceOverlayPath('organizations.organizations', {
              mode: 'view',
              id: organizationId,
            })}
            className="text-muted-foreground inline-block max-w-full"
          >
            <code className="block break-all font-mono text-xs">{organizationId}</code>
          </ReferenceLink>
        ) : (
          <Badge variant="outline" className="gap-1.5">
            <HugeiconsIcon icon={Globe02Icon} className="size-3 shrink-0" aria-hidden />
            {t('values.global')}
          </Badge>
        );
      },
      size: 170,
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
      cell: ({ row }) => (
        <DateDisplay value={row.original.createdAt} locale={locale} variant="short" />
      ),
      size: 140,
    },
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
              {
                label: t('actions.viewPermissions'),
                icon: <HugeiconsIcon icon={Key01Icon} className="size-4" aria-hidden />,
                onClick: options.onViewPermissions,
              },
            ],
            onEdit: options.onEdit,
            canEdit: (role) =>
              options.canManage && (options.isOrganizationContext ? !role.isSystem : role.isSystem),
            onDelete: options.onDelete,
            canDelete: (role) =>
              options.canManage && options.isOrganizationContext && !role.isSystem,
          }}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 56,
    },
  ];

  return columns;
}
