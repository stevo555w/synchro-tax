'use client';

/**
 * Colonnes localisées des vues plateforme et organisation des types
 * d’obligations.
 *
 * Les libellés, pays et administrations sont présentés à partir du DTO
 * OpenAPI, sans requête par ligne. Les commandes de gestion sont ajoutées
 * uniquement au catalogue plateforme; la vue organisationnelle reste en
 * lecture seule.
 */
import type { ColumnDef } from '@tanstack/react-table';
import { useMemo } from 'react';
import {
  BankIcon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  EyeIcon,
  File02Icon,
  Flag02Icon,
  Globe02Icon,
  PencilEdit01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { CountryResponse, TaxObligationTypeResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { DateDisplay } from '@/components/common/date-display';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { ReferenceLink } from '@/components/tables/factory';
import { resourceOverlayPath } from '@/lib/constants/routes';
import type { Locale } from '@/i18n/routing';

import { TAX_OBLIGATION_FREQUENCIES } from './types';
import type { TaxObligationTypesTableActions } from './types';

/**
 * Construit les colonnes du tableau et ajoute les actions lorsque la page
 * hôte représente le catalogue plateforme.
 *
 * @param scope Portée d’affichage; seuls les utilisateurs plateforme reçoivent
 *   des liens vers les référentiels d’administration.
 * @param actions Callbacks de gestion; omis pour le catalogue applicable à
 *   l’organisation.
 * @returns Colonnes TanStack localisées, avec une colonne d’actions facultative.
 */
export function useTaxObligationTypeColumns(
  scope: 'platform' | 'organization',
  actions?: TaxObligationTypesTableActions,
  onViewDetails?: (id: string) => void,
  countries: CountryResponse[] = [],
): ColumnDef<TaxObligationTypeResponse>[] {
  const t = useTranslations('admin.tax.obligationTypes');
  const locale = useLocale();
  const viewDetails = actions?.onViewDetails ?? onViewDetails;
  const countryByCode = useMemo(
    () => Object.fromEntries(countries.map((country) => [country.code, country])),
    [countries],
  );

  const columns: ColumnDef<TaxObligationTypeResponse>[] = [
    {
      accessorKey: 'label',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.label')} icon={File02Icon} />
      ),
      cell: ({ row }) => {
        const record = row.original;
        return (
          <div className="flex min-w-52 items-center gap-3">
            <TaxAuthorityLogo
              src={record.logoUrl}
              fallbackSrcs={[record.authority?.logoUrl]}
              alt={record.label}
              className="h-8 max-w-24"
              layout="intrinsic"
              fallback={<HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />}
            />
            <div className="min-w-0">
              {viewDetails ? (
                <button
                  type="button"
                  className="text-start font-medium underline-offset-4 hover:underline"
                  onClick={() => viewDetails(record.id)}
                >
                  {record.label}
                </button>
              ) : (
                <span className="font-medium">{record.label}</span>
              )}
              <code className="text-muted-foreground mt-1 block font-mono text-xs">
                {record.code}
              </code>
              {record.description && (
                <p className="text-muted-foreground mt-1 line-clamp-2 max-w-md text-xs">
                  {record.description}
                </p>
              )}
            </div>
          </div>
        );
      },
      enableSorting: true,
      size: 280,
      meta: { skeletonKind: 'text' },
    },
    {
      accessorKey: 'frequency',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.frequency')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) => (
        <Badge variant="secondary">{t(`frequencies.${row.original.frequency}`)}</Badge>
      ),
      enableSorting: true,
      size: 140,
      meta: { skeletonKind: 'badge' },
    },
    {
      id: 'country',
      accessorFn: (record) => record.countryCode ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.country')} icon={Flag02Icon} />
      ),
      cell: ({ row }) => {
        const code = row.original.countryCode;
        const display = (
          <CountryCodeDisplay
            code={code}
            countryByCode={countryByCode}
            displayLocale={locale}
            globalLabel={t('values.global')}
          />
        );
        return code && scope === 'platform' ? (
          <ReferenceLink
            href={resourceOverlayPath('reference.countries', { mode: 'view', id: code })}
            className="inline-flex"
          >
            {display}
          </ReferenceLink>
        ) : (
          display
        );
      },
      enableSorting: true,
      size: 190,
      meta: { skeletonKind: 'text' },
    },
    {
      id: 'authority',
      accessorFn: (record) => record.authority?.name ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.authority')} icon={BankIcon} />
      ),
      cell: ({ row }) => {
        const authority = row.original.authority;
        const authorityContent = authority ? (
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{authority.name}</span>
            <code className="text-muted-foreground block truncate font-mono text-xs">
              {authority.code}
            </code>
          </span>
        ) : (
          <span className="text-muted-foreground">{t('values.notSpecified')}</span>
        );
        return (
          <div className="flex min-w-40 items-center gap-2.5">
            <TaxAuthorityLogo
              src={authority?.logoUrl}
              alt={authority?.name ?? row.original.label}
              className="h-8 max-w-24"
              layout="intrinsic"
              fallback={<HugeiconsIcon icon={BankIcon} className="size-4" aria-hidden />}
            />
            {scope === 'platform' && authority ? (
              <ReferenceLink
                href={resourceOverlayPath('reference.tax-authorities', {
                  mode: 'view',
                  id: authority.id,
                })}
                className="min-w-0"
              >
                {authorityContent}
              </ReferenceLink>
            ) : (
              authorityContent
            )}
          </div>
        );
      },
      enableSorting: false,
      size: 220,
      meta: { skeletonKind: 'text' },
    },
    {
      accessorKey: 'isActive',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.status')}
          icon={CheckmarkCircle02Icon}
        />
      ),
      cell: ({ row }) => (
        <BooleanBadge
          enabled={row.original.isActive}
          enabledLabel={t('values.active')}
          disabledLabel={t('values.inactive')}
        />
      ),
      enableSorting: true,
      size: 130,
      meta: { skeletonKind: 'badge' },
    },
    {
      accessorKey: 'sourceReference',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('form.sourceReference')}
          icon={File02Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.sourceReference ? (
          <span className="block max-w-64 truncate" title={row.original.sourceReference}>
            {row.original.sourceReference}
          </span>
        ) : (
          <span className="text-muted-foreground">{t('detail.noSourceReference')}</span>
        ),
      enableSorting: false,
      size: 220,
      meta: { skeletonKind: 'text' },
    },
    {
      accessorKey: 'sourceUrl',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('form.sourceUrl')} icon={Globe02Icon} />
      ),
      cell: ({ row }) =>
        row.original.sourceUrl ? (
          <a
            href={row.original.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary max-w-48 truncate underline-offset-4 hover:underline"
            title={row.original.sourceUrl}
            onClick={(event) => event.stopPropagation()}
          >
            {t('actions.openSource')}
          </a>
        ) : (
          <span className="text-muted-foreground">{t('detail.noSourceUrl')}</span>
        ),
      enableSorting: false,
      size: 160,
      meta: { skeletonKind: 'text' },
    },
    {
      accessorKey: 'updatedAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('detail.updatedAt')} icon={Clock01Icon} />
      ),
      cell: ({ row }) => <DateDisplay value={row.original.updatedAt} locale={locale as Locale} />,
      enableSorting: true,
      size: 150,
      meta: { skeletonKind: 'text' },
    },
  ];

  if (actions) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => {
        const record = row.original;
        const customActions = [
          {
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: () => actions.onViewDetails(record.id),
          },
          {
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: () => actions.onEdit(record.id),
          },
          {
            label: t(record.isActive ? 'actions.deactivate' : 'actions.activate'),
            icon: (
              <HugeiconsIcon
                icon={record.isActive ? CancelCircleIcon : CheckmarkCircle02Icon}
                className="size-4"
                aria-hidden
              />
            ),
            className: record.isActive ? 'text-destructive' : undefined,
            disabled: actions.isUpdating,
            onClick: () => actions.onToggleActive(record),
          },
        ];

        return (
          <DataTableRowActions
            row={record}
            actions={{
              customActions,
              onDelete: () => actions.onDelete(record.id),
            }}
          />
        );
      },
      enableSorting: false,
      enableHiding: false,
      size: 64,
      meta: { skeletonKind: 'actions' },
    });
  }

  return columns;
}

/** Fréquences de l’API offertes par les filtres du tableau. */
export { TAX_OBLIGATION_FREQUENCIES };
