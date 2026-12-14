/**
 * Rôle : **Panneau droit du split auth** — 2 modes de rendu :
 *
 *   1. **Mode `organization`** (pages `/login/<slug>`) — panel
 *      statique org-branded. Image de fond (loginBackgroundUrl >
 *      coverUrl > gradient), overlay sombre, logo org, identité,
 *      secteur, localisation et texte hero. **AUCUN témoignage** — c'est un
 *      espace identitaire, pas du marketing.
 *
 *   2. **Mode testimonials** (pages `/login`, `/register`, etc.) —
 *      carousel de 3 témoignages avec avatars, notes 5 étoiles,
 *      transitions framer-motion, dots animés avec progression
 *      linéaire (fill 0→100%) et compteur `01 / 03`.
 *
 * ⚠️ **Tous les textes sur l'image sont `text-white`** — PAS
 *    `text-primary-foreground`. En dark mode, `--primary-foreground`
 *    devient la couleur primary (cobalt) → invisible sur le
 *    gradient `black/85`. Le fond étant TOUJOURS sombre (image +
 *    overlay), le texte doit être blanc quel que soit le thème.
 *    Toutes les variantes d'opacité (`text-white/90`, `/70`, `/60`)
 *    suivent la même règle.
 *
 * ⚠️ **Avatars photos + fallback initiales** — chaque témoignage
 *    porte un `avatarUrl` (pravatar déterministe via `?u=`) avec
 *    fallback sur les initiales (gradient glassmorphique) si
 *    l'image échoue. Le ring `ring-2 ring-white/20` unifie le
 *    rendu photo / initiales.
 *
 * ⚠️ **Note 5 étoiles (unicode `★`)** — les hugeicons n'exposent
 *    pas de variante "filled" fiable via className (`StarIcon` est
 *    outline-only). Utilisation de `'★'.repeat(rating)` +
 *    `'★'.repeat(5-rating)` en `text-white/20` pour les vides.
 *    Rendu cohérent sur tous les OS, accessible via `aria-label`.
 *
 * ⚠️ **Dots — progression intéressante** :
 *      - inactif : `w-1.5 h-1.5 bg-white/30 hover:bg-white/60` +
 *        `whileHover={{ scale: 1.3 }}` ;
 *      - actif : `w-10 h-1.5 bg-white/25 shadow-lg shadow-white/20`
 *        (glow subtil) + fill intérieur `bg-white origin-left`
 *        animé `scaleX(0→1)` sur la durée du slide (6s linear) ;
 *      - `whileTap={{ scale: 0.9 }}` pour feedback de clic ;
 *      - `transition={{ type: 'spring', stiffness: 300, damping: 30 }}`
 *        sur le `layout` (largeur fluide) ;
 *      - pause hover → fill reste à 100% (blanc plein).
 *
 * ⚠️ **Compteur `01 / 03`** — affiché à droite des dots, en
 *    `font-mono text-[10px] text-white/50 tracking-wider`. Donne
 *    un repère de progression textuel, complémentaire aux dots.
 *
 * ⚠️ **Pause hover** — `onMouseEnter` → `paused=true`, le timer
 *    se nettoie et le fill reste à 100%. Reprise au `mouseleave`.
 *    Aucun bouton pause explicite (V1).
 *
 * ⚠️ **Click dot → slide direct** — `setCurrentSlide(i)`. Le
 *    `useEffect([currentSlide, ...])` reset le timer via cleanup.
 *
 * ⚠️ **AnimatePresence `mode="wait"`** — slide sortant complètement
 *    démonté avant le nouveau. Fade + slide vertical léger
 *    (`y: 20 → 0`). Évite le chevauchement sur les images.
 *
 * ⚠️ **Logo / image org — fallback robuste** :
 *      - fond : `loginBackgroundUrl` → `coverUrl` → gradient navy ;
 *      - logo : `logoUrl` → icône `Building03Icon` sur glass.
 *    Aucune image cassée visible.
 *
 * ⚠️ **Profil organisationnel** — le panneau affiche les noms
 *    commerciaux/légaux, le secteur et la ville avec le nom du pays
 *    localisé. Le code pays reste réservé aux champs techniques.
 *
 * Dépend de :
 *   - `react` (`useState`, `useEffect`)
 *   - `framer-motion` (`motion`, `AnimatePresence`)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`Building03Icon`,
 *     `GlobalIcon`, `QuoteUpIcon`, `Shield01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/auth/organization-auth-logo` (logo org)
 *
 * Utilisé par :
 *   - `components/auth/auth-split-layout.tsx` (colonne droite
 *     2/3, uniquement si `showCarousel !== false`)
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLocale, useTranslations } from 'next-intl';

import { GlobalIcon, QuoteUpIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { PublicOrganizationLookup } from '@workspace/contracts';
import { cn } from '@workspace/ui/lib/utils';
import Image from 'next/image';
import { OrganizationAuthLogo } from '@/components/auth/organization-auth-logo';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<AuthTestimonialCarousel>`.
 */
