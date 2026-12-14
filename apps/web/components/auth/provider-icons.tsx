'use client';

/**
 * Logos distants des fournisseurs OAuth et méthodes MFA.
 *
 * Les images sont servies par des chemins CDN explicitement autorisés dans
 * `next.config.ts`. Une icône Lucide reste visible si le chargement échoue.
 */

import { useState } from 'react';
import Image from 'next/image';
import { KeyRound, Mail, MessageSquareText, ShieldCheck, UserRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type { MfaFactorResponseDtoKind, OAuthIdentityResponseProvider } from '@workspace/contracts';

const DEVICON_CDN = 'https://cdn.jsdelivr.net/gh/devicons/devicon/icons';
const FONTAWESOME_CDN =
  'https://cdn.jsdelivr.net/npm/@fortawesome/fontawesome-free@6.7.2/svgs/solid';

/** Ordre partagé et stable des fournisseurs OAuth présentés aux utilisateurs. */
export const OAUTH_PROVIDER_ORDER = [
  'google',
  'facebook',
  'apple',
] as const satisfies readonly OAuthIdentityResponseProvider[];

const OAUTH_PROVIDER_IMAGES: Record<
  OAuthIdentityResponseProvider,
  { src: string; className?: string }
> = {
  google: { src: `${DEVICON_CDN}/google/google-original.svg` },
  facebook: { src: `${DEVICON_CDN}/facebook/facebook-original.svg` },
  apple: {
    src: `${DEVICON_CDN}/apple/apple-original.svg`,
    className: 'dark:invert',
  },
};

const MFA_FACTOR_IMAGES: Record<MfaFactorResponseDtoKind, { src: string; fallback: LucideIcon }> = {
  totp: { src: `${FONTAWESOME_CDN}/shield-halved.svg`, fallback: ShieldCheck },
  sms: { src: `${FONTAWESOME_CDN}/mobile-screen-button.svg`, fallback: MessageSquareText },
  email: { src: `${FONTAWESOME_CDN}/envelope.svg`, fallback: Mail },
  webauthn: { src: `${FONTAWESOME_CDN}/key.svg`, fallback: KeyRound },
};

/**
 * Affiche le logo d'un fournisseur OAuth partagé par le formulaire et les
 * pages d'administration.
 *
 * @param props Fournisseur contractuel et taille d'affichage en pixels.
 * @returns Logo CDN décoratif avec icône accessible en solution de repli.
 */
export function OAuthProviderIcon({
  provider,
  size = 20,
}: {
  provider: OAuthIdentityResponseProvider;
  size?: number;
}) {
  const image = OAUTH_PROVIDER_IMAGES[provider];

  return (
    <RemoteAuthMethodImage
      key={image.src}
      src={image.src}
      fallback={UserRound}
      size={size}
      imageClassName={image.className}
    />
  );
}

/**
 * Affiche l'image correspondant au type de facteur MFA, y compris les types
 * réservés dans le contrat API.
 *
 * @param props Type de facteur contractuel et taille d'affichage en pixels.
 * @returns Icône CDN décorative avec pictogramme spécifique en repli.
 */
export function MfaFactorKindIcon({
  kind,
  size = 24,
}: {
  kind: MfaFactorResponseDtoKind;
  size?: number;
}) {
  const image = MFA_FACTOR_IMAGES[kind];

  return (
    <RemoteAuthMethodImage key={image.src} src={image.src} fallback={image.fallback} size={size} />
  );
}

/**
 * Rend une image distante avec un pictogramme de repli sous-jacent.
 *
 * @param props URL distante, pictogramme de repli et dimensions du visuel.
 * @returns Image optimisée par Next.js ou pictogramme si elle ne se charge pas.
 */
function RemoteAuthMethodImage({
  src,
  fallback: Fallback,
  size,
  imageClassName,
}: {
  src: string;
  fallback: LucideIcon;
  size: number;
  imageClassName?: string;
}) {
  const [hasError, setHasError] = useState(false);

  return (
    <span
      className="relative block shrink-0"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      {hasError ? (
        <Fallback className="size-full" strokeWidth={1.75} />
      ) : (
        <Image
          src={src}
          alt=""
          aria-hidden="true"
          width={size}
          height={size}
          loading="lazy"
          className={`size-full object-contain ${imageClassName ?? ''}`}
          onError={() => setHasError(true)}
        />
      )}
    </span>
  );
}
