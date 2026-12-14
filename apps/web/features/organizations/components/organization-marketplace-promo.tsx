'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { ArrowLeft01Icon, ArrowRight01Icon, Store01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { Link } from '@/i18n/navigation';
import { orgPaths } from '@/lib/constants/routes';
import { WELCOME_SLIDES } from '@/features/me/organizations/organization-welcome-carousel';
import { cn } from '@workspace/ui/lib/utils';

const PROMO_SLIDES = [
  { id: 'catalog', imageIndex: 2 },
  { id: 'discoverability', imageIndex: 0 },
  { id: 'contact', imageIndex: 1 },
] as const;

function createSessionDismissStore(organizationId: string) {
  const key = `guc:marketplace-promo:hidden:${organizationId}`;
  const listeners = new Set<() => void>();

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot() {
      return typeof window !== 'undefined' && window.sessionStorage.getItem(key) === '1';
    },
    getServerSnapshot() {
      return false;
    },
    dismiss() {
      window.sessionStorage.setItem(key, '1');
      listeners.forEach((listener) => listener());
    },
  };
}

export function OrganizationMarketplacePromo({ organizationId }: { organizationId: string }) {
  const t = useTranslations('organizations.marketplaceActivation');
  const paths = orgPaths(organizationId);
  const prefersReducedMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const dismissStore = useMemo(() => createSessionDismissStore(organizationId), [organizationId]);
  const isDismissed = useSyncExternalStore(
    dismissStore.subscribe,
    dismissStore.getSnapshot,
    dismissStore.getServerSnapshot,
  );
  const activeSlide = PROMO_SLIDES[activeIndex]!;
  const slide = WELCOME_SLIDES[activeSlide.imageIndex]!;
  const transitionDuration = prefersReducedMotion ? 0 : 0.35;

  useEffect(() => {
    if (paused || prefersReducedMotion || isDismissed) return;

    const timer = window.setTimeout(
      () => setActiveIndex((current) => (current + 1) % PROMO_SLIDES.length),
      6_000,
    );
    return () => window.clearTimeout(timer);
  }, [activeIndex, isDismissed, paused, prefersReducedMotion]);

  if (isDismissed) return null;

  return (
    <section
      aria-labelledby="organization-marketplace-promo-title"
      className="relative mb-5 grid overflow-hidden border-b shadow-sm md:grid-cols-[minmax(0,1fr)_minmax(17rem,0.82fr)]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <div className="flex flex-col items-start justify-center p-5 sm:p-7 lg:p-8">
        <p className="text-primary text-[10px] font-semibold uppercase tracking-[0.16em]">
          {t('promoEyebrow')}
        </p>
        <h1
          id="organization-marketplace-promo-title"
          className="mt-2 max-w-2xl text-xl font-semibold tracking-tight sm:text-2xl"
        >
          {t('promoTitle')}
        </h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-relaxed">
          {t('promoDescription')}
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button render={<Link href={paths.integrations} />} className="h-9 rounded-lg px-4">
            <HugeiconsIcon icon={Store01Icon} className="me-2 size-4" aria-hidden />
            {t('openAppsStore')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={dismissStore.dismiss}
            className="h-9 rounded-lg px-3 text-xs"
          >
            {t('dismissForSession')}
          </Button>
        </div>
      </div>

      <div className="bg-background relative min-h-52 overflow-hidden text-white sm:min-h-64 md:min-h-72">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={activeSlide.id}
            className="absolute inset-0"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: transitionDuration, ease: 'easeOut' }}
          >
            <Image
              src={slide.image}
              alt=""
              fill
              unoptimized
              sizes="(max-width: 768px) 100vw, 40vw"
              className="object-cover"
            />
          </motion.div>
        </AnimatePresence>
        <div className="bg-linear-to-t absolute inset-0 from-slate-950/85 via-slate-950/15 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 sm:p-6">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white/70">
              {t('featureCount', { current: activeIndex + 1, total: PROMO_SLIDES.length })}
            </p>
            <h2 className="mt-1 text-base font-semibold sm:text-lg">
              {t(`features.${activeSlide.id}.title`)}
            </h2>
            <p className="mt-1 line-clamp-2 max-w-md text-xs leading-relaxed text-white/75">
              {t(`features.${activeSlide.id}.description`)}
            </p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label={t('previousFeature')}
              onClick={() =>
                setActiveIndex(
                  (current) => (current - 1 + PROMO_SLIDES.length) % PROMO_SLIDES.length,
                )
              }
              className="size-8 rounded-full"
            >
              <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label={t('nextFeature')}
              onClick={() => setActiveIndex((current) => (current + 1) % PROMO_SLIDES.length)}
              className="size-8 rounded-full"
            >
              <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
        <div className="inset-s-5 absolute top-5 flex gap-1.5" aria-hidden>
          {PROMO_SLIDES.map((item, index) => (
            <span
              key={item.id}
              className={cn(
                'h-1.5 rounded-full transition-all',
                index === activeIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/55',
              )}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