export interface AuthTestimonialCarouselProps {
  /**
   * Organisation cible — si fourni, mode **org-branded** (panel
   * statique avec logo + hero + country). Si absent, mode
   * **testimonials** (carousel 3 slides).
   */
  organization?: PublicOrganizationLookup;

  /** Classe CSS additionnelle sur le conteneur racine. */
  className?: string;
}

/**
 * Slide de témoignage (mode testimonials).
 */
interface TestimonialSlide {
  /** URL de l'image de fond (Unsplash, libre d'usage). */
  image: string;
  /** Texte de la citation. */
  quote: string;
  /** Nom de l'auteur. */
  author: string;
  /** Fonction / rôle (court). */
  role: string;
  /** Entreprise / organisation. */
  company: string;
  /** Initiales (2 chars) — fallback si pas d'avatar. */
  initials: string;
  /** URL de l'avatar (optionnel — fallback initiales). */
  avatarUrl?: string;
  /** Note sur 5 (étoiles pleines). */
  rating: number;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Durée d'un slide (ms) — 6 secondes (lecture confortable).
 */
const SLIDE_DURATION_MS = 6000;

/** Délai avant de passer à la source image suivante si le chargement bloque. */
const ORGANIZATION_BACKGROUND_TIMEOUT_MS = 8000;

/**
 * Témoignages par défaut — repris du landing collègue. Avatars
 * pravatar déterministes via `?u=` (même photo à chaque rendu).
 */
const DEFAULT_TESTIMONIALS: [TestimonialSlide, TestimonialSlide, TestimonialSlide] = [
  {
    image: 'https://images.unsplash.com/photo-1552664730-d307ca884978?w=1600&q=80',
    quote:
      'La fin des retards de déclaration et une visibilité parfaite sur nos quitus fiscaux. Notre direction financière pilote désormais les déclarations de quatre filiales depuis un seul tableau de bord.',
    author: 'Jean-Paul Mbarga',
    role: 'Directeur Administratif et Financier',
    company: 'Société Forestière du Cameroun SA',
    initials: 'JM',
    avatarUrl: 'https://i.pravatar.cc/200?u=jean-paul-mbarga',
    rating: 5,
  },
  {
    image: 'https://images.unsplash.com/photo-1600880292203-757bb62b4baf?w=1600&q=80',
    quote:
      'Le télépaiement direct BEAC nous a fait économiser des heures de démarches. La génération de l’Attestation de Non-Redevance en ligne est un vrai atout.',
    author: 'Sophie Ebanda',
    role: 'Directrice Générale',
    company: 'Douala Logistique Express',
    initials: 'SE',
    avatarUrl: 'https://i.pravatar.cc/200?u=sophie-ebanda',
    rating: 5,
  },
  {
    image: 'https://images.unsplash.com/photo-1521791136064-7986c2920216?w=1600&q=80',
    quote:
      'La facturation normalisée avec QR code SIF et le raccordement avec NovaBooks sont devenus indispensables pour notre PME.',
    author: 'Ibrahim Bello',
    role: 'Fondateur',
    company: 'Bâtisseurs Réunis SARL',
    initials: 'IB',
    avatarUrl: 'https://i.pravatar.cc/200?u=ibrahim-bello',
    rating: 5,
  },
];

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Panneau droit du split auth — org hero OU testimonials.
 *
 * @example Mode testimonials (login générique)
 *   ```tsx
 *   <AuthTestimonialCarousel />
 *   ```
 *
 * @example Mode org-branded (login/<slug>) — PAS de témoignages
 *   ```tsx
 *   <AuthTestimonialCarousel organization={orgLookup} />
 *   ```
 */
export function AuthTestimonialCarousel({ organization, className }: AuthTestimonialCarouselProps) {
  const t = useTranslations('auth.split');

  // ════════════════════════════════════════════════════════════════════
  // MODE ORG — panel statique branded (AUCUN témoignage)
  // ════════════════════════════════════════════════════════════════════
  if (organization) {
    return (
      <OrganizationAuthPanel
        key={organization.slug}
        organization={organization}
        className={className}
      />
    );
  }

  // ════════════════════════════════════════════════════════════════════
  // MODE TESTIMONIALS — carousel 3 slides
  // ════════════════════════════════════════════════════════════════════
  return (
    <TestimonialCarousel
      slides={[
        {
          ...DEFAULT_TESTIMONIALS[0],
          quote: t('testimonials.first.quote'),
          role: t('testimonials.first.role'),
        },
        {
          ...DEFAULT_TESTIMONIALS[1],
          quote: t('testimonials.second.quote'),
          role: t('testimonials.second.role'),
        },
        {
          ...DEFAULT_TESTIMONIALS[2],
          quote: t('testimonials.third.quote'),
          role: t('testimonials.third.role'),
        },
      ]}
      className={className}
    />
  );
}

AuthTestimonialCarousel.displayName = 'AuthTestimonialCarousel';

/**
 * Affiche le branding public d'une organisation avec plusieurs solutions
 * de repli pour les images distantes.
 *
 * Les images Supabase sont chargées directement par le navigateur
 * (optimisation Next désactivée) afin d'éviter les délais de l'optimiseur
 * serveur. Le fond tente d'abord l'image de connexion, puis la couverture,
 * et conserve le dégradé si aucune ne peut être chargée.
 *
 * @param props.organization Données publiques de l'organisation.
 * @param props.className Classe complémentaire du panneau.
 * @returns Le panneau de connexion brandé et son contenu accessible.
 */
function OrganizationAuthPanel({
  organization,
  className,
}: {
  organization: PublicOrganizationLookup;
  className?: string;
}) {
  const locale = useLocale();
  const identityT = useTranslations('auth.organizationIdentity');
  const [failedBackgroundUrls, setFailedBackgroundUrls] = useState<Set<string>>(() => new Set());
  const [loadedBackgroundUrl, setLoadedBackgroundUrl] = useState<string | null>(null);
  const backgroundCandidates = [
    ...new Set(
      [organization.loginBackgroundUrl, organization.coverUrl].filter(
        (url): url is string => typeof url === 'string' && url.length > 0,
      ),
    ),
  ];
  const backgroundUrl = backgroundCandidates.find(
    (candidate) => !failedBackgroundUrls.has(candidate),
  );
  const countryName =
    locale === 'en' || locale === 'sg' ? organization.countryNameEn : organization.countryNameFr;
  const location = [organization.city, countryName].filter(Boolean).join(', ');
  const displayName = organization.tradeName || organization.displayName;
  const legalName =
    organization.legalName && organization.legalName !== displayName
      ? organization.legalName
      : null;
  useEffect(() => {
    if (!backgroundUrl || loadedBackgroundUrl === backgroundUrl) return;

    const timeoutId = window.setTimeout(() => {
      setFailedBackgroundUrls((current) => new Set(current).add(backgroundUrl));
    }, ORGANIZATION_BACKGROUND_TIMEOUT_MS);

    return () => window.clearTimeout(timeoutId);
  }, [backgroundUrl, loadedBackgroundUrl]);

  return (
    <div className={cn('relative h-full overflow-hidden', className)} data-slot="auth-org-panel">
      {/* Le dégradé reste visible pendant le chargement et si les deux images échouent. */}
      <div
        className="from-sidebar-primary via-sidebar-primary/95 to-primary/40 bg-linear-to-br absolute inset-0 z-0"
        aria-hidden
      />

      {backgroundUrl ? (
        <Image
          src={backgroundUrl}
          alt=""
          fill
          unoptimized
          loading="eager"
          sizes="(max-width: 1024px) 100vw, 67vw"
          className="absolute inset-0 z-10 size-full object-cover"
          onLoad={() => setLoadedBackgroundUrl(backgroundUrl)}
          onError={() => setFailedBackgroundUrls((current) => new Set(current).add(backgroundUrl))}
          aria-hidden
        />
      ) : null}

      {/* Overlay allégé : le fond reste visible tout en gardant le texte lisible. */}
      <div
        className="bg-linear-to-t absolute inset-0 z-20 from-black/75 via-black/30 to-black/10"
        aria-hidden
      />

      <div className="relative z-30 flex h-full flex-col justify-between p-8 text-white lg:p-12">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider backdrop-blur-sm">
            <HugeiconsIcon icon={GlobalIcon} className="size-3.5" aria-hidden />
            <span>{[location].filter(Boolean).join(' · ') || displayName}</span>
          </div>
        </div>

        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <OrganizationAuthLogo src={organization.logoUrl} variant="panel" />
            <div className="min-w-0">
              <h2 className="text-3xl font-bold leading-tight tracking-tight text-white lg:text-4xl">
                {displayName}
              </h2>
              {legalName ? (
                <p className="mt-1 text-sm text-white/70">
                  {identityT('legalName')}: {legalName}
                </p>
              ) : null}
            </div>
          </div>

          {organization.loginHeroText ? (
            <p className="max-w-md text-sm leading-6 text-white/90 lg:text-base lg:leading-7">
              {organization.loginHeroText}
            </p>
          ) : null}

          {organization.sector || location ? (
            <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/20 pt-4 text-xs text-white/80">
              {organization.sector ? (
                <p>
                  {identityT('sector')}: {organization.sector}
                </p>
              ) : null}
              {location ? (
                <p>
                  {identityT('location')}: {location}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INTERNE — Carousel
// ════════════════════════════════════════════════════════════════════════════

/**
 * Carousel interne — animations + dots progressifs + avatars + rating.
 *
 * @internal
 */
function TestimonialCarousel({
  slides,
  className,
}: {
  slides: TestimonialSlide[];
  className?: string;
}) {
  const t = useTranslations('auth.split');
  const [currentSlide, setCurrentSlide] = useState(0);
  const [paused, setPaused] = useState(false);

  // ── Auto-advance ───────────────────────────────────────────────────
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => {
      setCurrentSlide((s) => (s + 1) % slides.length);
    }, SLIDE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [currentSlide, paused, slides.length]);

  const slide = slides[currentSlide]!;

  return (
    <div
      className={cn('relative h-full overflow-hidden', className)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role="region"
      aria-label={t('testimonialsLabel')}
      data-slot="auth-testimonial-carousel"
    >
      {/* ═══ Background image (AnimatePresence) ═══════════════════════ */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`image-${currentSlide}`}
          initial={{ opacity: 0, scale: 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.98 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
          className="absolute inset-0"
        >
          <Image
            src={slide.image}
            alt=""
            fill
            unoptimized
            preload={currentSlide === 0}
            sizes="(max-width: 1024px) 100vw, 67vw"
            className="bg-sidebar-primary absolute inset-0 size-full object-cover"
            aria-hidden
          />
        </motion.div>
      </AnimatePresence>

      {/* ═══ Overlay gradient ══════════════════════════════════════════ */}
      <div
        className="bg-linear-to-t absolute inset-0 from-black/90 via-black/55 to-black/25"
        aria-hidden
      />

      {/* ═══ Contenu (citation + auteur + dots) ════════════════════════ */}
      <div className="relative flex h-full flex-col justify-between p-8 text-white lg:p-12">
        {/* Top — eyebrow */}
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider backdrop-blur-sm">
            <HugeiconsIcon icon={QuoteUpIcon} className="size-3.5" aria-hidden />
            <span>{t('testimonialsEyebrow')}</span>
          </div>
        </div>

        {/* Bottom — citation + auteur + dots */}
        <div className="space-y-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={`content-${currentSlide}`}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              transition={{ duration: 0.4, ease: 'easeOut' }}
              className="space-y-6"
            >
              {/* Citation */}
              <blockquote className="max-w-2xl text-lg font-medium leading-relaxed lg:text-2xl lg:leading-snug">
                <span className="mr-1 text-3xl leading-none text-white/50">“</span>
                {slide.quote}
                <span className="ml-1 text-3xl leading-none text-white/50">”</span>
              </blockquote>

              {/* Auteur — avatar + nom + rating + role·company */}
              <div className="flex items-center gap-3">
                <PersonAvatar slide={slide} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-white">{slide.author}</p>
                    <Stars rating={slide.rating} />
                  </div>
                  <p className="mt-0.5 truncate text-xs text-white/70">
                    {slide.role} · {slide.company}
                  </p>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* ═══ Dots + compteur ═══════════════════════════════════════ */}
          <div className="flex items-center justify-between gap-4">
            <div
              className="flex items-center gap-2"
              role="tablist"
              aria-label={
                t.has('testimonialsLabel') ? t('testimonialsLabel') : 'Témoignages clients'
              }
            >
              {slides.map((s, i) => {
                const isActive = i === currentSlide;
                return (
                  <motion.button
                    key={s.author}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Témoignage ${i + 1} sur ${slides.length} : ${s.author}`}
                    onClick={() => setCurrentSlide(i)}
                    layout
                    whileHover={{ scale: isActive ? 1 : 1.3 }}
                    whileTap={{ scale: 0.9 }}
                    style={{ width: isActive ? 40 : 6 }}
                    transition={{
                      type: 'spring',
                      stiffness: 300,
                      damping: 30,
                    }}
                    className={cn(
                      'relative h-1.5 shrink-0 overflow-hidden rounded-full transition-colors',
                      isActive
                        ? 'bg-white/25 shadow-lg shadow-white/20'
                        : 'bg-white/30 hover:bg-white/60',
                    )}
                  >
                    {isActive && !paused && (
                      <motion.span
                        key={`progress-${currentSlide}`}
                        className="absolute inset-0 origin-left rounded-full bg-white"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: SLIDE_DURATION_MS / 1000,
                          ease: 'linear',
                        }}
                        aria-hidden
                      />
                    )}
                    {isActive && paused && (
                      <span className="absolute inset-0 rounded-full bg-white" aria-hidden />
                    )}
                  </motion.button>
                );
              })}
            </div>

            {/* Compteur 01 / 03 */}
            <span className="font-mono text-[10px] tracking-wider text-white/50">
              {String(currentSlide + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INTERNE — PersonAvatar (photo + fallback initiales)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Avatar du témoignage — photo si `avatarUrl` chargeable, initiales
 * gradient sinon.
 *
 * @internal
 */
function PersonAvatar({ slide }: { slide: TestimonialSlide }) {
  const [failed, setFailed] = useState(false);

  return (
    <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-full ring-2 ring-white/20">
      {slide.avatarUrl && !failed ? (
        <Image
          src={slide.avatarUrl}
          alt={slide.author}
          onError={() => setFailed(true)}
          className="size-full object-cover"
          width={48}
          height={48}
          sizes="48px"
          loading="lazy"
          unoptimized
        />
      ) : (
        <div className="bg-linear-to-br flex size-full items-center justify-center from-white/30 to-white/10 text-xs font-bold text-white backdrop-blur-sm">
          {slide.initials}
        </div>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INTERNE — Stars (note 5 étoiles)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Note 5 étoiles — unicode `★` (amber) + étoiles vides (white/20).
 *
 * ⚠️ **Unicode plutôt que hugeicons** — `StarIcon` de hugeicons est
 *    outline-only (impossible à remplir via className de manière
 *    fiable). `'★'` rend cohérent sur tous les OS.
 *
 * @internal
 */
function Stars({ rating }: { rating: number }) {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  const empty = 5 - filled;

  return (
    <span
      className="inline-flex items-center text-[10px] tracking-widest"
      aria-label={`${filled} sur 5`}
    >
      <span className="text-amber-400">{'★'.repeat(filled)}</span>
      {empty > 0 && <span className="text-white/20">{'★'.repeat(empty)}</span>}
    </span>
  );
}
