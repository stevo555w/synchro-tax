'use client';

/**
 * Rôle : colonnes de consultation des invitations de toutes les
 * organisations. La table n'expose aucun jeton ni hash de jeton.
 */

import {
  Call02Icon,
  Copy01Icon,
  LockIcon,
  Mail01Icon,
  Time04Icon,
} from '@hugeicons/core-free-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';
import { HugeiconsIcon } from '@hugeicons/react';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { createBadgeColumn, createStatusColumn } from '@/components/tables/factory';
import {
  getAccessRoleLabelKey,
  getAccessRolePresentation,
} from '@/features/organizations/roles/role-presentation';
import type { Locale } from '@/i18n/routing';
import type { PlatformInvitationResponse } from '@workspace/contracts';

/** Ligne d'audit d'invitation définie par le contrat OpenAPI. */
export type PlatformOrganizationInvitation = PlatformInvitationResponse;

/**
 * Construit les colonnes d'audit cross-organisation des invitations.
 *
 * @returns Colonnes de lecture seule sans jeton ou opération d'acceptation.
 */
export function usePlatformOrganizationInvitationColumns(): ColumnDef<PlatformOrganizationInvitation>[] {
  const t = useTranslations('admin.organizationAudits.invitations');
  const roleT = useTranslations('organizations');
  const unavailable = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const invitationKindLabel = (kind: PlatformOrganizationInvitation['invitationKind']): string => {
    switch (kind) {
      case 'staff':
        return t('kinds.staff');
      case 'customer':
        return t('kinds.customer');
      case 'supplier':
        return t('kinds.supplier');
    }
  };

  return [
    {
      id: 'invitee',
      accessorFn: (row) => row.inviteeEmail ?? row.inviteePhone ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.invitee')} icon={Mail01Icon} />
      ),
      cell: ({ row }) => {
        const invitee = row.original.inviteeEmail ?? row.original.inviteePhone;
        return invitee ? (
          <span className="break-all">{invitee}</span>
        ) : (
          <UnavailableValue label={unavailable('unavailable')} />
        );
      },
      meta: { skeletonKind: 'text' },
      enableSorting: false,
      size: 240,
    },
    createBadgeColumn<
      PlatformOrganizationInvitation,
      PlatformOrganizationInvitation['invitationKind']
    >({
      accessorKey: 'invitationKind',
      title: t('columns.kind'),
      icon: Call02Icon,
      getColor: (kind) => (kind === 'staff' ? 'default' : 'secondary'),
      getLabel: invitationKindLabel,
      getIcon: () => Call02Icon,
      enableSorting: false,
      size: 150,
    }),
    {
      accessorKey: 'roleCode',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.role')} icon={LockIcon} />
      ),
      cell: ({ row }) => {
        const roleCode = row.original.roleCode;
        if (!roleCode) {
          return <UnavailableValue label={unavailable('unavailable')} />;
        }

        const labelKey = getAccessRoleLabelKey(roleCode);
        return (
          <InvitationRoleBadge roleCode={roleCode} label={labelKey ? roleT(labelKey) : roleCode} />
        );
      },
      meta: { skeletonKind: 'badge' },
      enableSorting: false,
      size: 170,
    },
    createStatusColumn<PlatformOrganizationInvitation, PlatformOrganizationInvitation['status']>({
      accessorKey: 'status',
      title: t('columns.status'),
      icon: Time04Icon,
      getStatus: (status) => status,
      enableSorting: false,
      size: 145,
    }),
    {
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.createdAt')} icon={Copy01Icon} />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.createdAt} locale={locale} variant="datetime" />
      ),
      meta: { skeletonKind: 'date' },
      enableSorting: false,
      size: 190,
    },
  ];
}

function InvitationRoleBadge({ roleCode, label }: { roleCode: string; label: string }) {
  const presentation = getAccessRolePresentation(roleCode);

  return (
    <Badge
      variant="outline"
      className={`gap-1.5 border-transparent ${presentation.toneClassName}`}
      title={label}
    >
      <HugeiconsIcon icon={presentation.icon} className="size-3" aria-hidden />
      <span className="truncate">{label}</span>
    </Badge>
  );
}
