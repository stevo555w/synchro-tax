'use client';

/**
 * Rôle : colonnes de consultation de l'audit global des identifiants
 * organisationnels.
 *
 * L'affichage conserve les valeurs de vérification et l'état d'activité
 * fournis par l'API; aucune mutation d'identifiant n'est proposée ici.
 */

import {
  CancelCircleIcon,
  CheckmarkBadge01Icon,
  DateTimeIcon,
  FingerprintScanIcon,
  InformationCircleIcon,
  TextFontIcon,
} from '@hugeicons/core-free-icons';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import {
  createBadgeColumn,
  createCodeColumn,
  createStatusColumn,
} from '@/components/tables/factory';
import type { Locale } from '@/i18n/routing';
import type { PlatformIdentifierResponse } from '@workspace/contracts';

/** Ligne d'audit identifiant définie par le contrat OpenAPI. */
export type PlatformOrganizationIdentifier = PlatformIdentifierResponse;

/**
 * Construit les colonnes d'audit des identifiants officiels d'organisation.
 *
 * @returns Colonnes de données en lecture seule avec icônes spécifiques.
 */
export function usePlatformOrganizationIdentifierColumns(): ColumnDef<PlatformOrganizationIdentifier>[] {
  const t = useTranslations('admin.organizationAudits.identifiers.columns');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;

  return [
    {
      accessorKey: 'schemeCode',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('scheme')} icon={TextFontIcon} />
      ),
      cell: ({ row }) => <span className="font-medium">{row.original.schemeCode}</span>,
      meta: { skeletonKind: 'text' },
      enableSorting: false,
      size: 160,
    },
    createCodeColumn<PlatformOrganizationIdentifier, string>({
      accessorKey: 'value',
      title: t('value'),
      icon: FingerprintScanIcon,
      wrapText: true,
      enableSorting: false,
      size: 240,
    }),
    createStatusColumn<
      PlatformOrganizationIdentifier,
      PlatformOrganizationIdentifier['verificationResult']
    >({
      accessorKey: 'verificationResult',
      title: t('verificationResult'),
      icon: InformationCircleIcon,
      getStatus: (result) => result,
      enableSorting: false,
      size: 165,
    }),
    createBadgeColumn<PlatformOrganizationIdentifier, boolean>({
      accessorKey: 'active',
      title: t('active'),
      icon: CheckmarkBadge01Icon,
      getColor: (active) => (active ? 'default' : 'secondary'),
      getLabel: (active) => auditT(active ? 'yes' : 'no'),
      getIcon: (active) => (active ? CheckmarkBadge01Icon : CancelCircleIcon),
      enableSorting: false,
      size: 120,
    }),
    {
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('createdAt')} icon={DateTimeIcon} />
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
