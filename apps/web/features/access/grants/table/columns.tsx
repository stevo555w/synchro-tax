'use client';

/**
 * Rôle : Fabrique les colonnes de l’historique des attributions de rôles
 * plateforme.
 *
 * Les noms, adresses électroniques, codes de rôle et motifs sont affichés
 * sans troncature. Les identifiants internes ne remplacent pas les valeurs
 * descriptives fournies par le serveur.
 *
 * Dépend de :
 *   - `next-intl` pour les libellés et la langue des dates;
 *   - `DateDisplay` pour les dates d’attribution et de révocation;
 *   - `UnavailableValue` pour les métadonnées absentes;
 *   - les fabriques partagées pour les identités et l’état avec son icône;
 *   - `DataTableColumnHeader` pour les en-têtes triables.
 *
 * Utilisé par :
 *   - `grants/table/table.tsx`, pour afficher chaque page de l’historique.
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  EyeIcon,
  Flag02Icon,
  InformationCircleIcon,
  Key01Icon,
  UserGroupIcon,
  UserMultiple02Icon,
  UserRemove01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createAvatarWithTextColumn,
  createBadgeColumn,
  getTextInitials,
  ReferenceLink,
} from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import { useCountry, useEnabledCountries } from '@/features/reference/hooks';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';

import type { GrantTableRow } from './types';

function TaxScopeBadge({
  countryCode,
  locale,
  globalLabel,
}: {
  countryCode: string | null;
  locale: Locale;
  globalLabel: string;
}): React.JSX.Element {
  const countries = useEnabledCountries();
  const enabledCountry = countries.data?.find((country) => country.code === countryCode);
  const country = useCountry(countryCode ?? '', {
    enabled: Boolean(countryCode) && !countries.isPending && !enabledCountry,
    staleTime: 5 * 60 * 1000,
  });
  const countryData = enabledCountry ?? country.data;

  if (!countryCode) {
    return <Badge variant="secondary">{globalLabel}</Badge>;
  }

  return (
    <Badge variant="outline">
      <span className="inline-flex items-center gap-1.5">
        <CountryLogo countryCode={countryCode} logoUrl={countryData?.logoUrl} className="size-4" />
        {getLocalizedCountryName(
          countryCode,
          locale,
          countryData
            ? locale.startsWith('fr')
              ? countryData.nameFr
              : countryData.nameEn
            : countryCode,
        )}
      </span>
    </Badge>
  );
}

/**
 * Construit les colonnes de l’historique des attributions.
 *
 * Les colonnes d’utilisateur, de rôle et de motif ne sont pas triables,
 * puisque leurs valeurs descriptives sont enrichies et ne correspondent
 * pas au tri de la requête du serveur.
 *
 * @returns Colonnes typées selon les lignes enrichies de la liste paginée.
 */
