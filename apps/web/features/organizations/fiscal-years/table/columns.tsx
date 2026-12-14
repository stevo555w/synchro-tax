'use client';

/**
 * Fabriques réutilisables de colonnes TanStack pour les exercices fiscaux.
 *
 * Ce module gère uniquement la présentation des colonnes et la composition
 * des actions de ligne. L’appelant résout les références, fournit les URL
 * et contrôle les confirmations ainsi que les mutations. La période API est
 * validée à l’exécution, car le type OpenAPI actuel n’expose pas ses bornes.
 *
 * @module organizations/fiscal-years/table/columns
 */

import type { ColumnDef } from '@tanstack/react-table';
import {
  Archive01Icon,
  Building03Icon,
  Calendar03Icon,
  EqualSignIcon,
  EyeIcon,
  File02Icon,
  FileEditIcon,
  UserCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';

import { DateDisplay } from '@/components/common/date-display';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createAvatarWithTextColumn,
  getTextInitials,
  ReferenceLink,
} from '@/components/tables/factory';
import type { CustomRowAction } from '@/components/tables/types';
import type { Locale } from '@/i18n/routing';
import type { PlatformFiscalYearResponse } from '@workspace/contracts';

import {
  readFiscalYearPeriod,
  type FiscalYearColumnConfig,
  type FiscalYearColumnFactoryOptions,
  type FiscalYearColumnId,
  type FiscalYearRow,
} from './types';

/**
 * Construit les colonnes partagées des vues organisationnelles et plateforme.
 *
 * Le mode facultatif `editable` expose uniquement l’action de clôture fournie
 * par l’appelant. Le libellé, la période et l’état terminal ne sont pas
 * modifiables en ligne, car l’API ne propose aucun point de mise à jour.
 *
 * @param options Liens, actions et visibilité facultative fournis par la page.
 * @returns Colonnes typées selon le contrat partagé des lignes.
 */
export function useFiscalYearColumns(
  options: FiscalYearColumnFactoryOptions = {},
): ColumnDef<FiscalYearRow>[] {
  return useFiscalYearColumnDefinitions<FiscalYearRow>(options);
}

/**
 * Calcule la visibilité initiale des colonnes d’exercice fiscal.
 *
 * Toutes les colonnes sont visibles par défaut. L’appelant peut en masquer
 * avec `columnConfig` ou avec la liste explicite `hiddenColumns`.
 *
 * @param columnConfig Règles facultatives d’inclusion des colonnes.
 * @param hiddenColumns Colonnes supplémentaires masquées au premier affichage.
 * @returns État de visibilité TanStack indexé par identifiant de colonne.
 */
export function getFiscalYearInitialColumnVisibility(
  columnConfig: FiscalYearColumnConfig = {},
  hiddenColumns: FiscalYearColumnId[] = [],
): Record<string, boolean> {
  const visibility: Record<string, boolean> = {};
  for (const columnId of hiddenColumns) visibility[columnId] = false;

  if (columnConfig.showLabel === false) visibility.label = false;
  if (columnConfig.showPeriod === false) visibility.period = false;
  if (columnConfig.showStatus === false) visibility.status = false;
  if (columnConfig.showOrganization === false) visibility.organizationId = false;
  if (columnConfig.showClosedAt === false) visibility.closedAt = false;
  if (columnConfig.showClosedBy === false) visibility.closedBy = false;
  if (columnConfig.showActions === false) visibility.actions = false;

  return visibility;
}

/**
 * @deprecated Utiliser {@link useFiscalYearColumns}. Conservée temporairement
 * pour la liste d’audit plateforme existante.
 */
export type PlatformOrganizationFiscalYear = PlatformFiscalYearResponse;

/**
 * Construit les colonnes génériques afin que l’audit plateforme conserve son
 * DTO généré, tandis que la table partagée utilise `FiscalYearRow`.
 */
