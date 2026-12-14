'use client';

/**
 * Tableau local paginé des types de produits du référentiel Marketplace.
 *
 * Le parent charge les types actifs et désactivés sans filtre distant;
 * ce composant fournit sa recherche locale sur le libellé et le code, ses
 * facettes locales, le tri, la pagination et les actions overlay. Il ne lance
 * aucune requête et ne modifie pas les données.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`ProductTypeResponse`);
 *   - `@workspace/ui` (`DataTable` indirectement via le composant commun);
 *   - `@tanstack/react-table` (pagination, tri et filtres);
 *   - `./columns` (colonnes et visibilité initiale);
 *   - `marketplace.productTypes` (libellés, scopes et états);
 *   - `marketplace.productTypes.table` (titres, filtres et recherche).
 *
 * Utilisé par :
 *   - `../list.tsx` en mode `table`.
 */

import { useMemo, type JSX } from 'react';
import { CancelCircleIcon, CheckmarkCircle02Icon, Tag01Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { PRODUCT_TYPE_SCOPES } from '@/features/marketplace/product-types/scopes';

import { getProductTypeInitialColumnVisibility, useProductTypesColumns } from './columns';
import type { ProductTypesTableProps } from './types';

/** Tailles de page proposées par la pagination locale. */
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

/**
 * Affiche une table avec recherche, facettes, tri et pagination locaux.
 *
 * @param props Lignes globales déjà chargées, état réseau, actions et
 *   préférences d'affichage.
 * @returns Le tableau complet ou son état de chargement/vide partagé.
 */
export function ProductTypesTable({
  data,
  actions,
  hiddenColumns = [],
  className,
  isLoading = false,
  enableRowSelection = false,
  enablePagination = true,
  enableToolbar = true,
  defaultPageSize = 10,
  pageSizeOptions = [...PAGE_SIZE_OPTIONS],
  skeletonRows = 8,
  facetedFilters: customFacetedFilters,
  searchPlaceholder,
  onRowClick,
  ...dataTableProps
}: ProductTypesTableProps): JSX.Element {
  const t = useTranslations('marketplace.productTypes');
  const tableT = useTranslations('marketplace.productTypes.table');
  const columns = useProductTypesColumns(actions);
  const defaultFacetedFilters = useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'scope',
        title: tableT('filters.scope'),
        options: PRODUCT_TYPE_SCOPES.map((scope) => ({
          value: scope,
          label: t(`scopes.${scope}`),
          icon: Tag01Icon,
        })),
      },
      {
        columnId: 'isActive',
        title: tableT('filters.status'),
        singleSelect: true,
        options: [
          {
            value: 'true',
            label: t('status.active'),
            icon: CheckmarkCircle02Icon,
          },
          {
            value: 'false',
            label: t('status.inactive'),
            icon: CancelCircleIcon,
          },
        ],
      },
    ],
    [t, tableT],
  );
  const facetedFilters = customFacetedFilters ?? defaultFacetedFilters;

  return (
    <DataTable
      {...dataTableProps}
      columns={columns}
      data={data}
      className={className}
      emptyTitle={dataTableProps.emptyTitle ?? t('empty.title')}
      emptyDescription={dataTableProps.emptyDescription ?? t('empty.description')}
      isLoading={isLoading}
      skeletonRows={skeletonRows}
      enableRowSelection={enableRowSelection}
      enablePagination={enablePagination}
      enableToolbar={enableToolbar}
      facetedFilters={facetedFilters}
      searchColumn="label"
      searchPlaceholder={searchPlaceholder ?? tableT('searchPlaceholder')}
      defaultPageSize={defaultPageSize}
      pageSizeOptions={pageSizeOptions}
      onRowClick={onRowClick}
      getRowId={(row) => row.code}
      initialColumnVisibility={getProductTypeInitialColumnVisibility(hiddenColumns)}
    />
  );
}

ProductTypesTable.displayName = 'ProductTypesTable';
