'use client';

/**
 * Colonnes de consultation des rattachements administratifs d'une
 * organisation.
 *
 * @module features/organizations/authorities/table/columns
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  Building03Icon,
  Calendar03Icon,
  FileValidationIcon,
  FingerprintScanIcon,
  Flag02Icon,
  Globe02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { Badge } from '@workspace/ui/components/badge';
import { StatusBadge } from '@/components/common/status-badge';
import type { Locale } from '@/i18n/routing';

import type { OrganizationAuthorityRow } from './types';

/**
 * Construit les colonnes affichant les références imbriquées renvoyées par
 * l'API, sans lancer de requête par administration ou par centre.
 *
 * @returns Colonnes typées de la table des rattachements.
 */
export function useOrganizationAuthorityColumns(): ColumnDef<OrganizationAuthorityRow>[] {
  const t = useTranslations('admin.organizationAudits.authorities');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;

  return [
    {
      id: 'authority',
      accessorFn: (row) =>
        `${row.authority.name} ${row.authority.code} ${row.centre?.name ?? ''} ${row.centre?.code ?? ''}`,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.authority')}
          icon={Building03Icon}
        />
      ),
      cell: ({ row }) => {
        const authority = row.original.authority;
        return (
          <div className="flex min-w-56 items-center gap-3">
            <TaxAuthorityLogo
              src={authority.logoUrl}
              alt=""
              className="bg-background size-10 rounded-lg border p-1"
              fallback={<HugeiconsIcon icon={Building03Icon} className="size-5" aria-hidden />}
            />
            <span className="min-w-0">
              <span className="wrap-break-word block font-medium">{authority.name}</span>
              <span className="text-muted-foreground block break-all font-mono text-xs">
                {authority.code}
              </span>
            </span>
          </div>
        );
      },
      enableSorting: false,
      size: 260,
      meta: { skeletonKind: 'text' },
    },
    {
      accessorKey: 'authority.kind',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.kind')} icon={Globe02Icon} />
      ),
      cell: ({ row }) => (
        <Badge variant="outline">{t(`kinds.${row.original.authority.kind}`)}</Badge>
      ),
      enableSorting: false,
      size: 170,
      meta: { skeletonKind: 'badge' },
    },
    {
      id: 'centre',
      accessorFn: (row) => `${row.centre?.name ?? ''} ${row.centre?.city ?? ''}`,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.centre')} icon={Flag02Icon} />
      ),
      cell: ({ row }) =>
        row.original.centre ? (
          <div className="min-w-40">
            <span className="wrap-break-word block font-medium">{row.original.centre.name}</span>
            <span className="text-muted-foreground wrap-break-word block text-xs">
              {[row.original.centre.code, row.original.centre.city].filter(Boolean).join(' · ')}
            </span>
          </div>
        ) : (
          <span className="text-muted-foreground text-sm">{t('noCentre')}</span>
        ),
      enableSorting: false,
      size: 220,
      meta: { skeletonKind: 'text' },
    },
    {
      id: 'identifiers',
      accessorFn: (row) => row.identifiers.map((identifier) => identifier.value).join(' '),
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.identifiers')}
          icon={FingerprintScanIcon}
        />
      ),
      cell: ({ row }) => {
        const identifiers = row.original.identifiers;
        return identifiers.length > 0 ? (
          <div className="min-w-44 max-w-64 space-y-1.5">
            {identifiers.slice(0, 2).map((identifier) => (
              <div key={identifier.id} className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
                <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                  {identifier.schemeCode}
                </Badge>
                <code className="min-w-0 break-all font-mono text-xs" title={identifier.value}>
                  {identifier.value}
                </code>
              </div>
            ))}
            {identifiers.length > 2 && (
              <span className="text-muted-foreground block text-xs">
                {t('additionalIdentifiers', { count: identifiers.length - 2 })}
              </span>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground text-sm">{t('none')}</span>
        );
      },
      enableSorting: false,
      size: 240,
    },
    {
      id: 'regimeAssignments',
      accessorFn: (row) => row.regimeAssignments.map(({ regime }) => regime.label).join(' '),
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.regimes')}
          icon={FileValidationIcon}
        />
      ),
      cell: ({ row }) => {
        const assignments = row.original.regimeAssignments;
        return assignments.length > 0 ? (
          <div className="min-w-40 max-w-64 space-y-1.5">
            {assignments.slice(0, 2).map(({ id, regime }) => (
              <span key={id} className="wrap-break-word block text-sm" title={regime.label}>
                {regime.label}
              </span>
            ))}
            {assignments.length > 2 && (
              <span className="text-muted-foreground block text-xs">
                {t('additionalRegimes', { count: assignments.length - 2 })}
              </span>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground text-sm">{t('none')}</span>
        );
      },
      enableSorting: false,
      size: 210,
    },
    {
      accessorKey: 'status',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.status')} icon={Globe02Icon} />
      ),
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
      enableSorting: false,
      size: 150,
      meta: { skeletonKind: 'badge' },
    },
    {
      accessorKey: 'registeredAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.registeredAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.registeredAt ? (
          <DateDisplay value={row.original.registeredAt} locale={locale} variant="short" />
        ) : (
          <span className="text-muted-foreground text-sm">{auditT('unavailable')}</span>
        ),
      enableSorting: false,
      size: 150,
      meta: { skeletonKind: 'date' },
    },
    {
      accessorKey: 'isPrimary',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.primary')} icon={Building03Icon} />
      ),
      cell: ({ row }) =>
        row.original.isPrimary ? (
          <Badge>{t('primary')}</Badge>
        ) : (
          <Badge variant="secondary">{t('secondary')}</Badge>
        ),
      enableSorting: false,
      size: 120,
      meta: { skeletonKind: 'badge' },
    },
  ];
}
