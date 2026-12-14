'use client';

import Image from 'next/image';
import type { ReactNode } from 'react';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@workspace/ui/components/dialog';
import { cn } from '@workspace/ui/lib/utils';

export interface ImageLightboxProps {
  /** URL publique de l'image à afficher. */
  src: string | null | undefined;
  /** Description accessible de l'image et titre du dialogue. */
  alt: string;
  /** Aperçu cliquable affiché avant l'ouverture. */
  children: ReactNode;
  /** Classes appliquées au bouton déclencheur. */
  className?: string;
  /** Affiche l'image sur une surface blanche, notamment pour les logos transparents. */
  whiteBackground?: boolean;
}

/**
 * Rend un aperçu d'image ouvrable en grand dans un dialogue accessible.
 *
 * @param props URL, description et aperçu cliquable de l'image.
 * @returns Aperçu interactif et image agrandie dans un dialogue.
 */
export function ImageLightbox({
  src,
  alt,
  children,
  className,
  whiteBackground = false,
}: ImageLightboxProps) {
  if (!src) return <>{children}</>;

  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label={alt}
            className={cn(
              'focus-visible:ring-ring cursor-zoom-in rounded-md outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
              className,
            )}
          />
        }
      >
        {children}
      </DialogTrigger>
      <DialogContent
        className={cn(
          'z-101 fixed inset-0 left-0 top-0 m-0 h-dvh w-screen max-w-none translate-x-0 translate-y-0 gap-0 rounded-none border-0 bg-black p-0 text-white ring-0 sm:max-w-none',
          whiteBackground && 'text-foreground bg-white',
        )}
        overlayClassName="z-[100] bg-black/95"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{alt}</DialogTitle>
        </DialogHeader>
        <div className={cn('relative h-dvh w-screen', whiteBackground && 'bg-white')}>
          <Image src={src} alt={alt} fill unoptimized sizes="100vw" className="object-contain" />
        </div>
      </DialogContent>
    </Dialog>
  );
}