function useFiscalYearColumnDefinitions<TRow extends FiscalYearRow>(
  options: FiscalYearColumnFactoryOptions,
): ColumnDef<TRow>[] {
  const { actions, columnConfig = {}, variant = 'simple' } = options;
  const t = useTranslations('admin.organizationAudits.fiscalYears.columns');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const membershipActionsT = useTranslations('admin.organizationAudits.memberships.actions');
  const tablesT = useTranslations('tables');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const columns: ColumnDef<TRow>[] = [];

  if (columnConfig.showLabel !== false) {
    columns.push({
      accessorKey: 'label',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('label')} icon={File02Icon} />
      ),
      cell: ({ row }) => <span className="font-medium">{row.original.label}</span>,
      enableSorting: false,
      size: 190,
    });
  }

  if (columnConfig.showPeriod !== false) {
    columns.push({
      id: 'period',
      accessorFn: (row) => {
        const period = readFiscalYearPeriod(row.period);
        return period ? `${period.from}/${period.to}` : '';
      },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('period')} icon={FileEditIcon} />
      ),
      cell: ({ row }) => {
        const period = readFiscalYearPeriod(row.original.period);
        if (!period) {
          return <UnavailableValue label={auditT('unavailable')} />;
        }

        return (
          <span className="inline-flex items-center gap-1 whitespace-nowrap tabular-nums">
            <DateDisplay value={period.from} locale={locale} />
            <span className="text-muted-foreground" aria-hidden>
              –
            </span>
            <DateDisplay value={period.to} locale={locale} />
          </span>
        );
      },
      enableSorting: false,
      size: 230,
    });
  }

  if (columnConfig.showStatus !== false) {
    columns.push({
      accessorKey: 'status',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('status')} icon={EqualSignIcon} />
      ),
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
      enableSorting: false,
      size: 130,
    });
  }

  if (columnConfig.showOrganization !== false) {
    columns.push(
      createAvatarWithTextColumn<TRow>({
        accessorKey: 'organizationId',
        title: detailsT('organizationName'),
        icon: Building03Icon,
        getAvatarUrl: (row) => row.organizationLogoUrl ?? undefined,
        avatarFit: 'cover',
        getInitials: (row) => getTextInitials(row.organizationName ?? row.organizationId),
        getPrimaryText: (row) => row.organizationName ?? row.organizationId,
        getPrimaryHref: (row) => actions?.getOrganizationHref?.(row.organizationId, row),
        getSecondaryText: (row) => row.organizationSecondaryName ?? undefined,
        enableSorting: false,
        size: 250,
      }),
    );
  }

  if (columnConfig.showClosedAt !== false) {
    columns.push({
      accessorKey: 'closedAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('closedAt')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) =>
        row.original.closedAt ? (
          <DateDisplay value={row.original.closedAt} locale={locale} variant="datetime" />
        ) : (
          <UnavailableValue label={auditT('unavailable')} />
        ),
      enableSorting: false,
      size: 190,
    });
  }

  if (columnConfig.showClosedBy !== false) {
    columns.push({
      accessorKey: 'closedBy',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={detailsT('closedBy')} icon={UserCircleIcon} />
      ),
      cell: ({ row }) => {
        const userId = row.original.closedBy;
        if (!userId) {
          return <UnavailableValue label={auditT('unavailable')} />;
        }

        const name = row.original.closedByFullName ?? userId;
        const href = actions?.getClosedByHref?.(userId, row.original);
        const nameContent = href ? (
          <ReferenceLink href={href} title={userId} className="truncate text-sm font-medium">
            {name}
          </ReferenceLink>
        ) : (
          <span className="truncate text-sm font-medium" title={userId}>
            {name}
          </span>
        );

        return (
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar className="size-8 shrink-0">
              <AvatarImage src={row.original.closedByAvatarUrl ?? undefined} alt={name} />
              <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                {getTextInitials(row.original.closedByFullName ?? userId)}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col gap-0.5">
              {nameContent}
              {row.original.closedByEmail ? (
                <span className="text-muted-foreground block truncate text-xs">
                  {row.original.closedByEmail}
                </span>
              ) : null}
            </div>
          </div>
        );
      },
      enableSorting: false,
      size: 230,
    });
  }

  if (columnConfig.showActions !== false && hasFiscalYearActions(actions, variant)) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={tablesT('rowActions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => {
        const customActions: CustomRowAction<FiscalYearRow>[] = [...(actions?.customActions ?? [])];

        if (actions?.onViewOrganization) {
          customActions.unshift({
            label: membershipActionsT('viewOrganization'),
            icon: <HugeiconsIcon icon={Building03Icon} className="size-4" aria-hidden />,
            onClick: actions.onViewOrganization,
          });
        }

        if (variant === 'editable' && row.original.status === 'open' && actions?.onClose) {
          customActions.push({
            label: tablesT('close'),
            icon: <HugeiconsIcon icon={Archive01Icon} className="size-4" aria-hidden />,
            onClick: actions.onClose,
          });
        }

        return <DataTableRowActions row={row.original} actions={{ customActions }} />;
      },
      enableSorting: false,
      enableHiding: false,
      size: 56,
    });
  }

  return columns;
}

/** Vérifie qu’au moins une action de ligne est disponible dans ce mode. */
function hasFiscalYearActions(
  actions: FiscalYearColumnFactoryOptions['actions'],
  variant: FiscalYearColumnFactoryOptions['variant'],
): boolean {
  return Boolean(
    actions?.customActions?.length ||
    actions?.onViewOrganization ||
    (variant === 'editable' && actions?.onClose),
  );
}
