'use client';

/**
 * @module tables/data-table-pagination
 * @description Contrôles de pagination locale TanStack ou pilotée par le serveur.
 */

import {
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { Button } from '@workspace/ui/components/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { useIsMobile } from '@/hooks/use-media-query';
import { cn } from '@workspace/ui/lib/utils';
import type { DataTablePaginationProps } from './types';

/**
 * Affiche le nombre de résultats et les contrôles de pagination. En mode local,
 * l'état est lu et modifié sur l'instance TanStack; en mode distant, il est
 * fourni par les props et modifié par callbacks.
 *
 * @template TData Type des objets de ligne.
 * @param props Instance de table facultative, état distant et callbacks.
 * @returns Les contrôles de pagination adaptés au mode et à la taille d'écran,
 * ou `null` si le mode distant n'a pas de callback de changement de page.
 */
export function DataTablePagination<TData>({
  table,
  paginationMode = 'pages',
  pageSizeOptions = [5, 10, 20, 30, 40, 50],
  pageCount: apiPageCount,
  pageIndex: apiPageIndex = 0,
  pageSize: apiPageSize,
  totalRows: apiTotalRows,
  hasNextPage = false,
  paginationLoading = false,
  pageSizeLabel,
  pageLabel,
  onPageChange,
  onPageSizeChange,
}: DataTablePaginationProps<TData>) {
  const isMobile = useIsMobile();
  const t = useTranslations('tables');
  const isLocal = table !== undefined;
  const pageIndex = isLocal ? table.getState().pagination.pageIndex : apiPageIndex;
  const pageSize = isLocal ? table.getState().pagination.pageSize : (apiPageSize ?? 10);
  const resolvedApiPageCount =
    apiPageCount ?? (apiTotalRows === undefined ? undefined : Math.ceil(apiTotalRows / pageSize));
  const pageCount = Math.max(1, isLocal ? table.getPageCount() : (resolvedApiPageCount ?? 1));
  const totalRows = isLocal ? table.getFilteredRowModel().rows.length : apiTotalRows;
  const canPrevious = pageIndex > 0;
  const canNext = paginationMode === 'cursor' ? hasNextPage : pageIndex < pageCount - 1;

  const handlePageChange = (newIndex: number) => {
    if (newIndex < 0 || (paginationMode !== 'cursor' && newIndex >= pageCount)) return;
    if (isLocal) table.setPageIndex(newIndex);
    else onPageChange?.(newIndex);
  };

  const handlePageSizeChange = (value: string | number | null) => {
    if (value === null) return;
    const size = Number(value);
    if (!Number.isInteger(size) || size <= 0) return;
    if (isLocal) table.setPageSize(size);
    onPageSizeChange?.(size);
  };

  if (!isLocal && !onPageChange) return null;

  if (!isLocal && paginationMode === 'cursor') {
    return (
      <div className="flex flex-wrap items-center justify-end gap-3 border-t px-2 pt-3">
        <label className="text-muted-foreground flex items-center gap-2 text-xs">
          <span>{pageSizeLabel ?? t('rowsPerPage')}</span>
          <Select
            value={`${pageSize}`}
            onValueChange={handlePageSizeChange}
            disabled={paginationLoading}
          >
            <SelectTrigger
              className="h-8! w-16 px-2 text-xs"
              aria-label={pageSizeLabel ?? t('rowsPerPage')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent side="top">
              {pageSizeOptions.map((size) => (
                <SelectItem key={size} value={`${size}`}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <div className="flex items-center gap-2">
          <span className="text-muted-foreground whitespace-nowrap text-sm">
            {pageLabel ?? t('cursorPage', { current: pageIndex + 1 })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => handlePageChange(pageIndex - 1)}
            disabled={paginationLoading || !canPrevious}
            aria-label={t('previousPage')}
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => handlePageChange(pageIndex + 1)}
            disabled={paginationLoading || !canNext}
            aria-label={t('nextPage')}
          >
            <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex flex-col gap-3 px-2 sm:flex-row sm:items-center sm:justify-between',
        isMobile ? 'text-xs' : 'text-sm',
      )}
    >
      {isLocal && (
        <div className="text-muted-foreground flex-1">
          {t('selectionCount', {
            selected: table.getFilteredSelectedRowModel().rows.length,
            total: totalRows ?? 0,
          })}
        </div>
      )}
      {!isLocal && totalRows !== undefined && (
        <div className="text-muted-foreground flex-1">
          {t('resultsCount', { count: totalRows })}
        </div>
      )}

      <div
        className={cn(
          'flex items-center gap-x-6 gap-y-2',
          isMobile ? 'flex-wrap justify-center' : 'lg:space-x-8',
        )}
      >
        {!isMobile && (
          <div className="flex items-center space-x-2">
            <p className="whitespace-nowrap text-sm font-medium">{t('rowsPerPage')}</p>
            <Select value={`${pageSize}`} onValueChange={handlePageSizeChange}>
              <SelectTrigger className="w-17.5 h-8">
                <SelectValue placeholder={pageSize} />
              </SelectTrigger>
              <SelectContent side="top">
                {pageSizeOptions.map((size) => (
                  <SelectItem key={size} value={`${size}`}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="flex items-center justify-center whitespace-nowrap text-sm font-medium">
          {t('pageCount', { current: pageIndex + 1, total: pageCount })}
        </div>

        <div className="flex items-center space-x-1">
          {!isMobile && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8"
              onClick={() => handlePageChange(0)}
              disabled={!canPrevious}
              aria-label={t('firstPage')}
            >
              <HugeiconsIcon icon={ArrowUp01Icon} className="size-4 -rotate-90" aria-hidden />
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => handlePageChange(pageIndex - 1)}
            disabled={!canPrevious}
            aria-label={t('previousPage')}
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => handlePageChange(pageIndex + 1)}
            disabled={!canNext}
            aria-label={t('nextPage')}
          >
            <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
          </Button>

          {!isMobile && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8"
              onClick={() => handlePageChange(pageCount - 1)}
              disabled={!canNext}
              aria-label={t('lastPage')}
            >
              <HugeiconsIcon icon={ArrowDown01Icon} className="size-4 -rotate-90" aria-hidden />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
