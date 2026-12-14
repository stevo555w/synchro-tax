'use client';

/**
 * Fabrique les colonnes des grants d’accès d’une organisation.
 *
 * Les identifiants de membres, de rôles et d’acteurs ne sont jamais affichés.
 * La vue plateforme consomme les références enrichies par une jointure SQL;
 * aucune requête de résolution n’est déclenchée par ligne.
 *
 * Dépend de :
 *   - `next-intl` pour les libellés et la langue des dates;
 *   - les fabriques partagées pour les badges, références et actions;
 *   - les hooks de lecture plateforme pour les références autorisées;
 *   - `DateDisplay` pour les dates d’attribution et de révocation.
 *
 * Utilisé par :
 *   - `table.tsx`, pour construire les colonnes de chaque page de grants.
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  EyeIcon,
  Key01Icon,
  UserGroupIcon,
  UserMultiple02Icon,
  UserRemove01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import type { JSX } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { createBadgeColumn, getTextInitials, ReferenceLink } from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import { getAccessRolePresentation } from '@/features/organizations/roles/role-presentation';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

import {
  type OrganizationGrantColumnFactoryOptions,
  type OrganizationGrantMembershipReference,
  type OrganizationGrantRoleReference,
  type OrganizationGrantRow,
} from './types';

/**
 * Construit les colonnes descriptives et les actions disponibles pour la
 * portée donnée.
 *
 * @param options Organisation, contexte de lecture et actions du parent.
 * @returns Colonnes typées selon les lignes de grants organisationnels.
 */
