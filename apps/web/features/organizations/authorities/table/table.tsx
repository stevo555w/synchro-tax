'use client';

/**
 * Vue tabulaire en lecture seule des administrations liées à une
 * organisation.
 *
 * @module features/organizations/authorities/table/table
 */

import { DataTable } from '@/components/tables/data-table';

import { useOrganizationAuthorityColumns } from './columns';
import type { OrganizationAuthoritiesQuery, OrganizationAuthoritiesTableProps } from './types';

/**
 * Affiche les rattachements administratifs avec les champs de référence
 * retournés par l'API.
 *
 * @param props Données déjà chargées et callback de consultation.
 * @returns Table locale, paginée et non modifiable.
 */
export function OrganizationAuthoritiesTable({
  data,
  isLoading = false,
  onRowClick,
  emptyTitle,
  emptyDescription,
  searchValue = '',
  onSearchChange,
  searchPlaceholder,
  extraActions,
  pageSize = 10,
  onPageSizeChange,
  query,
  nextCursor,
  pageIndex = 0,
  onPageChange,
  onQueryChange,
  facetedFilters = [],
}: OrganizationAuthoritiesTableProps): React.JSX.Element {
  const columns = useOrganizationAuthorityColumns();

  return (
    <DataTable
      columns={columns}
      data={data}
      isLoading={isLoading}
      skeletonRows={8}
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      defaultPageSize={pageSize}
      pageSizeOptions={[10, 25, 50, 100]}
      onPageSizeChange={onPageSizeChange}
      pageIndex={pageIndex}
      pageSize={pageSize}
      hasNextPage={Boolean(nextCursor)}
      onPageChange={onPageChange}
      searchColumn="authority"
      showSearch
      searchPlaceholder={searchPlaceholder}
      searchValue={searchValue}
      onSearchChange={onSearchChange}
      disableLocalSearch
      extraActions={extraActions}
      facetedFilters={facetedFilters}
      externalFilters={{
        status: query?.status ? [query.status] : [],
        kind: query?.kind ? [query.kind] : [],
        isPrimary: query?.isPrimary ? [query.isPrimary] : [],
      }}
      onFiltersChange={(filters) =>
        onQueryChange?.({
          ...query,
          cursor: undefined,
          status: filters.status?.[0] as OrganizationAuthoritiesQuery['status'],
          kind: filters.kind?.[0] as OrganizationAuthoritiesQuery['kind'],
          isPrimary: filters.isPrimary?.[0] as OrganizationAuthoritiesQuery['isPrimary'],
        })
      }
      disableLocalFilters
      onRowClick={onRowClick}
      emptyTitle={emptyTitle}
      emptyDescription={emptyDescription}
    />
  );
}
