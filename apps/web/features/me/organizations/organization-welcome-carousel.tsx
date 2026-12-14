/**
 * Carrousel illustré partagé par le dashboard et l'accueil sans
 * organisation. En onboarding, l'image remplit le hero et reste derrière
 * le contenu de bienvenue ; une surface dégradée la sépare du texte par
 * une diagonale responsive. Les descriptions et les contrôles du
 * carrousel restent superposés à la zone illustrée. Le panneau texte
 * s'efface progressivement sur son bord diagonal.
 *
 * En onboarding, la vitrine de services occupe le panneau de gauche à la
 * place de la frise d'étapes. Le panneau de droite conserve sa description
 * complète et suit les couleurs du thème.
 * La rotation reste continue au survol ; elle se suspend uniquement
 * pendant une interaction clavier, ou si le système réduit les animations.
 */

'use client';

import { useEffect, useState, type FocusEvent, type ReactNode } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useLocale, useTranslations } from 'next-intl';

import {
  BookOpen01Icon,
  CheckmarkCircle02Icon,
  QuoteUpIcon,
  Store01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { cn } from '@workspace/ui/lib/utils';

/** Données d'une capacité produit présentée dans une slide. */
export interface WelcomeSlide {
  /** Segment des clés i18n sous `organizations.onboarding.features`. */
  id: 'fiscal' | 'accounting' | 'marketplace';
  /** Icône thématique utilisée comme repère visuel. */
  icon: IconSvgElement;
  /** Illustration décorative générique, sans identité d'organisation. */
  image: string;
}

/** Capacités réellement décrites par le contenu d'onboarding. */
export const WELCOME_SLIDES: readonly WelcomeSlide[] = [
  {
    id: 'fiscal',
    icon: CheckmarkCircle02Icon,
    image:
      'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=1800&q=85',
  },
  {
    id: 'accounting',
    icon: BookOpen01Icon,
    image:
      'https://images.unsplash.com/photo-1554224154-22dec7ec8818?auto=format&fit=crop&w=1800&q=85',
  },
  {
    id: 'marketplace',
    icon: Store01Icon,
    image:
      'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1800&q=85',
  },
];

/** Durée d'une slide avant de passer à la suivante. */
const SLIDE_DURATION_MS = 6500;

/** Durée du fondu d'entrée et de sortie d'une slide. */
const SLIDE_TRANSITION_SECONDS = 0.45;

/** Options de taille pour la carte photo. */
export interface OrganizationWelcomeCarouselProps {
  /** Format compact du dashboard ou hero pleine hauteur de l'accueil vide. */
  variant?: 'dashboard' | 'onboarding';
  /** Contenu affiché à gauche; reçoit l'état partagé de la vitrine. */
  children?: ReactNode | ((controls: WelcomeCarouselControls) => ReactNode);
  /** Classe complémentaire appliquée au conteneur. */
  className?: string;
}

/** État partagé entre la vitrine et le panneau descriptif. */
export interface WelcomeCarouselControls {
  activeIndex: number;
  setActiveIndex: (index: number) => void;
}

/** Rend un carrousel compact ou le hero illustré de bienvenue. */
export function OrganizationWelcomeCarousel({
  variant = 'dashboard',
  children,
  className,
}: OrganizationWelcomeCarouselProps) {
  const tCarousel = useTranslations('organizations.dashboard.carousel');
  const tFeatures = useTranslations('organizations.onboarding.features');
  const isRtl = useLocale() === 'ar';
  const prefersReducedMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const activeSlide = WELCOME_SLIDES[activeIndex]!;
  const ActiveSlideIcon = activeSlide.icon;
  const transitionDuration = prefersReducedMotion ? 0 : SLIDE_TRANSITION_SECONDS;
  const isOnboarding = variant === 'onboarding';
  const carouselControls = { activeIndex, setActiveIndex };
  const welcomeContent = typeof children === 'function' ? children(carouselControls) : children;

  useEffect(() => {
    if (paused || prefersReducedMotion) return;

    const timer = window.setTimeout(() => {
      setActiveIndex((current) => (current + 1) % WELCOME_SLIDES.length);
    }, SLIDE_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, [activeIndex, paused, prefersReducedMotion]);

  const handleBlur = (event: FocusEvent<HTMLElement>) => {
    const nextTarget = event.relatedTarget;
    if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
      setPaused(false);
    }
  };

  return (
    <section
      aria-label={tCarousel('label')}
      data-slot="organization-welcome-carousel"
      className={cn(
        'border-border/60 bg-sidebar-primary group relative isolate flex flex-col overflow-hidden rounded-2xl border text-white shadow-sm',
        'aspect-4/3 sm:aspect-16/10 lg:aspect-auto lg:min-h-80',
        variant === 'onboarding' &&
          'bg-background text-foreground dark:bg-sidebar-primary h-auto min-h-[calc(100svh-4rem)] min-w-0 flex-none rounded-none border-0 shadow-none dark:text-white',
        variant === 'dashboard' &&
          'lg:border-s-primary/75 lg:border-s-4 lg:[clip-path:polygon(8%_0,100%_0,100%_100%,0_100%)]',
        className,
      )}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={handleBlur}
    >
      <AnimatePresence mode="sync" initial={false}>
        <motion.div
          key={`image-${activeSlide.id}`}
          aria-hidden="true"
          className={cn('absolute inset-0 z-0', variant === 'onboarding' && 'hidden dark:block')}
          initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 1.025 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
          transition={{ duration: transitionDuration, ease: 'easeOut' }}
        >
          <Image
            src={activeSlide.image}
            alt=""
            fill
            unoptimized
            preload={activeIndex === 0}
            sizes="(max-width: 1024px) 100vw, 50vw"
            className="object-cover"
          />
          <div
            className={cn(
              'absolute inset-0',
              variant === 'onboarding'
                ? 'bg-linear-to-l from-slate-950/80 via-slate-950/45 to-slate-950/10'
                : 'bg-linear-to-t from-slate-950/75 via-slate-950/30 to-slate-950/10',
            )}
          />
        </motion.div>
      </AnimatePresence>

      {variant === 'onboarding' && (
        <div
          aria-hidden="true"
          className="bg-linear-to-r from-background via-background/95 pointer-events-none absolute inset-0 z-[1] hidden to-transparent dark:block"
        />
      )}

      {variant === 'onboarding' && children && (
        <div className="relative z-10 flex flex-none px-5 py-8 sm:px-8 sm:py-10 lg:min-h-[calc(100svh-4rem)] lg:items-center lg:px-12">
          <motion.div
            className="w-full"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          >
            {welcomeContent}
          </motion.div>
        </div>
      )}

      <div
        className={cn(
          'min-h-77.5 relative z-10 flex h-full flex-col justify-between p-6 sm:p-8',
          variant === 'onboarding' && 'pointer-events-none absolute inset-0 min-h-full p-0',
        )}
      >
        {variant === 'dashboard' && (
          <div className="flex items-center justify-between gap-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-slate-950/25 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-white backdrop-blur-sm">
              <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-3.5" aria-hidden />
              <span>{tCarousel('eyebrow')}</span>
            </div>
          </div>
        )}

        {!isOnboarding && (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`content-${activeSlide.id}`}
              className={cn('my-8 space-y-4')}
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -8 }}
              transition={{ duration: transitionDuration, ease: 'easeOut' }}
            >
              <HugeiconsIcon icon={QuoteUpIcon} className="size-6 text-white/75" aria-hidden />
              <blockquote
                className={cn(
                  'max-w-xl border-s-2 ps-5 text-sm font-medium leading-relaxed sm:text-base lg:text-lg lg:leading-8',
                  'border-white/70 text-white',
                )}
              >
                {tFeatures(`${activeSlide.id}.description`)}
              </blockquote>
              <div className="flex items-center gap-3">
                <span className="relative size-11 shrink-0 overflow-hidden rounded-full shadow-sm ring-2 ring-white/40">
                  <Image
                    src={activeSlide.image}
                    alt=""
                    fill
                    sizes="44px"
                    className="object-cover"
                  />
                  <span className="absolute inset-0 bg-slate-950/25" />
                  <span className="absolute inset-0 grid place-items-center">
                    <HugeiconsIcon
                      icon={ActiveSlideIcon}
                      className="size-4 text-white drop-shadow"
                      aria-hidden
                    />
                  </span>
                </span>
                <p className="text-sm font-semibold text-white">
                  {tFeatures(`${activeSlide.id}.title`)}
                </p>
              </div>
            </motion.div>
          </AnimatePresence>
        )}

        <div
          className={cn(
            'flex items-center justify-between gap-4',
            variant === 'onboarding' &&
              'inset-e-5 sm:inset-e-8 pointer-events-auto absolute bottom-5 sm:bottom-7 md:hidden',
          )}
        >
          <div
            className="flex items-center gap-2"
            role="tablist"
            aria-label={tCarousel('progressLabel')}
          >
            {WELCOME_SLIDES.map((slide, index) => {
              const isActive = index === activeIndex;
              return (
                <motion.button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={tCarousel('goToSlide', { number: index + 1 })}
                  onClick={() => setActiveIndex(index)}
                  layout
                  whileHover={prefersReducedMotion ? undefined : { scale: isActive ? 1 : 1.3 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                  className={cn(
                    'relative h-1.5 shrink-0 overflow-hidden rounded-full transition-colors',
                    isActive
                      ? 'w-10 bg-white/25 shadow-lg shadow-white/20'
                      : 'size-1.5 bg-white/35 hover:bg-white/70',
                  )}
                >
                  {isActive && !paused && !prefersReducedMotion && (
                    <motion.span
                      key={`progress-${activeIndex}`}
                      className={cn(
                        'absolute inset-0 rounded-full bg-white',
                        isRtl ? 'origin-right' : 'origin-left',
                      )}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: SLIDE_DURATION_MS / 1000, ease: 'linear' }}
                      aria-hidden="true"
                    />
                  )}
                  {isActive && (paused || prefersReducedMotion) && (
                    <span className="absolute inset-0 rounded-full bg-white" aria-hidden="true" />
                  )}
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

OrganizationWelcomeCarousel.displayName = 'OrganizationWelcomeCarousel';
