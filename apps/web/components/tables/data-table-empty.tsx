'use client';

/**
 * @module tables/data-table-empty
 * @description État vide contextualisé pour un tableau, avec actions de réinitialisation et de création.
 */

import * as React from 'react';
import { Add01Icon, Cancel01Icon, InboxIcon, Search01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';
import type { DataTableEmptyProps } from './types';

/**
 * Affiche un état vide différent selon la présence de filtres, avec illustration
 * ou icône, et des actions facultatives pour réinitialiser les filtres ou créer
 * un enregistrement.
 *
 * @template TData Type des objets de ligne de la table.
 * @param props Instance TanStack, état des filtres, contenu et actions optionnels.
 * @returns Le panneau d'état vide.
 */
export function DataTableEmpty<TData>({
  table,
  hasFilters = false,
  onCreateNew,
  canCreate = true,
  emptyMessage,
  emptyDescription,
  EmptyIllustration,
  emptyIcon,
  EmptyActionIcon,
  emptyTitle,
  createButtonText,
  resetButtonText,
  className,
  onResetFilters,
}: DataTableEmptyProps<TData>): React.JSX.Element {
  const t = useTranslations('tables');
  const displayIcon = emptyIcon ?? (hasFilters ? Search01Icon : InboxIcon);
  const actionIcon = EmptyActionIcon ?? Add01Icon;
  const title = emptyTitle ?? (hasFilters ? t('noResults') : t('noData'));
  const description =
    emptyDescription ??
    emptyMessage ??
    (hasFilters ? t('noResultsDescription') : t('emptyDescription'));
  const resetFilters = () => {
    if (onResetFilters) {
      onResetFilters();
      return;
    }

    table.resetColumnFilters();
    table.resetGlobalFilter();
  };

  return (
    <div
      className={cn('flex flex-col items-center justify-center px-4 py-12 text-center', className)}
    >
      {EmptyIllustration ? (
        <Image
          src={EmptyIllustration}
          width={80}
          height={80}
          alt=""
          aria-hidden="true"
          unoptimized
          className="mx-auto mb-4 size-20 rounded-md object-contain"
        />
      ) : (
        <div className="bg-primary/10 mb-4 flex size-20 items-center justify-center rounded-full">
          <HugeiconsIcon icon={displayIcon} className="text-primary size-7" aria-hidden="true" />
        </div>
      )}

      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      {description && <p className="text-muted-foreground max-w-xs text-xs">{description}</p>}
      <div className="mt-4 flex gap-2">
        {hasFilters && (
          <Button variant="outline" size="sm" onClick={resetFilters} className="gap-1 text-xs">
            <HugeiconsIcon icon={Cancel01Icon} className="size-3.5" aria-hidden="true" />
            {resetButtonText ?? t('clearFilters')}
          </Button>
        )}
        {canCreate && onCreateNew && (
          <Button size="sm" onClick={onCreateNew} className="gap-1 text-xs">
            <HugeiconsIcon icon={actionIcon} className="size-3.5" aria-hidden="true" />
            {createButtonText ?? t('create')}
          </Button>
        )}
      </div>
    </div>
  );
}