export function useGrantsColumns(
  onViewDetails: (row: GrantTableRow) => void,
  onRevoke: (row: GrantTableRow) => void,
): ColumnDef<GrantTableRow>[] {
  const t = useTranslations('admin.accessControl.tables.grants');
  const tTables = useTranslations('tables');
  const tForm = useTranslations('admin.accessControl.resources.grants.form');
  const locale = useLocale() as Locale;

  return [
    createAvatarWithTextColumn<GrantTableRow>({
      accessorKey: 'userFullName',
      title: t('columns.user'),
      icon: UserMultiple02Icon,
      getAvatarUrl: () => undefined,
      getInitials: (row) => getTextInitials(row.userFullName),
      getPrimaryText: (row) => row.userFullName,
      getPrimaryHref: (row) => overlayPath(adminPaths.users, { mode: 'view', id: row.userId }),
      getSecondaryContent: (row) =>
        row.userEmail ? (
          <ReferenceLink
            href={overlayPath(adminPaths.users, { mode: 'view', id: row.userId })}
            className="text-muted-foreground block whitespace-normal break-all text-xs leading-tight"
          >
            {row.userEmail}
          </ReferenceLink>
        ) : (
          <span className="text-muted-foreground block whitespace-normal break-all text-xs leading-tight">
            {t('values.emailUnavailable')}
          </span>
        ),
      avatarSize: 'sm',
      wrapText: true,
      enableSorting: false,
      size: 230,
    }),
    {
      accessorKey: 'roleLabel',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.role')} icon={Key01Icon} />
      ),
      cell: ({ row }) => (
        <ReferenceLink
          href={overlayPath(adminPaths.roles, { mode: 'view', id: row.original.roleId })}
          className="inline-flex min-w-0 max-w-full flex-col items-start gap-1"
        >
          <span className="wrap-break-word text-sm font-medium leading-tight">
            {row.original.roleLabel}
          </span>
          <Badge variant="outline" className="max-w-full gap-1.5">
            <HugeiconsIcon icon={Key01Icon} className="size-3 shrink-0" aria-hidden />
            <code className="whitespace-normal break-all font-mono text-xs">
              {row.original.roleCode}
            </code>
          </Badge>
        </ReferenceLink>
      ),
      enableSorting: false,
      size: 220,
    },
    {
      accessorKey: 'taxScopeCountryCode',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.taxScope')} icon={Flag02Icon} />
      ),
      cell: ({ row }) =>
        row.original.roleCode === 'rules_validator' ? (
          <TaxScopeBadge
            countryCode={row.original.taxScopeCountryCode ?? null}
            locale={locale}
            globalLabel={t('values.taxScopeGlobal')}
          />
        ) : (
          <UnavailableValue label={tTables('notProvided')} />
        ),
      enableSorting: false,
      size: 190,
    },
    createBadgeColumn<GrantTableRow, string | null>({
      accessorKey: 'revokedAt',
      title: t('columns.status'),
      icon: CheckmarkCircle02Icon,
      getColor: (revokedAt) => (revokedAt ? 'secondary' : 'default'),
      getLabel: (revokedAt) => t(revokedAt ? 'values.revoked' : 'values.active'),
      getIcon: (revokedAt) => (revokedAt ? CancelCircleIcon : CheckmarkCircle02Icon),
      size: 125,
    }),
    {
      accessorKey: 'revokedByFullName',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.revokedByName')}
          icon={UserRemove01Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.revokedBy && row.original.revokedByFullName ? (
          <ReferenceLink
            href={overlayPath(adminPaths.users, { mode: 'view', id: row.original.revokedBy })}
            className="text-muted-foreground block max-w-36 truncate text-sm"
            title={row.original.revokedByFullName}
          >
            {row.original.revokedByFullName}
          </ReferenceLink>
        ) : (
          <UnavailableValue label={tTables('notProvided')} />
        ),
      enableSorting: false,
      size: 150,
    },
    {
      accessorKey: 'reason',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.reason')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) => (
        <p
          className="max-w-80 whitespace-normal text-sm leading-5"
          dir="auto"
          title={row.original.reason}
        >
          {row.original.reason}
        </p>
      ),
      enableSorting: false,
      size: 300,
    },
    {
      accessorKey: 'grantedByFullName',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.grantedBy')}
          icon={UserGroupIcon}
        />
      ),
      cell: ({ row }) => (
        <ReferenceLink
          href={overlayPath(adminPaths.users, { mode: 'view', id: row.original.grantedBy })}
          className="text-muted-foreground block max-w-36 truncate text-sm"
          ariaLabel={row.original.grantedByFullName}
          title={row.original.grantedByFullName}
        >
          {row.original.grantedByFullName}
        </ReferenceLink>
      ),
      enableSorting: false,
      size: 150,
    },
    {
      accessorKey: 'grantedAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.grantedAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.grantedAt} locale={locale} variant="datetime" />
      ),
      size: 185,
    },
    {
      id: 'revokedAtTimestamp',
      accessorFn: (row) => row.revokedAt,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.revokedAt')}
          icon={CancelCircleIcon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.revokedAt} locale={locale} variant="datetime" />
      ),
      enableSorting: false,
      size: 185,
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
                onClick: onViewDetails,
              },
              ...(!row.original.revokedAt
                ? [
                    {
                      label: tForm('actions.revoke'),
                      icon: (
                        <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />
                      ),
                      className: 'text-destructive',
                      onClick: onRevoke,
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
    },
  ];
}
