'use client';

/**
 * Rôle : Fabrique les colonnes de la table d'audit des memberships.
 *
 * **Couverture** :
 *   - **Utilisateur** — avatar + initiale, `userId` en lien vers la
 *     fiche utilisateur avec nom/avatar résolus par le DTO.
 *   - **Organisation** — logo, nom affiché et autre nom, lien vers la fiche.
 *   - **Rôles** — badges des rôles organisationnels actuellement effectifs.
 *   - **Statut** — badge (`active` / `suspended` / `revoked`).
 *   - **Dates** — `joinedAt`, `revokedAt`, `createdAt`.
 *   - **Révocateur** — nom / UUID, lien vers la fiche utilisateur.
 *   - **Actions** — navigation fournie par la page et actions
 *     personnalisées, sans imposer de route ni de dialogue.
 *   - **Mode éditable** — changement inline `active` / `suspended`
 *     uniquement quand le consommateur fournit son callback de sauvegarde.
 *
 * ⚠️ **Clôture terminale** — `revoked` ne peut pas être modifié inline.
 *    Une révocation qui exige un motif doit être une action personnalisée
 *    fournie par la page, afin que sa confirmation reste dans son contexte.
 *
 * **Références résolues** — `PlatformMembershipResponse` fournit
 *    déjà les noms, emails et avatars du membre/révocateur.
 *
 * Dépend de :
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (icônes)
 *   - `@/components/common/date-display`
 *   - `@/components/common/unavailable-value`
 *   - `@/components/tables/data-table-column-header`
 *   - `@/components/tables/data-table-row-actions`
 *   - `@/components/tables/factory`
 *     (`createAvatarWithTextColumn`, `createBadgeColumn`,
 *      `getTextInitials`, `ReferenceLink`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `./types`
 *
 * Utilisé par :
 *   - `./table.tsx`
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  Building03Icon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  EyeIcon,
  Key01Icon,
  UserCircleIcon,
  UserGroupIcon,
  UserRemove01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import { DateDisplay } from '@/components/common/date-display';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createAvatarWithTextColumn,
  createBadgeColumn,
  createBadgeListColumn,
  createEditableColumn,
  getTextInitials,
  ReferenceLink,
} from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import { getAccessRolePresentation } from '@/features/organizations/roles/role-presentation';

import type {
  EditableMembershipStatus,
  MembershipColumnConfig,
  MembershipColumnFactoryOptions,
  MembershipRow,
  MembershipRowActions,
} from './types';

// ════════════════════════════════════════════════════════════════════════════
// HOOK PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes de la table memberships.
 *
 * @param options Actions de ligne, mode d'édition et configuration des colonnes.
 * @returns Colonnes TanStack typées `ColumnDef<MembershipRow>[]`.
 */
