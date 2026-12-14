'use client';

/**
 * Affiche une image publique résolue avec Next.js Image et conserve une
 * solution de repli accessible lorsque l’URL manque ou échoue.
 */
import Image from 'next/image';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { cn } from '@workspace/ui/lib/utils';

export interface ResolvedLogoProps {
  /** URL HTTPS publique de l’image. */
  src?: string | null;
  /** URL(s) essayée(s) dans l’ordre si l’image principale échoue. */
  fallbackSrcs?: Array<string | null | undefined>;
  /** Description accessible ou chaîne vide pour une décoration pure. */
  alt: string;
  /** Contenu visible si aucune image n’est disponible ou si le chargement échoue. */
  fallback: ReactNode;
  /** Classes de dimension du conteneur ou de hauteur du logo intrinsèque. */
  className?: string;
  /** Ajustement de l’image dans son conteneur. */
  fit?: 'contain' | 'cover';
  /** Affiche l’image à sa largeur naturelle avec une hauteur contrôlée. */
  layout?: 'box' | 'intrinsic';
  /** Classes propres au fallback, notamment pour les logos non circulaires. */
  fallbackClassName?: string;
  /** Classes appliquées à l’image chargée, par exemple `rounded-full`. */
  imageClassName?: string;
  /** Désactive l’optimisation Next.js pour les CDN externes dynamiques. */
  unoptimized?: boolean;
}

/**
 * Rend une image plein conteneur sans avatar ni bordure décorative.
 *
 * @param props URL, texte alternatif, repli, dimensions et ajustement.
 * @returns Image Next.js ou son repli neutre.
 */
export function ResolvedLogo({
  src,
  fallbackSrcs = [],
  alt,
  fallback,
  className,
  fit = 'contain',
  layout = 'box',
  fallbackClassName,
  imageClassName,
  unoptimized = true,
}: ResolvedLogoProps) {
  const [failedSrcs, setFailedSrcs] = useState<string[]>([]);
  const [intrinsicRatio, setIntrinsicRatio] = useState<{ src: string; ratio: number } | null>(null);

  const resolvedSrc = [src, ...fallbackSrcs].find(
    (candidate): candidate is string =>
      candidate !== null &&
      candidate !== undefined &&
      candidate !== '' &&
      !failedSrcs.includes(candidate),
  );
  const ratio = resolvedSrc && intrinsicRatio?.src === resolvedSrc ? intrinsicRatio.ratio : 1;
  const resolvedFallbackClassName =
    fallbackClassName ?? (layout === 'intrinsic' ? 'rounded-sm' : 'rounded-full');

  return (
    <span
      className={cn(
        'relative block shrink-0 overflow-hidden bg-transparent',
        layout === 'intrinsic' && 'inline-flex h-9 w-auto max-w-full items-center justify-center',
        className,
      )}
      style={layout === 'intrinsic' ? { aspectRatio: String(ratio) } : undefined}
      aria-label={!resolvedSrc ? alt : undefined}
    >
      {resolvedSrc ? (
        <Image
          src={resolvedSrc}
          alt={alt}
          fill
          unoptimized={unoptimized}
          sizes="(max-width: 768px) 48px, 64px"
          className={cn(
            imageClassName ?? 'rounded-sm',
            fit === 'cover' ? 'object-cover' : 'object-contain',
          )}
          onLoad={(event) => {
            if (layout !== 'intrinsic' || !resolvedSrc) return;
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth > 0 && naturalHeight > 0) {
              setIntrinsicRatio({ src: resolvedSrc, ratio: naturalWidth / naturalHeight });
            }
          }}
          onError={() => {
            if (!resolvedSrc) return;
            setFailedSrcs((current) =>
              current.includes(resolvedSrc) ? current : [...current, resolvedSrc],
            );
          }}
        />
      ) : (
        <span
          className={cn(
            'bg-primary/10 text-primary flex items-center justify-center',
            layout === 'intrinsic' ? 'aspect-square h-full' : 'size-full',
            resolvedFallbackClassName,
          )}
        >
          {fallback}
        </span>
      )}
    </span>
  );
}
