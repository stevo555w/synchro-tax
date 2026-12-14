'use client';

/**
 * Colonnes de la table d'administration des sessions utilisateur.
 *
 * L'API ne fournit pas de fiche d'appareil complète : la colonne appareil
 * interprète donc uniquement le User-Agent reçu à la création de session et
 * conserve sa valeur brute dans l'infobulle pour permettre sa vérification.
 * Les informations détectées restent indicatives et ne sont jamais utilisées
 * pour autoriser ou refuser une action.
 *
 * Ressource lue : `user_sessions` via `SessionResponseDto`.
 */

import {
  BrowserIcon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle01Icon,
  Clock01Icon,
  FingerprintScanIcon,
  Globe02Icon,
  InformationCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import type { Locale } from '@/i18n/routing';
import { setOverlayTarget } from '@/lib/constants/routes';
import { Badge } from '@workspace/ui/components/badge';
import { BrowserDeviceMark, DeviceIllustration } from '../browser-device-visual';
import { summarizeUserAgent } from '../user-agent';
import type {
  AdminUserSession,
  AdminUserSessionColumnId,
  AdminUserSessionColumnConfig,
  AdminUserSessionDeviceClass,
  AdminUserSessionStatus,
  AdminUserSessionTableRow,
} from './types';

type DeviceTranslationKey = `device.${AdminUserSessionDeviceClass}`;

export type { AdminUserSession } from './types';

/** Options nécessaires pour construire les liens et déterminer les statuts. */
export interface AdminUserSessionColumnsOptions {
  /** Compte propriétaire des sessions; conservé dans la route de détail. */
  userId: string;
  /** Horodatage courant fourni par l'écran pour garder le rendu pur et stable. */
  now: number | null;
  /** Colonnes métier à inclure dans la table. */
  columnConfig?: AdminUserSessionColumnConfig;
}

/**
 * Déduit une classe d'appareil sans exposer ou persister une interprétation
 * du User-Agent dans le DTO.
 *
 * @param userAgent User-Agent original de la requête.
 * @returns Famille indicative utilisée par les facettes de la table.
 */
export function getAdminUserSessionDeviceClass(
  userAgent: string | null | undefined,
): AdminUserSessionDeviceClass {
  return summarizeUserAgent(userAgent).device;
}

/**
 * Résout le statut administratif affiché dans la table.
 *
 * @param session Session dont le statut est calculé.
 * @param now Horodatage courant; `null` pendant l'hydratation initiale.
 * @returns Statut issu de la révocation ou de l'expiration.
 */
export function getAdminUserSessionStatus(
  session: AdminUserSession,
  now: number | null,
): AdminUserSessionStatus {
  if (session.revokedAt) return 'revoked';
  if (now !== null && Date.parse(session.expiresAt) <= now) return 'expired';
  return 'active';
}

/**
 * Crée les colonnes d'administration en lecture seule des sessions d'un
 * utilisateur. Le détail reste scoppé au compte dans les liens de chaque ligne.
 *
 * @param options Identifiant du compte et horodatage courant.
 * @returns Colonnes TanStack typées avec les champs du DTO de session.
 *
 * @example
 * ```tsx
 * const columns = useAdminUserSessionColumns({ userId, now });
 *
 * <DataTable columns={columns} data={sessions} />
 * ```
 */
export function useAdminUserSessionColumns({
  userId,
  now,
  columnConfig = {},
}: AdminUserSessionColumnsOptions): ColumnDef<AdminUserSessionTableRow>[] {
  const t = useTranslations('auth.userAdministration.sessions');
  const locale = useLocale() as Locale;

  const columns: ColumnDef<AdminUserSessionTableRow>[] = [
    {
      accessorKey: 'id',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.session')}
          icon={FingerprintScanIcon}
        />
      ),
      cell: ({ row }) => (
        <div className="min-w-32">
          <button
            type="button"
            title={row.original.id}
            onClick={() => setOverlayTarget({ mode: 'view', id: row.original.id })}
            className="text-primary font-mono text-xs underline-offset-4 hover:underline"
          >
            {row.original.id.slice(0, 8)}
          </button>
          <div className="text-muted-foreground mt-1 text-xs">
            {t('columns.created')} <DateDisplay value={row.original.createdAt} locale={locale} />
          </div>
        </div>
      ),
      enableSorting: false,
      size: 190,
    },
    {
      accessorKey: 'lastSeenAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.lastSeen')} icon={Clock01Icon} />
      ),
      cell: ({ row }) => (
        <DateDisplay
          value={row.original.lastSeenAt}
          variant="relative"
          locale={locale}
          className="whitespace-nowrap"
        />
      ),
      size: 180,
    },
    {
      accessorKey: 'ipAddress',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.ipAddress')} icon={Globe02Icon} />
      ),
      cell: ({ row }) => {
        const address = row.original.ipAddress;
        return address ? (
          <span className="font-mono text-xs tabular-nums" title={address}>
            {address}
          </span>
        ) : (
          <span className="text-muted-foreground text-sm">{t('values.notAvailable')}</span>
        );
      },
      size: 170,
    },
    {
      accessorKey: 'userAgent',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.device')} icon={BrowserIcon} />
      ),
      cell: ({ row }) => {
        const userAgent = row.original.userAgent;
        const summary = summarizeUserAgent(userAgent);
        if (!userAgent) {
          return (
            <div className="flex min-w-48 items-center gap-2.5">
              <span className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
                <DeviceIllustration device="unknown" />
              </span>
              <span className="min-w-0">
                <span className="text-muted-foreground block truncate text-sm">
                  {t('values.notAvailable')}
                </span>
                {row.original.deviceId && (
                  <span className="text-muted-foreground block truncate text-xs">
                    {t('values.registeredDevice')}
                  </span>
                )}
              </span>
            </div>
          );
        }

        return (
          <div className="flex min-w-48 max-w-80 items-center gap-2.5" title={userAgent}>
            <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
              <BrowserDeviceMark
                browser={summary.browser}
                device={summary.device}
                size={summary.browser === 'unknown' ? 32 : 24}
              />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">
                {t(`browser.${summary.browser}`)} ·{' '}
                {t(`operatingSystem.${summary.operatingSystem}`)}
              </span>
              <span className="text-muted-foreground block truncate text-xs">
                {t(`device.${summary.device}` satisfies DeviceTranslationKey)}
                {row.original.deviceId ? ` · ${t('values.registeredDevice')}` : ''}
              </span>
            </span>
          </div>
        );
      },
      enableSorting: false,
      size: 300,
    },
    {
      accessorKey: 'expiresAt',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.expiresAt')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) => (
        <DateDisplay
          value={row.original.expiresAt}
          variant="datetime"
          locale={locale}
          className="whitespace-nowrap text-xs"
        />
      ),
      size: 180,
    },
    {
      id: 'status',
      accessorFn: (row) => getAdminUserSessionStatus(row, now),
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.status')}
          icon={CheckmarkCircle01Icon}
        />
      ),
      cell: ({ row }) => {
        const status = getAdminUserSessionStatus(row.original, now);
        const Icon =
          status === 'revoked'
            ? CancelCircleIcon
            : status === 'expired'
              ? Clock01Icon
              : CheckmarkCircle01Icon;

        return (
          <Badge variant={status === 'active' ? 'default' : 'secondary'}>
            <HugeiconsIcon icon={Icon} className="size-3.5" aria-hidden />
            {t(`status.${status}`)}
          </Badge>
        );
      },
      enableSorting: false,
      size: 130,
    },
    {
      id: 'searchText',
      accessorKey: 'searchText',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.searchText')}
          icon={InformationCircleIcon}
        />
      ),
      enableHiding: false,
      enableSorting: false,
    },
    {
      id: 'deviceClass',
      accessorKey: 'deviceClass',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('columns.deviceClass')}
          icon={FingerprintScanIcon}
        />
      ),
      enableHiding: false,
      enableSorting: false,
    },
  ];

  const visibleColumnByConfig: Partial<Record<AdminUserSessionColumnId, boolean>> = {
    id: columnConfig.showSession,
    lastSeenAt: columnConfig.showLastSeenAt,
    ipAddress: columnConfig.showIpAddress,
    userAgent: columnConfig.showDevice,
    expiresAt: columnConfig.showExpiresAt,
    status: columnConfig.showStatus,
    actions: columnConfig.showActions,
  };
  const helperColumnIds = new Set(['searchText', 'deviceClass']);

  return columns.filter((column) => {
    const id = 'id' in column && typeof column.id === 'string' ? column.id : undefined;
    if (id && helperColumnIds.has(id)) return true;
    if (!id) {
      const accessorKey = 'accessorKey' in column ? column.accessorKey : undefined;
      return (
        typeof accessorKey !== 'string' ||
        visibleColumnByConfig[accessorKey as AdminUserSessionColumnId] !== false
      );
    }
    return visibleColumnByConfig[id as AdminUserSessionColumnId] !== false;
  });
}