export function useMembershipColumns(
  options: MembershipColumnFactoryOptions = {},
): ColumnDef<MembershipRow>[] {
  const { actions, columnConfig = {} } = options;
  const t = useTranslations('admin.organizationAudits.memberships');
  const locale = useLocale() as Locale;

  const columns: ColumnDef<MembershipRow>[] = [];

  // ── Utilisateur ─────────────────────────────────────────────────
  if (columnConfig.showUser !== false) {
    columns.push(
      createAvatarWithTextColumn<MembershipRow>({
        accessorKey: 'userId',
        title: t('columns.user'),
        icon: UserCircleIcon,
        getAvatarUrl: (row) => row.userAvatarUrl ?? undefined,
        avatarFit: 'cover',
        getInitials: (row) => {
          return getTextInitials(row.userFullName ?? row.userId.slice(0, 2));
        },
        getPrimaryText: (row) => {
          return row.userFullName ?? row.userId;
        },
        getPrimaryHref: (row) => actions?.getUserHref?.(row.userId, row),
        getSecondaryContent: (row) => {
          return row.userEmail ? (
            <span className="text-muted-foreground block truncate text-xs">{row.userEmail}</span>
          ) : (
            <code className="text-muted-foreground block truncate font-mono text-xs">
              {row.userId}
            </code>
          );
        },
        enableSorting: false,
        size: 250,
      }),
    );
  }

  // ── Organisation ────────────────────────────────────────────────
  if (columnConfig.showOrganization !== false) {
    columns.push(
      createAvatarWithTextColumn<MembershipRow>({
        accessorKey: 'organizationId',
        title: t('columns.organization'),
        icon: Building03Icon,
        getAvatarUrl: (row) => row.organizationLogoUrl ?? undefined,
        avatarFit: 'cover',
        getInitials: (row) => getTextInitials(row.organizationName || row.organizationId),
        getPrimaryText: (row) => row.organizationName ?? row.organizationId,
        getPrimaryHref: (row) => actions?.getOrganizationHref?.(row.organizationId, row),
        getSecondaryText: (row) => row.organizationSecondaryName ?? undefined,
        enableSorting: false,
        size: 250,
      }),
    );
  }

  // ── Rôles effectifs ──────────────────────────────────────────────
  if (columnConfig.showRoles !== false) {
    columns.push(
      createBadgeListColumn<MembershipRow, MembershipRow['organizationRoles']>({
        accessorKey: 'organizationRoles',
        title: t('columns.roles'),
        icon: Key01Icon,
        getBadges: (roles) =>
          roles && roles.length > 0
            ? roles.map((role) => {
                const presentation = getAccessRolePresentation(role.roleCode);
                return {
                  label: role.roleLabel,
                  variant: 'outline' as const,
                  icon: presentation.icon,
                  className: `border-transparent ${presentation.toneClassName}`,
                };
              })
            : [{ label: t('values.noRole'), variant: 'outline' as const }],
        enableSorting: false,
        size: 220,
      }),
    );
  }

  // ── Statut ──────────────────────────────────────────────────────
  if (columnConfig.showStatus !== false) {
    if (options.variant === 'editable') {
      const updateStatus = options.onUpdateStatus;
      columns.push(
        createEditableColumn<MembershipRow, MembershipRow['status']>({
          accessorKey: 'status',
          title: t('columns.status'),
          icon: UserRemove01Icon,
          editType: 'select',
          options: [
            { value: 'active', label: t('statuses.active') },
            { value: 'suspended', label: t('statuses.suspended') },
          ],
          schema: z.custom<MembershipRow['status']>(
            (value: unknown) => value === 'active' || value === 'suspended',
          ),
          onSave: (membership, status) => {
            if (!isEditableMembershipStatus(status)) {
              throw new Error('A revoked membership cannot be changed inline.');
            }
            return updateStatus(membership, status);
          },
          renderRead: (status) => <StatusBadge status={status} />,
          isReadOnly: (membership) => membership.status === 'revoked',
          enableSorting: true,
          size: 150,
        }),
      );
    } else {
      columns.push(
        createBadgeColumn<MembershipRow, MembershipRow['status']>({
          accessorKey: 'status',
          title: t('columns.status'),
          icon: UserRemove01Icon,
          getColor: (status) => {
            switch (status) {
              case 'active':
                return 'default';
              case 'suspended':
                return 'outline';
              case 'revoked':
                return 'destructive';
            }
          },
          getLabel: (status) => t(`statuses.${status}`),
          getIcon: (status) => {
            switch (status) {
              case 'active':
                return CheckmarkCircle02Icon;
              case 'suspended':
                return Clock01Icon;
              case 'revoked':
                return CancelCircleIcon;
            }
          },
          enableSorting: true,
          size: 130,
        }),
      );
    }
  }

  // ── Joined at ───────────────────────────────────────────────────
  if (columnConfig.showJoinedAt !== false) {
    columns.push({
      accessorKey: 'joinedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.memberSince')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.joinedAt} variant="datetime" locale={locale} />
      ),
      enableSorting: true,
      size: 185,
    });
  }

  // ── Revoked at ─────────────────────────────────────────────────
  if (columnConfig.showRevokedAt !== false) {
    columns.push({
      accessorKey: 'revokedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.revokedAt')}
          icon={CancelCircleIcon}
        />
      ),
      cell: ({ row }) =>
        row.original.revokedAt ? (
          <DateDisplay value={row.original.revokedAt} variant="datetime" locale={locale} />
        ) : (
          <UnavailableValue label={t('values.notAvailable')} />
        ),
      enableSorting: true,
      size: 185,
    });
  }

  // ── Revoked by ─────────────────────────────────────────────────
  if (columnConfig.showRevokedBy !== false) {
    columns.push({
      accessorKey: 'revokedBy',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.revokedBy')}
          icon={UserRemove01Icon}
        />
      ),
      cell: ({ row }) => {
        const revokedBy = row.original.revokedBy;
        if (!revokedBy) {
          return <UnavailableValue label={t('values.notAvailable')} />;
        }
        const label = row.original.revokerFullName ?? revokedBy;
        const href = actions?.getUserHref?.(revokedBy, row.original);
        const content = row.original.revokerFullName ? (
          <span className="truncate">{label}</span>
        ) : (
          <code className="font-mono text-xs">{label}</code>
        );

        if (!href) {
          return <span className="text-sm">{content}</span>;
        }

        return (
          <ReferenceLink href={href} className="text-sm" title={revokedBy}>
            {content}
          </ReferenceLink>
        );
      },
      enableSorting: false,
      size: 180,
    });
  }

  // ── Created at ─────────────────────────────────────────────────
  if (columnConfig.showCreatedAt !== false) {
    columns.push({
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.recordCreatedAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.createdAt} variant="datetime" locale={locale} />
      ),
      enableSorting: true,
      size: 185,
    });
  }

  // ── Actions supplied by the consuming page ─────────────────────
  if (columnConfig.showActions !== false && actions && hasRowActions(actions)) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => {
        const membership = row.original;
        const customActions = [...(actions.customActions ?? [])];

        if (actions.onViewUser) {
          customActions.unshift({
            label: t('actions.viewUser'),
            icon: <HugeiconsIcon icon={UserCircleIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewUser,
          });
        }

        if (actions.onViewOrganization) {
          customActions.push({
            label: t('actions.viewOrganization'),
            icon: <HugeiconsIcon icon={UserGroupIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewOrganization,
          });
        }

        return <DataTableRowActions row={membership} actions={{ customActions }} />;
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

function hasRowActions(actions: MembershipRowActions | undefined): boolean {
  return Boolean(
    actions?.onViewUser || actions?.onViewOrganization || actions?.customActions?.length,
  );
}

function isEditableMembershipStatus(
  status: MembershipRow['status'],
): status is EditableMembershipStatus {
  return status === 'active' || status === 'suspended';
}

/**
 * Calcule la visibilité initiale des colonnes.
 *
 * ⚠️ **Défaut** — `createdAt` masquée (activables via column selector).
 */
export function getMembershipInitialColumnVisibility(
  columnConfig: MembershipColumnConfig = {},
  hiddenColumns: Array<keyof MembershipRow | 'actions'> = [],
): Record<string, boolean> {
  const hidden = new Set<string>(['createdAt', ...hiddenColumns]);
  const visibility: Record<string, boolean> = {};
  for (const columnId of hidden) visibility[columnId] = false;

  if (columnConfig.showUser === false) visibility.userId = false;
  if (columnConfig.showOrganization === false) visibility.organizationId = false;
  if (columnConfig.showStatus === false) visibility.status = false;
  if (columnConfig.showRoles === false) visibility.organizationRoles = false;
  if (columnConfig.showJoinedAt === false) visibility.joinedAt = false;
  if (columnConfig.showRevokedAt === false) visibility.revokedAt = false;
  if (columnConfig.showRevokedBy === false) visibility.revokedBy = false;
  if (columnConfig.showCreatedAt === false) visibility.createdAt = false;
  if (columnConfig.showActions === false) visibility.actions = false;

  return visibility;
}
