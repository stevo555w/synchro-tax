import type { ReactNode } from 'react';

import { FieldLegend, FieldSet } from '@workspace/ui/components/field';
import { cn } from '@workspace/ui/lib/utils';

/**
 * Regroupe des métadonnées en lecture seule dans un fieldset titré.
 *
 * @param props Titre accessible du groupe, contenu et classes facultatives.
 * @returns Un fieldset bordé dont le titre est rendu par le composant
 *   `FieldLegend` partagé.
 */
export function DetailFieldSet({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <FieldSet className={cn('min-w-0 rounded-sm border p-4', className)}>
      <FieldLegend className="text-muted-foreground px-1 text-xs font-semibold uppercase tracking-wider">
        {title}
      </FieldLegend>
      {description && <p className="text-muted-foreground text-sm">{description}</p>}
      {children}
    </FieldSet>
  );
}
