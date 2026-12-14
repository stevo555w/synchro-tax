/**
 * Accueil affiché à l'utilisateur sans organisation : une vitrine animée
 * des services et une présentation du parcours précèdent la création.
 */

'use client';

import Image from 'next/image';
import { motion, useReducedMotion } from 'framer-motion';
import { useLocale, useTranslations } from 'next-intl';

import { ArrowRight01Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import {
  OrganizationWelcomeCarousel,
  WELCOME_SLIDES,
  type WelcomeCarouselControls,
} from '@/features/me/organizations/organization-welcome-carousel';
import { Link } from '@/i18n/navigation';
import { dashboardPaths } from '@/lib/constants/routes';
import { buttonVariants } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

function getRelativeSlidePosition(index: number, activeIndex: number): -1 | 0 | 1 {
  const offset = (index - activeIndex + WELCOME_SLIDES.length) % WELCOME_SLIDES.length;
  return offset === 0 ? 0 : offset === 1 ? 1 : -1;
}

/** Rend la vitrine de bienvenue et ses services navigables. */
function WelcomeContent({ activeIndex, setActiveIndex }: WelcomeCarouselControls) {
  const t = useTranslations('organizations.onboarding');
  const tCarousel = useTranslations('organizations.dashboard.carousel');
  const tFeatures = useTranslations('organizations.onboarding.features');
  const tOrganizations = useTranslations('organizations');
  const isRtl = useLocale() === 'ar';
  const prefersReducedMotion = useReducedMotion();
  const activeSlide = WELCOME_SLIDES[activeIndex]!;

  return (
    <section
      aria-labelledby="organization-onboarding-title"
      className="relative z-10 w-full py-3 lg:py-8"
    >
      <header className="max-w-3xl lg:w-[58%]">
        <p className="text-primary text-[10px] font-semibold uppercase tracking-[0.18em] sm:text-[11px]">
          {t('eyebrow')}
        </p>
        <h1
          id="organization-onboarding-title"
          className="mt-3 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl"
        >
          {t('emptyTitle')}
        </h1>
        <p className="text-muted-foreground mt-4 max-w-2xl text-sm leading-6 sm:text-base">
          {t('emptyDescription')}
        </p>
        <Link
          href={dashboardPaths.newOrganization}
          className={cn(
            buttonVariants({ variant: 'default', size: 'lg' }),
            'mt-5 h-11 gap-2 rounded-xl px-6 text-sm shadow-sm lg:hidden',
          )}
        >
          <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />
          {tOrganizations('createOrganization')}
          <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
        </Link>
        <Link
          href={dashboardPaths.newLegalEntityOrganization}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'lg' }),
            'mt-2 h-11 gap-2 rounded-xl px-6 text-sm lg:hidden',
          )}
        >
          {tOrganizations('createBusinessOrganization')}
          <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
        </Link>
      </header>

      <div className="mt-8 grid gap-9 lg:grid-cols-2 lg:items-start lg:gap-8">
        <div className="min-w-0">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.65, ease: 'easeOut' }}
          >
            <div
              className="perspective-[1100px] relative h-56 w-full max-w-2xl sm:h-64 lg:h-72"
              role="tablist"
              aria-label={tCarousel('progressLabel')}
            >
              {WELCOME_SLIDES.map((slide, index) => {
                const relativePosition = getRelativeSlidePosition(index, activeIndex);
                const isActive = relativePosition === 0;
                const SlideIcon = slide.icon;

                return (
                  <motion.button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={tCarousel('goToSlide', { number: index + 1 })}
                    onClick={() => setActiveIndex(index)}
                    className="focus-visible:ring-primary inset-s-1/2 absolute top-1/2 h-full w-[48%] -translate-x-1/2 overflow-hidden rounded-3xl border-0 text-start shadow-xl shadow-slate-950/20 focus-visible:ring-2 focus-visible:ring-offset-4"
                    initial={false}
                    animate={{
                      x: `${relativePosition * (isRtl ? -1 : 1) * 42}%`,
                      y: '-50%',
                      scale: isActive ? 1 : 0.82,
                      rotateY: relativePosition * (isRtl ? 1 : -1) * 10,
                      opacity: isActive ? 1 : 0.72,
                      zIndex: isActive ? 3 : 1,
                    }}
                    whileHover={
                      prefersReducedMotion || isActive ? undefined : { filter: 'brightness(1.08)' }
                    }
                    transition={{
                      duration: prefersReducedMotion ? 0 : 0.6,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                  >
                    <Image
                      src={slide.image}
                      alt=""
                      fill
                      unoptimized
                      sizes="(max-width: 768px) 55vw, 420px"
                      className="object-cover"
                    />
                    <span className="bg-linear-to-t absolute inset-0 from-slate-950/85 via-slate-950/10 to-slate-950/5" />
                    <span className="absolute inset-x-4 bottom-4 flex items-center gap-2.5 text-sm font-semibold text-white sm:inset-x-5 sm:bottom-5 sm:text-base">
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/20 backdrop-blur-md">
                        <HugeiconsIcon icon={SlideIcon} className="size-4" aria-hidden />
                      </span>
                      <span className="truncate">{tFeatures(`${slide.id}.title`)}</span>
                    </span>
                  </motion.button>
                );
              })}
            </div>

            <div
              className="mt-5 flex items-center gap-2"
              role="tablist"
              aria-label={tCarousel('progressLabel')}
            >
              {WELCOME_SLIDES.map((slide, index) => {
                const isActive = index === activeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={tCarousel('goToSlide', { number: index + 1 })}
                    onClick={() => setActiveIndex(index)}
                    className={cn(
                      'focus-visible:ring-primary h-1.5 rounded-full transition-all duration-500 focus-visible:ring-2 focus-visible:ring-offset-2',
                      isActive
                        ? 'bg-primary w-8'
                        : 'bg-muted-foreground/30 hover:bg-primary/60 w-1.5',
                    )}
                  />
                );
              })}
            </div>
          </motion.div>

          <motion.div
            key={activeSlide.id}
            className="border-primary/70 mt-6 border-s-2 ps-5"
            initial={prefersReducedMotion ? false : { opacity: 0, x: isRtl ? 12 : -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.4, ease: 'easeOut' }}
          >
            <div className="bg-primary text-primary-foreground -ms-5 mb-4 inline-flex items-center gap-2 rounded-e-full px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.15em]">
              <span>{tCarousel('eyebrow')}</span>
            </div>
            <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
              {tFeatures(`${activeSlide.id}.title`)}
            </h2>
            <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6 sm:text-base">
              {tFeatures(`${activeSlide.id}.description`)}
            </p>
          </motion.div>
        </div>

        <motion.aside
          className="border-primary/70 text-foreground lg:max-w-104 flex flex-col items-start justify-start border-s-2 ps-5 sm:ps-7 lg:ps-8"
          initial={prefersReducedMotion ? false : { opacity: 0, x: isRtl ? -18 : 18 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.65, delay: prefersReducedMotion ? 0 : 0.08, ease: 'easeOut' }}
        >
          <div className="flex w-full flex-col items-start justify-start gap-6">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-neutral-950 sm:text-lg dark:text-white">
                {t('workspaceIntroTitle')}
              </h2>
              <p className="mt-2 text-sm leading-6 text-neutral-800 dark:text-white/90">
                {t('workspaceIntroDescription')}
              </p>
              <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2.5">
                {[
                  { id: 'guided', label: t('workspaceBenefitGuided') },
                  { id: 'saved', label: t('workspaceBenefitSaved') },
                  { id: 'ready', label: t('workspaceBenefitReady') },
                ].map(({ id, label }) => (
                  <li
                    key={id}
                    className="flex items-center gap-2 text-xs font-medium text-neutral-800 dark:text-white/90"
                  >
                    <HugeiconsIcon
                      icon={CheckmarkCircle02Icon}
                      className="size-4 text-neutral-950 dark:text-white"
                      aria-hidden
                    />
                    {label}
                  </li>
                ))}
              </ul>
            </div>

            <div className="hidden w-full flex-wrap items-center justify-start gap-3 lg:flex">
              <Link
                href={dashboardPaths.newOrganization}
                className={cn(
                  buttonVariants({ variant: 'default', size: 'lg' }),
                  'h-11 gap-2 rounded-full px-5 text-sm shadow-sm sm:h-12 sm:px-6 sm:text-base',
                )}
              >
                <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />
                {tOrganizations('createOrganization')}
                <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
              </Link>
              <Link
                href={dashboardPaths.newLegalEntityOrganization}
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'lg' }),
                  'h-11 gap-2 rounded-full px-5 text-sm sm:h-12 sm:px-6 sm:text-base',
                )}
              >
                {tOrganizations('createBusinessOrganization')}
                <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
              </Link>
              <p className="basis-full text-xs text-neutral-700 dark:text-white/80">
                {t('setupHint')}
              </p>
            </div>
          </div>
        </motion.aside>
      </div>
    </section>
  );
}

/** Rend le parcours de bienvenue dans un hero illustré pleine hauteur. */
export function OrganizationEmptyState() {
  return (
    <OrganizationWelcomeCarousel variant="onboarding" className="w-full">
      {({ activeIndex, setActiveIndex }) => (
        <WelcomeContent activeIndex={activeIndex} setActiveIndex={setActiveIndex} />
      )}
    </OrganizationWelcomeCarousel>
  );
}

OrganizationEmptyState.displayName = 'OrganizationEmptyState';
