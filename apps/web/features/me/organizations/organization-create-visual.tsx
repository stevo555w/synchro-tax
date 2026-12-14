/**
 * Rôle : **Carrousel visuel du parcours de création d'organisation** —
 * accompagne le formulaire avec des illustrations des services GUC.
 *
 * **Affichage responsive** — le composant est utilisé uniquement sur
 * grand écran (`hidden lg:flex`) afin de réserver toute la hauteur du
 * mobile au formulaire multi-étapes.
 *
 * **Navigation** — rotation automatique toutes les 7 secondes, arrêtée
 * lorsque l'utilisateur préfère réduire les animations. Les onglets
 * permettent également de sélectionner une diapositive manuellement.
 *
 * **Accessibilité** — carrousel nommé, images décoratives masquées des
 * lecteurs d'écran, et boutons de sélection exposés comme onglets.
 *
 * **Données** — images illustratives distantes; les titres et textes
 * proviennent de `organizations.onboarding.features.*`.
 *
 * Dépend de :
 *   - `next/image` (`Image`)
 *   - `react` (`useEffect`, `useState`)
 *   - `framer-motion` (`AnimatePresence`, `motion`, `useReducedMotion`)
 *   - `next-intl` (`useTranslations`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/organizations/flows/create-organization-flow.tsx`
 */

'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import { cn } from '@workspace/ui/lib/utils';

const CREATE_VISUALS = [
  {
    id: 'fiscal',
    image:
      'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1400&q=85',
  },
  {
    id: 'accounting',
    image:
      'https://images.unsplash.com/photo-1523726491678-bf852e717f6a?auto=format&fit=crop&w=1400&q=85',
  },
  {
    id: 'marketplace',
    image:
      'https://images.unsplash.com/photo-1556761175-b413da4baf72?auto=format&fit=crop&w=1400&q=85',
  },
] as const;

const ROTATION_INTERVAL_MS = 7000;

/**
 * Props du carrousel visuel de création.
 */
export interface OrganizationCreateVisualProps {
  /** Classes supplémentaires, notamment les breakpoints de visibilité. */
  className?: string;
}

/**
 * Affiche une illustration rotative des fonctionnalités du portail.
 *
 * @param props - Classes de présentation additionnelles.
 * @returns Carrousel décoratif et accessible pour grand écran.
 */
export function OrganizationCreateVisual({ className }: OrganizationCreateVisualProps) {
  const t = useTranslations('organizations.onboarding.features');
  const carouselT = useTranslations('organizations.dashboard.carousel');
  const prefersReducedMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % CREATE_VISUALS.length);
    }, ROTATION_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion]);

  const activeVisual = CREATE_VISUALS[activeIndex]!;

  return (
    <aside
      aria-label={carouselT('label')}
      className={cn(
        'relative h-full min-h-0 flex-col justify-between overflow-hidden rounded-xl bg-slate-950 text-white',
        className,
      )}
    >
      <AnimatePresence mode="sync" initial={false}>
        <motion.div
          key={activeVisual.id}
          aria-hidden="true"
          className="absolute inset-0"
          initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.8, ease: 'easeOut' }}
        >
          <Image
            src={activeVisual.image}
            alt=""
            fill
            unoptimized
            preload={activeIndex === 0}
            sizes="(max-width: 1280px) 40vw, 520px"
            className="object-cover"
          />
        </motion.div>
      </AnimatePresence>

      <div
        aria-hidden="true"
        className="bg-linear-to-b absolute inset-0 from-slate-950/50 via-slate-950/35 to-slate-950/95"
      />
      <div
        aria-hidden="true"
        className="bg-linear-to-tr from-primary/30 absolute inset-0 via-transparent to-transparent"
      />

      <div className="relative z-10 flex items-center justify-between p-7">
        <span className="rounded-full border border-white/25 bg-slate-950/25 px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/90 backdrop-blur-md">
          {t(`${activeVisual.id}.title`)}
        </span>
      </div>

      <div className="relative z-10 space-y-6 p-7">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`copy-${activeVisual.id}`}
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -8 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.35 }}
          >
            <p className="max-w-sm text-lg font-medium leading-8 text-white sm:text-xl">
              {t(`${activeVisual.id}.description`)}
            </p>
          </motion.div>
        </AnimatePresence>

        <div
          className="flex items-center gap-2"
          role="tablist"
          aria-label={carouselT('progressLabel')}
        >
          {CREATE_VISUALS.map((visual, index) => (
            <button
              key={visual.id}
              type="button"
              role="tab"
              aria-selected={index === activeIndex}
              aria-label={carouselT('goToSlide', { number: index + 1 })}
              onClick={() => setActiveIndex(index)}
              className={cn(
                'h-1.5 rounded-full transition-all duration-500 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950',
                index === activeIndex ? 'w-9 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/80',
              )}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}

OrganizationCreateVisual.displayName = 'OrganizationCreateVisual';
