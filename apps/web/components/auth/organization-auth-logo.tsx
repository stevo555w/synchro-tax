'use client';

/**
 * Rôle : logo d'organisation utilisé dans les écrans d'authentification.
 * Les URLs publiques Supabase sont chargées directement par le navigateur,
 * sans passer par l'optimiseur Next, et retombent sur une icône si le fichier
 * est inaccessible.
 *
 * Variantes :
 *   - form : avatar circulaire de 56 px dans les formulaires auth ;
 *   - panel : marque carrée de 64 px dans le panneau de connexion brandé.
 *
 * Dépend de :
 *   - next/image (dimensions explicites et chargement non optimisé)
 *   - @hugeicons/core-free-icons (Building03Icon de repli)
 *   - @workspace/ui/lib/utils (cn)
 */

import { useState } from 'react';
import Image from 'next/image';
import { Building03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { cn } from '@workspace/ui/lib/utils';

/** Variantes visuelles du logo d'organisation sur les écrans auth. */
export type OrganizationAuthLogoVariant = 'form' | 'panel';

/** Props du logo d'organisation partagé par les formulaires et le panneau auth. */
export interface OrganizationAuthLogoProps {
  /** URL publique de l'image, ou valeur absente pour utiliser l'icône. */
  src?: string | null;
  /** Variante avatar de formulaire ou bloc de marque du panneau. */
  variant?: OrganizationAuthLogoVariant;
  /** Classes ajoutées au conteneur visuel. */
  className?: string;
}

/**
 * Affiche le logo distant d'une organisation avec un fallback local.
 *
 * @param props.src URL publique Supabase de l'image.
 * @param props.variant Taille et traitement visuel du conteneur.
 * @param props.className Classes additionnelles du conteneur.
 * @returns Le logo ou une icône d'organisation si la source manque ou échoue.
 */
export function OrganizationAuthLogo({
  src,
  variant = 'form',
  className,
}: OrganizationAuthLogoProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const dimension = variant === 'panel' ? 64 : 56;
  const imageAvailable = Boolean(src) && failedSrc !== src;
  const isPanel = variant === 'panel';

  return (
    <div
      className={cn(
        isPanel
          ? 'relative isolate flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-white/10 backdrop-blur-sm'
          : 'bg-primary/5 text-primary ring-border relative isolate grid size-14 shrink-0 place-items-center overflow-hidden rounded-full ring-2',
        className,
      )}
    >
      <span
        className="bg-linear-to-br from-primary/20 via-background/20 to-primary/5 pointer-events-none absolute inset-0"
        aria-hidden="true"
      />
      <span
        className="bg-primary/40 pointer-events-none absolute right-1.5 top-1.5 z-20 size-1.5 rounded-full shadow-[0_0_8px_var(--color-primary)]"
        aria-hidden="true"
      />
      <span
        className="bg-primary/25 pointer-events-none absolute bottom-1.5 left-1.5 z-20 size-1 rounded-full"
        aria-hidden="true"
      />
      {imageAvailable ? (
        <Image
          src={src ?? ''}
          alt=""
          fill
          sizes={`${dimension}px`}
          unoptimized
          loading="eager"
          onError={() => setFailedSrc(src ?? null)}
          className="absolute inset-0 z-10 rounded-full object-cover"
        />
      ) : (
        <HugeiconsIcon
          icon={Building03Icon}
          className={cn('relative z-10', isPanel ? 'size-7' : 'size-6')}
          aria-hidden
        />
      )}
    </div>
  );
}

OrganizationAuthLogo.displayName = 'OrganizationAuthLogo';
