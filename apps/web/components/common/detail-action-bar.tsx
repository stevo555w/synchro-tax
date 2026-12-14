import type { ReactNode } from 'react';

import { cn } from '@workspace/ui/lib/utils';

/** Barre d’actions persistante et uniforme pour les fiches de détail. */
interface DetailActionBarProps {
  children: ReactNode;
  className?: string;
}

export function DetailActionBar({ children, className }: DetailActionBarProps) {
  return (
    <footer
      className={cn(
        'border-border bg-background sticky bottom-0 isolate z-20 mt-auto flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-1 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4',
        className,
      )}
    >
      {children}
    </footer>
  );
}
