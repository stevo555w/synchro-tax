'use client';

/**
 * Colonnes métier de la table responsive des appareils utilisateur.
 */

import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  BrowserIcon,
  FingerprintScanIcon,
  InformationCircleIcon,
  ToggleOnIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import type { Locale } from '@/i18n/routing';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import { BrowserDeviceMark } from '@/features/auth/sessions/browser-device-visual';
import { summarizeUserAgent } from '@/features/auth/sessions/user-agent';

import type { UserDeviceTableRow } from './types';

/** Callbacks d'expansion et d'ouverture du détail complet. */
export interface UserDeviceColumnsOptions {
  /** Ligne actuellement ouverte dans la table mobile, s'il y en a une. */
  expandedDeviceId: string | null;
  /** Ouvre ou ferme une ligne; la table ne garde qu'une seule ouverture. */
  onToggleExpanded: (deviceId: string) => void;
}

/**
 * Construit les colonnes d'appareil avec les en-têtes et cellules partagés.
 *
 * @param options État d'expansion de la table mobile.
 * @returns Colonnes d'appareil, d'état et auxiliaires pour recherche/facettes.
 */
export function useUserDeviceColumns({
  expandedDeviceId,
  onToggleExpanded,
}: UserDeviceColumnsOptions): ColumnDef<UserDeviceTableRow>[] {
  const t = useTranslations('auth.userAdministration.devices');
  const tSessions = useTranslations('auth.userAdministration.sessions');
  const tStatus = useTranslations('auth.userAdministration.status');
  const locale = useLocale() as Locale;

  return [
    {
      id: 'device',
      accessorKey: 'id',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('columns.device')} icon={BrowserIcon} />
      ),
      cell: ({ row }) => {
        const device = row.original;
        const summary = summarizeUserAgent(device.userAgent);
        const deviceName =
          device.label?.trim() ||
          (device.userAgent
            ? tSessions(`browser.${summary.browser}`)
            : t(`platforms.${device.platform}`));
        const description = device.userAgent
          ? `${tSessions(`operatingSystem.${summary.operatingSystem}`)} · ${tSessions(`device.${device.deviceClass}`)} · ${t(`platforms.${device.platform}`)}`
          : t(`platforms.${device.platform}`);
        const isExpanded = expandedDeviceId === device.id;

        return (
          <Button
            type="button"
            variant="ghost"
            aria-expanded={isExpanded}
            aria-controls={`device-details-${device.id}`}
            aria-label={`${deviceName} · ${t(isExpanded ? 'actions.collapse' : 'actions.expand')}`}
            className="h-auto w-full min-w-0 justify-start gap-2 px-1 py-1 text-left"
            onClick={() => onToggleExpanded(device.id)}
          >
            <span className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
              <BrowserDeviceMark
                browser={summary.browser}
                device={device.deviceClass}
                size={summary.browser === 'unknown' ? 28 : 22}
              />
            </span>
            <span className="flex min-w-0 flex-1 flex-col items-start">
              <span className="w-full truncate text-sm font-medium">{deviceName}</span>
              <span className="text-muted-foreground w-full truncate text-xs">{description}</span>
              <span className="text-muted-foreground mt-0.5 text-[11px]">
                {tSessions('columns.lastSeen')}{' '}
                <DateDisplay value={device.lastSeenAt} variant="relative" locale={locale} />
              </span>
            </span>
            <HugeiconsIcon
              icon={isExpanded ? ArrowUp01Icon : ArrowDown01Icon}
              className="text-muted-foreground size-4 shrink-0"
              aria-hidden
            />
          </Button>
        );
      },
      enableHiding: false,
      enableSorting: false,
      size: 300,
    },
    {
      id: 'status',
      accessorKey: 'status',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tSessions('columns.status')}
          icon={ToggleOnIcon}
        />
      ),
      cell: ({ row }) => (
        <Badge variant={row.original.status === 'active' ? 'secondary' : 'outline'}>
          {tStatus(row.original.status)}
        </Badge>
      ),
      filterFn: (row, columnId, filterValue) =>
        Array.isArray(filterValue) && filterValue.includes(row.getValue(columnId)),
      enableHiding: false,
      enableSorting: false,
      size: 110,
    },
    {
      id: 'deviceClass',
      accessorKey: 'deviceClass',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tSessions('columns.deviceClass')}
          icon={FingerprintScanIcon}
        />
      ),
      filterFn: (row, columnId, filterValue) =>
        Array.isArray(filterValue) && filterValue.includes(row.getValue(columnId)),
      enableHiding: false,
      enableSorting: false,
    },
    {
      id: 'searchText',
      accessorKey: 'searchText',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={tSessions('columns.searchText')}
          icon={InformationCircleIcon}
        />
      ),
      enableHiding: false,
      enableSorting: false,
    },
  ];
}
