'use client';

/**
 * Table responsive des appareils utilisateur, bâtie sur les utilitaires
 * partagés de recherche, facettes et colonnes du workspace.
 */

import * as React from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  BrowserIcon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  FingerprintScanIcon,
  HelpCircleIcon,
  LaptopIcon,
  SmartPhone01Icon,
  Tablet01Icon,
} from '@hugeicons/core-free-icons';
import { flexRender } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';

import { DataTableEmpty } from '@/components/tables/data-table-empty';
import { DataTableToolbar } from '@/components/tables/data-table-toolbar';
import { useDataTable } from '@/components/tables/use-data-table';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { DateDisplay } from '@/components/common/date-display';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { MetadataItem } from '@/components/common/metadata-item';
import type { Locale } from '@/i18n/routing';
import { Button } from '@workspace/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@workspace/ui/components/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@workspace/ui/components/table';
import type { DeviceResponseDto } from '@workspace/contracts/resources';

import { summarizeUserAgent } from '@/features/auth/sessions/user-agent';

import { UserDeviceDetails } from '../details';
import { useUserDeviceColumns } from './columns';
import { toUserDeviceTableRow, type UserDeviceTableRow } from './types';

/** Appareils et actions facultatives fournies par le contexte consommateur. */
export interface UserDevicesTableProps {
  /** Appareils déjà chargés par le consommateur. */
  data: DeviceResponseDto[];
  /** Actions propres au contexte, par exemple pour une future vue personnelle. */
  renderActions?: (device: DeviceResponseDto) => React.ReactNode;
}

/**
 * Affiche une table mobile filtrable avec expansion exclusive des lignes.
 *
 * Les données sont fournies par le parent. Le composant reste indépendant des
 * hooks réseau et accepte des actions spécifiques au contexte via un slot.
 *
 * @param props Appareils à présenter et actions de ligne facultatives.
 * @returns Barre de recherche/facettes, table compacte et dialogue de détail.
 */
export function UserDevicesTable({
  data,
  renderActions,
}: UserDevicesTableProps): React.JSX.Element {
  const t = useTranslations('auth.userAdministration.devices');
  const tSessions = useTranslations('auth.userAdministration.sessions');
  const tStatus = useTranslations('auth.userAdministration.status');
  const tMetadata = useTranslations('auth.userAdministration.metadata');
  const locale = useLocale() as Locale;
  const [expandedDeviceId, setExpandedDeviceId] = React.useState<string | null>(null);
  const [selectedDevice, setSelectedDevice] = React.useState<DeviceResponseDto | null>(null);
  const rows = React.useMemo(() => data.map(toUserDeviceTableRow), [data]);
  const columns = useUserDeviceColumns({
    expandedDeviceId,
    onToggleExpanded: (deviceId) =>
      setExpandedDeviceId((current) => (current === deviceId ? null : deviceId)),
  });
  const { table } = useDataTable<UserDeviceTableRow, unknown>({
    data: rows,
    columns,
    enableRowSelection: false,
    defaultPageSize: Math.max(rows.length, 10),
    initialColumnVisibility: {
      deviceClass: false,
      searchText: false,
    },
    getRowId: (row) => row.id,
  });
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'status',
        title: tSessions('filters.status'),
        singleSelect: true,
        options: (['active', 'revoked'] as const).map((status) => ({
          value: status,
          label: tStatus(status),
          icon: status === 'active' ? CheckmarkCircle02Icon : CancelCircleIcon,
        })),
      },
      {
        columnId: 'deviceClass',
        title: tSessions('filters.device'),
        singleSelect: true,
        options: (['desktop', 'mobile', 'tablet', 'unknown'] as const).map((deviceClass) => ({
          value: deviceClass,
          label: tSessions(`device.${deviceClass}`),
          icon:
            deviceClass === 'desktop'
              ? LaptopIcon
              : deviceClass === 'mobile'
                ? SmartPhone01Icon
                : deviceClass === 'tablet'
                  ? Tablet01Icon
                  : HelpCircleIcon,
        })),
      },
    ],
    [tSessions, tStatus],
  );
  const visibleRows = table.getRowModel().rows;
  const selectedDeviceName = selectedDevice
    ? selectedDevice.label?.trim() ||
      (selectedDevice.userAgent
        ? tSessions(`browser.${summarizeUserAgent(selectedDevice.userAgent).browser}`)
        : t(`platforms.${selectedDevice.platform}`))
    : null;
  const hasFilters =
    table.getState().columnFilters.length > 0 || Boolean(table.getState().globalFilter);

  return (
    <>
      <div className="flex flex-col gap-3">
        <DataTableToolbar table={table} searchColumn="searchText" facetedFilters={facetedFilters} />
        {visibleRows.length > 0 ? (
          <div className="overflow-hidden rounded-xl border">
            <Table>
              <TableHeader className="bg-muted">
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <TableHead key={header.id} colSpan={header.colSpan}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(header.column.columnDef.header, header.getContext())}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {visibleRows.map((row) => {
                  const device = row.original;
                  const isExpanded = expandedDeviceId === device.id;
                  const platformLabels = {
                    web: t('platforms.web'),
                    android: t('platforms.android'),
                    ios: t('platforms.ios'),
                    desktop: t('platforms.desktop'),
                  };

                  return (
                    <React.Fragment key={row.id}>
                      <TableRow className="align-middle">
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id} className="px-2 py-2">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                      {isExpanded && (
                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                          <TableCell
                            id={`device-details-${device.id}`}
                            colSpan={row.getVisibleCells().length}
                            className="px-3 py-3"
                          >
                            <DetailFieldSet
                              title={t('sections.activity')}
                              className="bg-background p-3"
                            >
                              <dl className="grid gap-y-3 text-sm">
                                <MetadataItem label={tMetadata('platform')}>
                                  {platformLabels[device.platform]}
                                </MetadataItem>
                                <MetadataItem label={tMetadata('pushStatus')}>
                                  {device.pushEnabled
                                    ? t('values.pushEnabled')
                                    : t('values.pushDisabled')}
                                </MetadataItem>
                                <MetadataItem label={tMetadata('createdAt')}>
                                  <DateDisplay
                                    value={device.createdAt}
                                    variant="datetime"
                                    locale={locale}
                                  />
                                </MetadataItem>
                                <MetadataItem label={tMetadata('activeSessionsCount')}>
                                  {device.activeSessionsCount}
                                </MetadataItem>
                              </dl>
                            </DetailFieldSet>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-9 gap-1.5"
                                onClick={() => setSelectedDevice(device)}
                              >
                                <HugeiconsIcon
                                  icon={FingerprintScanIcon}
                                  className="size-4"
                                  aria-hidden
                                />
                                {tSessions('actions.viewDetails')}
                              </Button>
                              {renderActions?.(device)}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="bg-card/50 flex min-h-40 w-full items-center justify-center rounded-md p-6">
            <DataTableEmpty
              table={table}
              emptyIcon={BrowserIcon}
              hasFilters={hasFilters}
              canCreate={false}
              className="border-none"
            />
          </div>
        )}
      </div>

      <Dialog
        open={selectedDevice !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedDevice(null);
        }}
      >
        <DialogContent className="h-[min(90dvh,52rem)] max-h-[min(90dvh,52rem)] gap-4 overflow-y-auto sm:max-w-2xl">
          {selectedDevice && (
            <>
              <DialogHeader className="pr-8">
                <DialogTitle className="truncate">{selectedDeviceName}</DialogTitle>
                <DialogDescription>{t('description')}</DialogDescription>
              </DialogHeader>
              <UserDeviceDetails device={selectedDevice} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
