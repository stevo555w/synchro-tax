/**
 * Tableau local paginé des définitions d'attributs de tous les domaines.
 *
 * La page charge les lignes et possède les mutations. Ce composant fournit la
 * recherche locale sur le nom et le code, les facettes contrôlées du domaine
 * et du type de valeur, le tri, la pagination et les actions déléguées.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`AttributeDefinitionResponse`);
 *   - `@/components/tables/data-table` et ses filtres à facettes;
 *   - `./columns` pour les cellules et actions de ligne;
 *   - `marketplace.attributes` et `marketplace.productTypes` pour les libellés.
 *
 * Utilisé par :
 *   - `../list.tsx` en vue tableau uniquement.
 */

'use client';

import { useMemo, type JSX } from 'react';
import { Tag01Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import type { AttributeDefinitionResponse, ProductTypeResponseScope } from '@workspace/contracts';

import { DataTable } from '@/components/tables/data-table';
import type { FacetedFilterConfig } from '@/components/tables/types';
import { PRODUCT_TYPE_SCOPES } from '@/features/marketplace/product-types/scopes';

import {
  ATTRIBUTE_SCOPE_PRESENTATION,
  ATTRIBUTE_VALUE_TYPES,
  ATTRIBUTE_VALUE_TYPE_PRESENTATION,
  isProductTypeScope,
} from '../presentation';
import {
  getAttributeDefinitionInitialColumnVisibility,
  useAttributeDefinitionColumns,
} from './columns';
import type { AttributeDefinitionsTableProps } from './types';

/** Tailles proposées par la pagination locale du catalogue. */
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;

/**
 * Affiche le catalogue tabulaire avec filtres, tri, pagination et actions.
 *
 * @param props Lignes, facettes contrôlées et callbacks métier.
 * @returns Le tableau complet ou son état de chargement/vide partagé.
 */
export function AttributeDefinitionsTable({
  data,
  actions,
  selectedScope,
  onScopeChange,
  selectedValueType,
  onValueTypeChange,
  isLoading = false,
  isMutating = false,
  hiddenColumns = [],
  className,
  enablePagination = true,
  enableToolbar = true,
  defaultPageSize = 10,
  pageSizeOptions = [...PAGE_SIZE_OPTIONS],
  skeletonRows = 8,
  onRowClick,
  searchPlaceholder,
  ...dataTableProps
}: AttributeDefinitionsTableProps): JSX.Element {
  const productTypeT = useTranslations('marketplace.productTypes');
  const tableT = useTranslations('marketplace.attributes.table');
  const attributeT = useTranslations('marketplace.attributes');
  const columns = useAttributeDefinitionColumns(actions, isMutating);
  const scopeCounts = useMemo(() => {
    const counts = new Map<ProductTypeResponseScope, number>(
      PRODUCT_TYPE_SCOPES.map((scope) => [scope, 0] as const),
    );
    for (const definition of data) {
      counts.set(definition.productTypeScope, (counts.get(definition.productTypeScope) ?? 0) + 1);
    }
    return counts;
  }, [data]);
  const valueTypeCounts = useMemo(() => {
    const counts = new Map<AttributeDefinitionResponse['valueType'], number>(
      ATTRIBUTE_VALUE_TYPES.map((valueType) => [valueType, 0] as const),
    );
    for (const definition of data) {
      counts.set(definition.valueType, (counts.get(definition.valueType) ?? 0) + 1);
    }
    return counts;
  }, [data]);
  const tableData = data.filter(
    (definition) =>
      (!selectedScope || definition.productTypeScope === selectedScope) &&
      (!selectedValueType || definition.valueType === selectedValueType),
  );
  const facetedFilters = useMemo<FacetedFilterConfig[]>(
    () => [
      {
        columnId: 'productTypeScope',
        title: tableT('filters.scope'),
        singleSelect: true,
        options: PRODUCT_TYPE_SCOPES.map((scope) => ({
          value: scope,
          label: `${productTypeT(`scopes.${scope}`)} (${scopeCounts.get(scope) ?? 0})`,
          icon: ATTRIBUTE_SCOPE_PRESENTATION[scope].icon,
          badgeClassName: ATTRIBUTE_SCOPE_PRESENTATION[scope].badgeClassName,
        })),
      },
      {
        columnId: 'valueType',
        title: tableT('filters.valueType'),
        singleSelect: true,
        options: ATTRIBUTE_VALUE_TYPES.map((valueType) => ({
          value: valueType,
          label: `${attributeT(`valueTypes.${valueType}`)} (${valueTypeCounts.get(valueType) ?? 0})`,
          icon: ATTRIBUTE_VALUE_TYPE_PRESENTATION[valueType].icon,
          badgeClassName: ATTRIBUTE_VALUE_TYPE_PRESENTATION[valueType].badgeClassName,
        })),
      },
    ],
    [attributeT, productTypeT, scopeCounts, tableT, valueTypeCounts],
  );
  const externalFilters = useMemo(
    () => ({
      productTypeScope: selectedScope ? [selectedScope] : [],
      valueType: selectedValueType ? [selectedValueType] : [],
    }),
    [selectedScope, selectedValueType],
  );

  return (
    <DataTable
      {...dataTableProps}
      columns={columns}
      data={tableData}
      className={className}
      emptyIcon={Tag01Icon}
      emptyTitle={tableT('emptyTitle')}
      emptyDescription={tableT('emptyDescription')}
      isLoading={isLoading}
      skeletonRows={skeletonRows}
      enableRowSelection={false}
      enablePagination={enablePagination}
      enableToolbar={enableToolbar}
      facetedFilters={facetedFilters}
      externalFilters={externalFilters}
      disableLocalFilters
      onFiltersChange={(filters) => {
        const scope = filters.productTypeScope?.[0];
        onScopeChange(isProductTypeScope(scope) ? scope : null);
        const valueType = ATTRIBUTE_VALUE_TYPES.find(
          (candidate) => candidate === filters.valueType?.[0],
        );
        onValueTypeChange(valueType ?? null);
      }}
      searchColumn="name"
      searchPlaceholder={searchPlaceholder ?? tableT('searchPlaceholder')}
      defaultPageSize={defaultPageSize}
      pageSizeOptions={pageSizeOptions}
      onRowClick={onRowClick}
      getRowId={(row) => row.id}
      initialColumnVisibility={getAttributeDefinitionInitialColumnVisibility(hiddenColumns)}
    />
  );
}

AttributeDefinitionsTable.displayName = 'AttributeDefinitionsTable';
