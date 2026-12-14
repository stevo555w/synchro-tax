import type { ReactNode } from 'react';

import { cn } from '@workspace/ui/lib/utils';

/**
 * Présente une propriété dans une liste descriptive (`<dl>`).
 *
 * Une valeur peut être fournie via `value` ou comme enfant, pour prendre en
 * charge les données textuelles et les éléments React (dates, liens, badges).
 */
type DetailFieldContent =
  { value: ReactNode; children?: never } | { value?: never; children: ReactNode };

export type DetailFieldProps = {
  /** Libellé affiché, éventuellement enrichi d'une icône. */
  label: ReactNode;
  /** Affiche les identifiants et codes avec une police monospace. */
  mono?: boolean;
  /** Force la rupture des chaînes sans séparateur, comme les URL. */
  breakAll?: boolean;
  /** Classe additionnelle appliquée à la paire libellé/valeur. */
  className?: string;
} & DetailFieldContent;

/**
 * Affiche un libellé et sa valeur dans une liste descriptive.
 */
export function DetailField({
  label,
  value,
  children,
  mono = false,
  breakAll = false,
  className,
}: DetailFieldProps) {
  return (
    <div
      className={cn(
        'grid min-w-0 grid-cols-1 gap-y-1 md:grid-cols-[minmax(9rem,0.75fr)_minmax(0,2.25fr)] md:items-start md:gap-x-6',
        className,
      )}
    >
      <dt className="text-muted-foreground text-[12px] font-medium uppercase tracking-wider md:col-start-1 md:pt-1">
        {label}
      </dt>
      <dd
        className={cn(
          'min-w-0 text-start text-[15px] font-medium md:col-start-2',
          mono && 'font-mono',
          breakAll ? 'break-all' : 'wrap-break-word',
        )}
        dir="auto"
      >
        {children ?? value}
      </dd>
    </div>
  );
}

/**
 * Titre visuel homogène pour les sections des fiches de détail.
 */
export function DetailSectionTitle({ children }: { children: ReactNode }) {
  return (
    <h3 className="text-muted-foreground text-xs font-semibold uppercase tracking-wider">
      {children}
    </h3>
  );
}
