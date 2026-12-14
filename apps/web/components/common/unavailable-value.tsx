import type { JSX } from 'react';

import { cn } from '@workspace/ui/lib/utils';

/**
 * Affiche une valeur absente avec le libellé localisé fourni par l’appelant.
 *
 * @param props Libellé de remplacement et classes spécifiques à la cellule.
 * @returns Texte neutre cohérent pour une donnée non renseignée.
 */
export function UnavailableValue({
  label,
  className,
}: {
  label: string;
  className?: string;
}): JSX.Element {
  return <span className={cn('text-muted-foreground/60 text-xs', className)}>{label}</span>;
}
