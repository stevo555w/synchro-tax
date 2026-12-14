'use client';

/**
 * @module tables/data-table-toolbar
 * @description Barre de recherche, filtres, choix de colonnes et actions de tableau.
 */

import {
  Add01Icon,
  Cancel01Icon,
  FilterIcon,
  Search01Icon,
  SlidersHorizontalIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { Input } from '@workspace/ui/components/input';
import { Button } from '@workspace/ui/components/button';
import { Badge } from '@workspace/ui/components/badge';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerFooter,
  DrawerClose,
} from '@workspace/ui/components/drawer';
import { ScrollArea } from '@workspace/ui/components/scroll-area';
import { DataTableFacetedFilter } from './data-table-faceted-filter';
import { DataTableViewOptions } from './data-table-view-options';
import type { DataTableToolbarProps } from './types';
import { useIsMobile } from '@/hooks/use-media-query';
import React from 'react';

/**
 * Rend les contrôles du tableau en version desktop ou mobile. La recherche et
 * les filtres peuvent être gérés par TanStack en local ou pilotés par l'appelant
 * pour interroger une API.
 *
 * @template TData Type des objets de ligne.
 * @param props Table TanStack, options de recherche/filtres et actions.
 * @returns La barre d'outils adaptée à l'appareil.
 */
