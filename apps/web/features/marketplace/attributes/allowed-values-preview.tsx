'use client';

/**
 * Aperçu compact et repliable des valeurs autorisées d'un attribut.
 *
 * Les valeurs sont rendues comme des badges sans index ni tableau clé/valeur;
 * le résumé reste compact dans les cellules et la liste complète est accessible
 * en développant le groupe.
 */

import { ChevronDownIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';

export interface AttributeAllowedValuesPreviewProps {
  /** Valeurs de choix ordonnées telles qu'elles sont enregistrées par l'API. */
  values: readonly string[];
  /** Nom accessible de l'ensemble de valeurs. */
  label: string;
  /** Classes de couleur correspondant au type de valeur. */
  valueClassName?: string;
  /** Nombre de badges visibles avant le groupe repliable. */
  collapsedCount?: number;
  /** Libellé localisé du compteur des valeurs repliées. */
  moreLabel: (count: number) => string;
  /** Classes additionnelles du conteneur. */
  className?: string;
}

/**
 * Présente les choix d'un attribut en badges compacts et extensibles.
 *
 * @param props Valeurs, libellé accessible, styles et limite visible.
 * @returns Un groupe de badges; les valeurs excédentaires sont repliables.
 */
export function AttributeAllowedValuesPreview({
  values,
  label,
  valueClassName,
  collapsedCount = 3,
  moreLabel,
  className,
}: AttributeAllowedValuesPreviewProps) {
  const visibleValues = values.slice(0, collapsedCount);
  const hiddenValues = values.slice(collapsedCount);

  if (hiddenValues.length === 0) {
    return (
      <div aria-label={label} className={cn('flex min-w-0 flex-wrap gap-1', className)}>
        {visibleValues.map((value) => (
          <Badge
            key={value}
            variant="outline"
            className={cn('max-w-36 truncate rounded-full font-normal', valueClassName)}
          >
            {value}
          </Badge>
        ))}
      </div>
    );
  }

  return (
    <details
      aria-label={label}
      className={cn('group min-w-0', className)}
      onClick={(event) => event.stopPropagation()}
    >
      <summary className="flex min-w-0 cursor-pointer list-none flex-wrap items-center gap-1 [&::-webkit-details-marker]:hidden">
        {visibleValues.map((value) => (
          <Badge
            key={value}
            variant="outline"
            className={cn('max-w-36 truncate rounded-full font-normal', valueClassName)}
          >
            {value}
          </Badge>
        ))}
        <Badge variant="secondary" className="shrink-0 rounded-full font-normal">
          {moreLabel(hiddenValues.length)}
        </Badge>
        <HugeiconsIcon
          icon={ChevronDownIcon}
          className="text-muted-foreground size-3.5 transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="mt-2 flex min-w-0 flex-wrap gap-1">
        {hiddenValues.map((value) => (
          <Badge
            key={value}
            variant="outline"
            className={cn('max-w-36 truncate rounded-full font-normal', valueClassName)}
          >
            {value}
          </Badge>
        ))}
      </div>
    </details>
  );
}

AttributeAllowedValuesPreview.displayName = 'AttributeAllowedValuesPreview';
