'use client';

/**
 * Tableau distant des scénarios de test Tax.
 *
 * @module features/tax/rule-test-cases/table/table
 */
import { useMemo } from 'react';
import { File02Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';

import { useTaxRuleTestCaseColumns } from './columns';
import type { TaxRuleTestCasesTableProps } from './types';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];

/**
 * Rend le catalogue en tableau avec recherche/filtres distants et curseurs.
 *
 * @param props Données, références, paramètres de page et actions.
 * @returns Tableau accessible avec état vide, filtres et commandes par ligne.
 */
export function TaxRuleTestCasesTable({
  data,
  query,
  nextCursor,
  rulesById,
  ruleSetsById,
  countries,
  facetedFilters,
  searchValue,
  isLoading = false,
  pageIndex,
  onQueryChange,
  onSearchChange,
  onPageChange,
  onPageSizeChange,
  actions,
}: TaxRuleTestCasesTableProps) {
  const t = useTranslations('admin.tax.ruleTestCases');
  const columns = useTaxRuleTestCaseColumns(rulesById, ruleSetsById, countries, actions);
  const externalFilters = useMemo(
    () => ({
      ruleId: query.ruleId ? [query.ruleId] : [],
      ruleSetId: query.ruleSetId ? [query.ruleSetId] : [],
    }),
    [query.ruleId, query.ruleSetId],
  );
  const pageSize = query.limit ?? 25;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((left, right) => left - right);
  const hasFilters = Boolean(query.q || query.ruleId || query.ruleSetId);

  const handleFiltersChange = (filters: Record<string, string[]>) => {
    onQueryChange({
      ...query,
      cursor: undefined,
      ruleId: filters.ruleId?.[0],
      ruleSetId: filters.ruleSetId?.[0],
    });
  };

  const resetFilters = () => {
    onSearchChange('');
    onQueryChange({
      ...query,
      cursor: undefined,
      q: undefined,
      ruleId: undefined,
      ruleSetId: undefined,
    });
  };

  return (
    <DataTable
      data={data}
      columns={columns}
      emptyTitle={hasFilters ? t('table.emptySearchTitle') : t('table.emptyTitle')}
      emptyDescription={
        hasFilters ? t('table.emptySearchDescription') : t('table.emptyDescription')
      }
      emptyIcon={File02Icon}
      canCreate
      enableRowSelection={false}
      enablePagination
      manualPagination
      paginationMode="cursor"
      pageSizeOptions={pageSizeOptions}
      pageIndex={pageIndex}
      pageSize={pageSize}
      hasNextPage={Boolean(nextCursor)}
      paginationLoading={isLoading}
      pageSizeLabel={t('pagination.limit')}
      pageLabel={t('pagination.page', { current: pageIndex + 1 })}
      onPageChange={onPageChange}
      onPageSizeChange={onPageSizeChange}
      isLoading={isLoading}
      skeletonRows={8}
      searchColumn="name"
      searchPlaceholder={t('table.searchPlaceholder')}
      searchValue={searchValue}
      onSearchChange={onSearchChange}
      disableLocalSearch
      facetedFilters={facetedFilters}
      externalFilters={externalFilters}
      onFiltersChange={handleFiltersChange}
      disableLocalFilters
      onResetFilters={resetFilters}
      onRowClick={(record) => actions.onView(record.id)}
    />
  );
}