export function DataTableToolbar<TData>({
  table,
  searchColumn,
  showSearch = true,
  searchPlaceholder,
  facetedFilters = [],
  addButtonText,
  onAddClick,
  extraActions,
  searchValue,
  onSearchChange,
  onSearchKeyDown,
  disableLocalSearch = false,
  externalFilters,
  onFiltersChange,
  disableLocalFilters = false,
  onResetFilters,
}: DataTableToolbarProps<TData>) {
  const t = useTranslations('tables');
  const resolvedSearchPlaceholder = searchPlaceholder ?? t('searchPlaceholder');
  const resolvedAddButtonText = addButtonText ?? t('add');
  const isFiltered = table.getState().columnFilters.length > 0;
  const isMobile = useIsMobile();
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  const resolvedSearchColumn =
    searchColumn ?? table.getAllLeafColumns().find((column) => column.getCanFilter())?.id ?? '';
  const searchColumnObj = resolvedSearchColumn ? table.getColumn(resolvedSearchColumn) : undefined;
  const localSearchValue = (searchColumnObj?.getFilterValue() as string) ?? '';
  const effectiveSearchValue = disableLocalSearch ? (searchValue ?? '') : localSearchValue;

  const externalActiveCount = React.useMemo(() => {
    if (!disableLocalFilters || !externalFilters) return 0;
    return Object.values(externalFilters).filter((arr) => arr.length > 0).length;
  }, [disableLocalFilters, externalFilters]);
  const hasFacetedFilters = facetedFilters.some(
    (filter) => filter.options.length > 0 || filter.isLoading,
  );

  const activeFiltersCount = disableLocalFilters
    ? externalActiveCount
    : table.getState().columnFilters.length;

  const handleSearchChange = (value: string) => {
    if (disableLocalSearch) {
      onSearchChange?.(value);
    } else {
      searchColumnObj?.setFilterValue(value);
    }
  };

  // ── Composants partagés ─────────────────────────────────────────────────

  const SearchInput = (
    <div className="relative w-1/2 min-w-0 flex-1 md:max-w-lg">
      <HugeiconsIcon
        icon={Search01Icon}
        className="text-muted-foreground absolute left-1 top-1/2 size-4 -translate-y-1/2"
        aria-hidden="true"
      />
      <Input
        placeholder={resolvedSearchPlaceholder}
        value={effectiveSearchValue}
        onChange={(e) => handleSearchChange(e.target.value)}
        onKeyDown={(e) => {
          if (disableLocalSearch) {
            onSearchKeyDown?.(e);
          }
        }}
        className="border-input focus-visible:border-primary h-10 w-full rounded-none border-x-0 border-b border-t-0 bg-transparent pl-8 pr-9 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
      />
      {effectiveSearchValue && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('clearSearch')}
          className="absolute right-0 top-1 h-8 w-8 rounded-full"
          onClick={() => handleSearchChange('')}
        >
          <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden="true" />
        </Button>
      )}
    </div>
  );

  const handleFilterChange = (columnId: string, values: string[]) => {
    if (disableLocalFilters) {
      const newFilters = { ...externalFilters, [columnId]: values };
      onFiltersChange?.(newFilters);
    } else {
      const column = table.getColumn(columnId);
      column?.setFilterValue(values.length ? values : undefined);
    }
  };

  const facetedFilterItems = facetedFilters.map((filter) => (
    <DataTableFacetedFilter
      key={filter.columnId}
      column={disableLocalFilters ? undefined : table.getColumn(filter.columnId)}
      title={filter.title}
      options={filter.options}
      singleSelect={filter.singleSelect}
      isLoading={filter.isLoading}
      onFacetChange={
        disableLocalFilters ? (values) => handleFilterChange(filter.columnId, values) : undefined
      }
      selectedValues={disableLocalFilters ? (externalFilters?.[filter.columnId] ?? []) : undefined}
    />
  ));
  const FacetedFilters = <div className="flex flex-wrap gap-2">{facetedFilterItems}</div>;
  const DrawerFacetedFilters = <div className="flex flex-col gap-2">{facetedFilterItems}</div>;

  const resetFilters = () => {
    if (onResetFilters) {
      onResetFilters();
      return;
    }

    if (disableLocalFilters) {
      onFiltersChange?.({});
    } else {
      table.resetColumnFilters();
    }
    if (disableLocalSearch) {
      onSearchChange?.('');
    } else {
      searchColumnObj?.setFilterValue('');
    }
  };

  const hasSearch = effectiveSearchValue.trim().length > 0;
  const ResetButton = (isFiltered ||
    (disableLocalFilters && activeFiltersCount > 0) ||
    (disableLocalSearch && hasSearch)) && (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={resetFilters}
      className="h-9 gap-1.5 text-xs"
    >
      <HugeiconsIcon icon={FilterIcon} className="size-3.5" aria-hidden="true" />
      {t('resetFilters')}
      {activeFiltersCount > 0 && (
        <Badge variant="secondary" className="ml-1 h-5 px-1 text-xs">
          {activeFiltersCount}
        </Badge>
      )}
    </Button>
  );

  const ViewOptions = <DataTableViewOptions table={table} />;
  const FilterOptionsButton = hasFacetedFilters && (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="h-9 shrink-0 gap-1.5"
      onClick={() => setDrawerOpen(true)}
    >
      <HugeiconsIcon
        icon={SlidersHorizontalIcon}
        className="text-primary size-4"
        aria-hidden="true"
      />
      <span>{t('filterOptions')}</span>
      {activeFiltersCount > 0 && (
        <Badge className="bg-primary/10 text-primary h-5 border-0 px-1.5 text-xs">
          {activeFiltersCount}
        </Badge>
      )}
    </Button>
  );

  const AddButton = onAddClick && (
    <Button type="button" size="sm" className="h-9 shrink-0 gap-1.5 shadow-sm" onClick={onAddClick}>
      <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden="true" />
      <span className="max-w-28 truncate">{resolvedAddButtonText}</span>
    </Button>
  );

  // ── Rendu Desktop ────────────────────────────────────────────────────────
  if (!isMobile) {
    return (
      <div className="flex flex-col gap-3">
        {(showSearch || ViewOptions || AddButton) && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            {showSearch && SearchInput}
            <div className="flex flex-wrap items-center gap-2 sm:justify-end">
              {ViewOptions}
              {AddButton}
              {extraActions}
            </div>
          </div>
        )}
        {(hasFacetedFilters || ResetButton) && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {FacetedFilters}
              {ResetButton}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Mobile : boutons déclencheurs + Drawer filtres + Dialog recherche ───

  return (
    <>
      <div className="flex flex-col gap-3">
        {showSearch && <div className="flex w-full items-center gap-2">{SearchInput}</div>}
        <div className="flex w-full items-center gap-2">
          {ViewOptions}
          {FilterOptionsButton}
          {!hasFacetedFilters && ResetButton}
          {!hasFacetedFilters && extraActions}
          {AddButton}
        </div>
      </div>

      {/* Drawer principal pour les filtres (mobile) */}
      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent className="flex max-h-[85vh] flex-col rounded-t-3xl">
          <DrawerHeader className="shrink-0 pb-4 text-left">
            <DrawerTitle className="flex items-center gap-2 text-lg">
              <HugeiconsIcon
                icon={SlidersHorizontalIcon}
                className="text-primary size-5"
                aria-hidden="true"
              />
              {t('filterOptions')}
            </DrawerTitle>
          </DrawerHeader>

          <ScrollArea className="flex-1 overflow-y-auto px-6 pb-6">
            <div className="space-y-6">
              {hasFacetedFilters && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
                      {t('filterOptions')}
                    </p>
                    {ResetButton}
                  </div>
                  {DrawerFacetedFilters}
                </section>
              )}
            </div>
          </ScrollArea>

          <DrawerFooter className="border-border/40 border-t pt-4">
            <DrawerClose
              render={
                <Button type="button" className="h-11 w-full rounded-md">
                  {t('close')}
                </Button>
              }
            />
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
    </>
  );
}
