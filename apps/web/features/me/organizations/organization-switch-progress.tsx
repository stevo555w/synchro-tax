/**
 * Rôle : **Progression du changement d'organisation** — détaille les
 * opérations effectuées entre la sélection d'un espace et son ouverture.
 *
 * **Étapes** :
 *   1. préparation et validation de l'accès demandé ;
 *   2. mise à jour de l'organisation active dans la session ;
 *   3. ouverture de l'espace et chargement de ses autorisations.
 *
 * **Modes d'affichage** — `overlay` recouvre la liste pendant la mutation;
 * sans cette option, le composant sert de fallback de chargement de route.
 *
 * **Accessibilité** — `aria-busy` et `aria-live` exposent l'état; l'icône
 * active est masquée des lecteurs d'écran car les libellés décrivent l'étape.
 * La rotation CSS du loader respecte `prefers-reduced-motion`.
 *
 * Dépend de :
 *   - `framer-motion` (`motion`)
 *   - `lucide-react` (`Check`, `Circle`, `LoaderCircle`)
 *   - `next-intl` (`useTranslations`)
 *
 * Utilisé par :
 *   - `features/me/organizations/organization-selection-list.tsx`
 *   - `app/[locale]/(app)/o/[organizationId]/loading.tsx`
 */

'use client';

import { motion } from 'framer-motion';
import { Check, Circle, LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';

/**
 * Étapes de la sélection d'organisation : préparation, mise à jour de la
 * session active, puis chargement de l'espace demandé.
 */
export type OrganizationSwitchStage = 'preparing' | 'session' | 'opening';

/** Ordre stable des étapes localisées affichées dans la progression. */
const STEPS = ['preparing', 'session', 'opening'] as const;

/** Index de l'étape courante pour marquer les étapes terminées. */
const STAGE_INDEX: Record<OrganizationSwitchStage, number> = {
  preparing: 0,
  session: 1,
  opening: 2,
};

/**
 * Paramètres d'affichage de la progression.
 */
export interface OrganizationSwitchProgressProps {
  /** Étape courante de la transition. */
  stage: OrganizationSwitchStage;
  /** Affiche la progression en surimpression de la page actuelle. */
  overlay?: boolean;
  /** Nom de l'organisation cible affiché pendant le changement d'espace. */
  organizationName?: string;
}

/**
 * Rend les étapes localisées du changement d'organisation.
 *
 * @param props - Étape courante et choix du mode overlay.
 * @returns Une progression accessible en overlay ou dans le flux de page.
 */
export function OrganizationSwitchProgress({
  stage,
  overlay = false,
  organizationName,
}: OrganizationSwitchProgressProps) {
  const t = useTranslations('organizations.switchProgress');
  const activeIndex = STAGE_INDEX[stage];

  return (
    <div
      className={
        overlay
          ? 'bg-background dark:bg-background/98 z-100 fixed inset-0 flex items-center justify-center overflow-y-auto p-4 backdrop-blur-md'
          : 'flex min-h-[50svh] items-center justify-center p-4'
      }
      aria-busy="true"
      aria-live="polite"
    >
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-xl p-5 sm:p-7"
        aria-label={t('title')}
      >
        <div className="mb-7">
          <div className="space-y-1">
            <p className="text-primary text-xs font-bold uppercase tracking-[0.14em]">
              {t('eyebrow')}
            </p>
            <h2 className="text-xl font-semibold tracking-tight">{t('title')}</h2>
            {organizationName && (
              <p className="text-muted-foreground mt-2 text-sm">
                {t('targetOrganization', { organization: organizationName })}
              </p>
            )}
          </div>
        </div>

        <ol className="space-y-0">
          {STEPS.map((step, index) => {
            const isDone = index < activeIndex;
            const isCurrent = index === activeIndex;

            return (
              <li key={step} className="relative flex gap-4 pb-6 last:pb-0">
                {index < STEPS.length - 1 && (
                  <span
                    aria-hidden
                    className={`left-3.75 absolute top-8 h-[calc(100%-1rem)] w-0.5 transition-colors duration-300 ${
                      isDone ? 'bg-primary' : 'bg-border'
                    }`}
                  />
                )}
                <span
                  className={`relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border transition-all duration-300 ${
                    isDone
                      ? 'border-primary bg-primary text-primary-foreground'
                      : isCurrent
                        ? 'border-primary bg-background text-primary ring-primary/10 ring-4'
                        : 'border-border bg-muted text-muted-foreground'
                  }`}
                >
                  {isDone ? (
                    <Check className="size-4" aria-hidden />
                  ) : isCurrent ? (
                    <LoaderCircle
                      className="size-4 animate-spin motion-reduce:animate-none"
                      aria-hidden
                    />
                  ) : (
                    <Circle className="size-2.5 fill-current" aria-hidden />
                  )}
                </span>
                <div className="min-w-0 pt-0.5">
                  <p
                    className={`text-sm font-semibold ${
                      isCurrent ? 'text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    {t(`steps.${step}.title`)}
                  </p>
                  <p className="text-muted-foreground mt-1 text-sm leading-5">
                    {t(`steps.${step}.description`)}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </motion.section>
    </div>
  );
}