export function useOrganizationGrantColumns({
  scope,
  actions,
}: OrganizationGrantColumnFactoryOptions): ColumnDef<OrganizationGrantRow>[] {
  const t = useTranslations('admin.organizationAudits.grants.columns');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const auditT = useTranslations('admin.organizationAudits');
  const accessT = useTranslations('admin.accessControl.tables.grants');
  const revokeT = useTranslations('admin.accessControl.resources.grants.form');
  const statusesT = useTranslations('statuses');
  const locale = useLocale() as Locale;
  const unavailable = auditT('unavailable');

  const columns: ColumnDef<OrganizationGrantRow>[] = [
    {
      accessorKey: 'membershipId',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('membership')} icon={UserMultiple02Icon} />
      ),
      cell: ({ row }) => (
        <MembershipReferenceCell
          scope={scope}
          reference={row.original.membership}
          unavailableLabel={unavailable}
          emailUnavailableLabel={accessT('values.emailUnavailable')}
        />
      ),
      enableSorting: false,
      size: 245,
    },
    {
      accessorKey: 'roleId',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('role')} icon={Key01Icon} />
      ),
      cell: ({ row }) => (
        <RoleReferenceCell reference={row.original.role} unavailableLabel={unavailable} />
      ),
      enableSorting: false,
      size: 220,
    },
    createBadgeColumn<OrganizationGrantRow, OrganizationGrantRow['status']>({
      accessorKey: 'status',
      title: t('status'),
      icon: CheckmarkCircle02Icon,
      getColor: (status) => (status === 'active' ? 'default' : 'secondary'),
      getLabel: (status) => statusesT(status),
      getIcon: (status) => (status === 'active' ? CheckmarkCircle02Icon : CancelCircleIcon),
      size: 125,
    }),
    {
      id: 'period',
      accessorFn: (grant) => `${grant.periodFrom ?? ''} ${grant.periodTo ?? ''}`,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('period')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) =>
        row.original.periodFrom || row.original.periodTo ? (
          <span className="whitespace-nowrap tabular-nums">
            {row.original.periodFrom ?? '…'} – {row.original.periodTo ?? '…'}
          </span>
        ) : (
          <UnavailableValue label={unavailable} />
        ),
      enableSorting: false,
      size: 175,
    },
    {
      accessorKey: 'validUntil',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={detailsT('validUntil')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.validUntil} locale={locale} variant="datetime" />
      ),
      enableSorting: false,
      size: 185,
    },
    {
      accessorKey: 'grantedBy',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={detailsT('grantedBy')} icon={UserGroupIcon} />
      ),
      cell: ({ row }) => (
        <GrantActorReferenceCell
          userId={row.original.grantedBy}
          reference={row.original.grantedByUser}
          unavailableLabel={unavailable}
        />
      ),
      enableSorting: false,
      size: 190,
    },
    {
      accessorKey: 'grantedAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('grantedAt')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.grantedAt} locale={locale} variant="datetime" />
      ),
      enableSorting: false,
      size: 185,
    },
    {
      accessorKey: 'revokedBy',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={detailsT('revokedBy')}
          icon={UserRemove01Icon}
        />
      ),
      cell: ({ row }) => (
        <GrantActorReferenceCell
          userId={row.original.revokedBy}
          reference={row.original.revokedByUser}
          unavailableLabel={unavailable}
        />
      ),
      enableSorting: false,
      size: 190,
    },
    {
      accessorKey: 'revokedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={detailsT('revokedAt')}
          icon={CancelCircleIcon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.revokedAt} locale={locale} variant="datetime" />
      ),
      enableSorting: false,
      size: 185,
    },
  ];

  if (actions?.onViewDetails || actions?.onRevoke || actions?.customActions?.length) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={accessT('columns.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => (
        <DataTableRowActions
          row={row.original}
          actions={{
            customActions: [
              ...(actions.onViewDetails
                ? [
                    {
                      label: accessT('actions.viewDetails'),
                      icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
                      onClick: actions.onViewDetails,
                    },
                  ]
                : []),
              ...(scope === 'organization' && actions.onRevoke && row.original.status === 'active'
                ? [
                    {
                      label: revokeT('actions.revoke'),
                      icon: (
                        <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />
                      ),
                      className: 'text-destructive',
                      onClick: actions.onRevoke,
                    },
                  ]
                : []),
              ...(actions.customActions ?? []),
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

/**
 * Affiche l’identité de l’adhésion fournie par le DTO enrichi.
 *
 * @param props Identifiant de l’adhésion et éventuelle référence pré-résolue.
 * @returns Avatar, nom et adresse électronique, ou valeur indisponible.
 */
function MembershipReferenceCell({
  scope,
  reference,
  unavailableLabel,
  emailUnavailableLabel,
}: {
  scope: 'platform' | 'organization';
  reference?: OrganizationGrantMembershipReference;
  unavailableLabel: string;
  emailUnavailableLabel: string;
}): JSX.Element {
  const member = reference;
  if (!member) {
    return <UnavailableValue label={unavailableLabel} />;
  }

  const primaryText = member.userFullName || member.userEmail || unavailableLabel;
  const href =
    scope === 'platform'
      ? overlayPath(adminPaths.users, { mode: 'view', id: member.userId })
      : reference?.href;
  const content = (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar className="size-8 shrink-0">
        <AvatarImage src={member.userAvatarUrl ?? undefined} alt="" />
        <AvatarFallback className="text-[10px]">{getTextInitials(primaryText)}</AvatarFallback>
      </Avatar>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-sm font-medium" title={primaryText}>
          {primaryText}
        </span>
        {member.userFullName && member.userEmail ? (
          <span className="text-muted-foreground truncate text-xs" title={member.userEmail}>
            {member.userEmail}
          </span>
        ) : (
          <span className="text-muted-foreground truncate text-xs">{emailUnavailableLabel}</span>
        )}
      </span>
    </span>
  );

  return href ? (
    <ReferenceLink href={href} className="block min-w-0">
      {content}
    </ReferenceLink>
  ) : (
    content
  );
}

/**
 * Affiche le libellé du rôle dans un badge sémantique pré-résolu.
 *
 * @param props Identifiant du rôle et éventuelle référence pré-résolue.
 * @returns Référence descriptive ou valeur indisponible.
 */
function RoleReferenceCell({
  reference,
  unavailableLabel,
}: {
  reference?: OrganizationGrantRoleReference;
  unavailableLabel: string;
}): JSX.Element {
  const role = reference;
  if (!role) {
    return <UnavailableValue label={unavailableLabel} />;
  }

  const presentation = getAccessRolePresentation(role.code);
  const content = (
    <Badge
      variant="outline"
      className={cn(
        'h-auto max-w-full items-start gap-1.5 whitespace-normal border-transparent py-1 text-left',
        presentation.toneClassName,
      )}
    >
      <HugeiconsIcon icon={presentation.icon} className="mt-0.5 size-3 shrink-0" aria-hidden />
      <span className="wrap-break-word">{role.label}</span>
    </Badge>
  );

  return role.href ? (
    <ReferenceLink href={role.href} className="inline-flex min-w-0 max-w-full">
      {content}
    </ReferenceLink>
  ) : (
    content
  );
}

/**
 * Affiche l’identité de l’auteur d’une attribution ou d’une révocation.
 *
 * @param props Identifiant, métadonnées facultatives et portée de la vue.
 * @returns Référence utilisateur ou valeur indisponible.
 */
function GrantActorReferenceCell({
  userId,
  reference,
  unavailableLabel,
}: {
  userId: string | null | undefined;
  reference?: OrganizationGrantRow['grantedByUser'];
  unavailableLabel: string;
}): JSX.Element {
  if (reference) {
    const name = reference.fullName || reference.email || unavailableLabel;
    const href =
      reference.href ??
      (userId ? overlayPath(adminPaths.users, { mode: 'view', id: userId }) : undefined);
    const content = (
      <span className="flex min-w-0 items-center gap-2">
        <Avatar className="size-7 shrink-0">
          <AvatarImage src={reference.avatarUrl ?? undefined} alt="" />
          <AvatarFallback className="text-[10px]">{getTextInitials(name)}</AvatarFallback>
        </Avatar>
        <span className="min-w-0">
          <span className="block truncate text-sm" title={name}>
            {name}
          </span>
          {reference.email && reference.fullName ? (
            <span className="text-muted-foreground block truncate text-xs" title={reference.email}>
              {reference.email}
            </span>
          ) : null}
        </span>
      </span>
    );

    return href ? (
      <ReferenceLink href={href} className="block min-w-0">
        {content}
      </ReferenceLink>
    ) : (
      content
    );
  }

  return <UnavailableValue label={unavailableLabel} />;
}
