'use client';

import type { ReactNode } from 'react';

import { Link } from '@/i18n/navigation';
import { setOverlayTarget } from '@/lib/constants/routes';
import { cn } from '@workspace/ui/lib/utils';

/** Propriétés d’un lien vers la fiche d’une ressource liée. */
export interface ReferenceLinkProps {
  /** URL localisée menant à la fiche de détail de la ressource liée. */
  href: string;
  /** Libellé ou valeur de référence affiché dans la cellule. */
  children: ReactNode;
  /** Classes additionnelles appliquées au lien. */
  className?: string;
  /** Texte accessible décrivant la destination du lien. */
  ariaLabel?: string;
  /** Texte affiché au survol du lien. */
  title?: string;
}

/**
 * Présente une référence étrangère comme un lien de détail discret et
 * accessible, sans déclencher le clic de ligne du tableau parent.
 *
 * @param props URL de détail et contenu lisible de la référence.
 * @returns Lien localisé sans soulignement au survol.
 */
export function ReferenceLink({ href, children, className, ariaLabel, title }: ReferenceLinkProps) {
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={ariaLabel}
      title={title}
      className={cn(
        'hover:text-primary no-underline hover:no-underline focus-visible:no-underline',
        className,
      )}
      onClick={(event) => {
        event.stopPropagation();
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }

        const query = new URL(href, window.location.href).searchParams;
        const resource = query.get('ref');
        if (!resource) return;

        const parentId = query.get('overlayParent') ?? undefined;
        const viewId = query.get('view');
        const editId = query.get('edit');
        if (viewId) {
          event.preventDefault();
          setOverlayTarget({ mode: 'foreign-view', resource, id: viewId, parentId });
        } else if (editId) {
          event.preventDefault();
          setOverlayTarget({
            mode: 'foreign-edit',
            resource,
            id: editId,
            parentId,
            formView: query.get('form') ?? undefined,
          });
        } else if (query.has('create')) {
          event.preventDefault();
          setOverlayTarget({
            mode: 'foreign-create',
            resource,
            parentId,
            formView: query.get('form') ?? undefined,
          });
        }
      }}
    >
      {children}
    </Link>
  );
}
