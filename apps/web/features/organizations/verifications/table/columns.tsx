'use client';

/**
 * Colonnes de la table d’audit des vérifications d’une organisation.
 *
 * Les valeurs affichées proviennent du DTO plateforme. La recherche, les
 * filtres et la pagination sont pilotés par le composant de table associé.
 */

import {
  Building03Icon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  FileValidationIcon,
  FingerprintScanIcon,
  LinkSquare02Icon,
  Search01Icon,
  Shield01Icon,
  UserCircleIcon,
} from '@hugeicons/core-free-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { createBadgeColumn, createStatusColumn } from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import type { PlatformVerificationResponse } from '@workspace/contracts';

/** Ligne d'audit vérification définie par le contrat OpenAPI. */
export type PlatformOrganizationVerification = PlatformVerificationResponse;

/**
 * Construit les colonnes traduites de l’historique des vérifications.
 *
 * @returns Colonnes de lecture seule avec badges sémantiques et formes de chargement adaptées.
 */
export function usePlatformOrganizationVerificationColumns(): ColumnDef<PlatformOrganizationVerification>[] {
  const t = useTranslations('admin.organizationAudits.verifications');
  const unavailable = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;

  return [
    createBadgeColumn<
      PlatformOrganizationVerification,
      PlatformOrganizationVerification['checkType']
    >({
      accessorKey: 'checkType',
      title: t('columns.checkType'),
      icon: FileValidationIcon,
      getColor: (checkType) => (checkType === 'niu' ? 'default' : 'secondary'),
      getLabel: (checkType) => t(`checkTypes.${checkType}`),
      getIcon: (checkType) =>
        checkType === 'niu'
          ? FingerprintScanIcon
          : checkType === 'identity'
            ? UserCircleIcon
            : Building03Icon,
      enableSorting: false,
      size: 180,
    }),
    createStatusColumn<
      PlatformOrganizationVerification,
      PlatformOrganizationVerification['result']
    >({
      accessorKey: 'result',
      title: t('columns.result'),
      icon: CheckmarkCircle02Icon,
      getStatus: (result) => result,
      enableSorting: false,
      size: 155,
    }),
    createBadgeColumn<PlatformOrganizationVerification, PlatformOrganizationVerification['source']>(
      {
        accessorKey: 'source',
        title: t('columns.source'),
        icon: Shield01Icon,
        getColor: (source) => (source === 'manual_review' ? 'default' : 'secondary'),
        getLabel: (source) => t(`sources.${source}`),
        getIcon: (source) => (source === 'manual_review' ? Building03Icon : Search01Icon),
        enableSorting: false,
        size: 175,
      },
    ),
    {
      accessorKey: 'checkedAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.checkedAt')} icon={Clock01Icon} />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.checkedAt} locale={locale} variant="datetime" />
      ),
      meta: { skeletonKind: 'date' },
      enableSorting: false,
      size: 190,
    },
    {
      accessorKey: 'externalReference',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.externalReference')}
          icon={LinkSquare02Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.externalReference ? (
          <span className="font-mono text-xs">{row.original.externalReference}</span>
        ) : (
          <UnavailableValue label={unavailable('unavailable')} />
        ),
      meta: { skeletonKind: 'code' },
      enableSorting: false,
      size: 220,
    },
  ];
}
