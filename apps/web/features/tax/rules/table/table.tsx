'use client';

/**
 * Tableau distant des règles fiscales.
 *
 * La recherche et les facettes utilisent uniquement les paramètres reconnus
 * par l’API; les pages sont parcourues avec le curseur opaque du serveur.
 * La création reste dans l’en-tête et dans l’état vide, jamais dans la barre
 * d’outils du tableau.
 *
 * @module features/tax/rules/table/table
 */
import { useMemo } from 'react';
import { BankIcon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';

import { DataTable } from '@/components/tables/data-table';

import { useTaxRuleColumns } from './columns';
import type { TaxRulesTableProps } from './types';

const PAGE_LIMIT_OPTIONS = [10, 25, 50, 100, 200];

/**
 * Rend une page de règles avec filtres distants, états vides et navigation
 * par curseur. L’état de recherche reste contrôlé par la page parente pour
 * être conservé lors du passage en vue cartes.
 *
 * @param props Données OpenAPI, références, filtres et callbacks de navigation.
 * @returns Tableau responsive avec squelettes pendant les lectures distantes.
 */
export function TaxRulesTable({
  data,
  query,
  nextCursor,
  ruleSetsById,
  obligationTypesById,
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
}: TaxRulesTableProps) {
  const t = useTranslations('admin.tax.rules');
  const columns = useTaxRuleColumns(ruleSetsById, obligationTypesById, countries, actions);
  const externalFilters = useMemo(
    () => ({
      ruleSetId: query.ruleSetId ? [query.ruleSetId] : [],
      obligationTypeId: query.obligationTypeId ? [query.obligationTypeId] : [],
    }),
    [query.obligationTypeId, query.ruleSetId],
  );
  const pageSize = query.limit ?? 25;
  const pageSizeOptions = PAGE_LIMIT_OPTIONS.includes(pageSize)
    ? PAGE_LIMIT_OPTIONS
    : [...PAGE_LIMIT_OPTIONS, pageSize].sort((left, right) => left - right);
  const hasFilters = Boolean(query.q || query.ruleSetId || query.obligationTypeId);

  const handleFiltersChange = (filters: Record<string, string[]>) => {
    onQueryChange({
      ...query,
      cursor: undefined,
      ruleSetId: filters.ruleSetId?.[0],
      obligationTypeId: filters.obligationTypeId?.[0],
    });
  };

  const resetFilters = () => {
    onSearchChange('');
    onQueryChange({
      ...query,
      cursor: undefined,
      q: undefined,
      ruleSetId: undefined,
      obligationTypeId: undefined,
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
      emptyIcon={BankIcon}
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
      searchColumn="obligation"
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
