'use client';

/**
 * Table locale, recherchable et filtrable des sessions d'un seul compte.
 *
 * Dépend de :
 *   - `@/components/tables/data-table` pour le rendu, la recherche et les facettes
 *   - `./columns` pour les colonnes métier et les routes scoppées
 *   - `./types` pour les DTO et les props publiques
 *   - `next-intl` pour les libellés de l'interface
 *
 * Ressource affichée : `user_sessions`, chargée par le hook de la page parente.
 *
 * À respecter :
 *   - Le composant ne charge pas de données et ne connaît pas les hooks réseau.
 *   - Recherche et filtres sont locaux aux sessions du compte déjà sélectionné.
 *   - Les helpers de recherche et de facettes ne sont pas visibles comme colonnes.
 *   - Les actions restent consultatives; la révocation n'est pas proposée ici.
 */

import * as React from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  FingerprintScanIcon,
  HelpCircleIcon,
  LaptopIcon,
  SmartPhone01Icon,
  Tablet01Icon,
} from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { setOverlayTarget } from '@/lib/constants/routes';
import { getAdminUserSessionDeviceClass, useAdminUserSessionColumns } from './columns';
import {
  toAdminUserSessionTableRow,
  type AdminUserSessionsTableProps,
  type AdminUserSessionDeviceClass,
  type AdminUserSessionStatus,
} from './types';

/**
 * Tableau d'administration en lecture seule des sessions du compte indiqué.
 *
 * Les sessions sont déjà chargées par le consommateur. Les filtres de statut
 * et d'appareil ainsi que la recherche s'appliquent localement à cette liste;
 * aucune pagination artificielle n'est ajoutée à l'endpoint de sessions.
 *
 * @param props Données, périmètre utilisateur, horodatage, callbacks et options d'affichage.
 * @returns Barre d'outils de recherche/filtres et table de sessions responsive.
 *
 * @example
 * ```tsx
 * <AdminUserSessionsTable
 *   userId={userId}
 *   data={sessions}
 *   now={now}
 *   isLoading={isPending}
 *   actions={{ onViewDetails: (session) => openSession(session.id) }}
 * />
 * ```
 */
export function AdminUserSessionsTable({
  userId,
  data,
  now,
  isLoading = false,
  actions,
  columnConfig,
  hiddenColumns = [],
  onRowClick,
  className,
  emptyTitle,
  emptyDescription,
  emptyMessage,
  skeletonRows = 6,
}: AdminUserSessionsTableProps): React.JSX.Element {
  const t = useTranslations('auth.userAdministration.sessions');
  const [searchValue, setSearchValue] = React.useState('');
  const columns = useAdminUserSessionColumns({ userId, now, columnConfig });
  const tableRows = React.useMemo(
    () =>
      data.map((session) =>
        toAdminUserSessionTableRow(session, getAdminUserSessionDeviceClass(session.userAgent)),
      ),
    [data],
  );
  const facetedFilters = React.useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'status',
        title: t('filters.status'),
        singleSelect: true,
        options: (['active', 'expired', 'revoked'] satisfies AdminUserSessionStatus[]).map(
          (status) => ({
            value: status,
            label: t(`status.${status}`),
            icon:
              status === 'active'
                ? CheckmarkCircle02Icon
                : status === 'expired'
                  ? Clock01Icon
                  : CancelCircleIcon,
          }),
        ),
      },
      {
        columnId: 'deviceClass',
        title: t('filters.device'),
        singleSelect: true,
        options: (
          ['desktop', 'mobile', 'tablet', 'unknown'] satisfies AdminUserSessionDeviceClass[]
        ).map((device) => ({
          value: device,
          label: t(`device.${device}`),
          icon:
            device === 'desktop'
              ? LaptopIcon
              : device === 'mobile'
                ? SmartPhone01Icon
                : device === 'tablet'
                  ? Tablet01Icon
                  : HelpCircleIcon,
        })),
      },
    ],
    [t],
  );
  const initialColumnVisibility = React.useMemo<Record<string, boolean>>(() => {
    const visibility: Record<string, boolean> = {
      searchText: false,
      deviceClass: false,
    };
    for (const columnId of hiddenColumns) visibility[columnId] = false;
    return visibility;
  }, [hiddenColumns]);

  return (
    <DataTable
      columns={columns}
      data={tableRows}
      className={className}
      isLoading={isLoading}
      skeletonRows={skeletonRows}
      enableRowSelection={false}
      enablePagination={false}
      initialColumnVisibility={initialColumnVisibility}
      onRowClick={onRowClick ? (row) => onRowClick(row) : undefined}
      rowActions={
        columnConfig?.showActions === false || hiddenColumns.includes('actions')
          ? undefined
          : {
              customActions: [
                {
                  label: t('actions.viewDetails'),
                  icon: <HugeiconsIcon icon={FingerprintScanIcon} className="size-4" aria-hidden />,
                  onClick: (row) => {
                    if (actions?.onViewDetails) {
                      actions.onViewDetails(row);
                      return;
                    }
                    setOverlayTarget({ mode: 'view', id: row.id });
                  },
                },
              ],
            }
      }
      emptyIcon={FingerprintScanIcon}
      emptyTitle={emptyTitle ?? t('empty.title')}
      emptyDescription={emptyDescription ?? t('empty.description')}
      emptyMessage={emptyMessage}
      facetedFilters={facetedFilters}
      searchColumn="searchText"
      searchPlaceholder={t('searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
    />
  );
}
