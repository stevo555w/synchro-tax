/**
 * Rôle : progression globale du changement de périmètre fiscal.
 *
 * L’overlay est rendu dans le document plutôt que dans la sidebar afin de
 * couvrir également le contenu principal, indépendamment des contextes
 * d’empilement créés par la navigation.
 */

'use client';

import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Check, Circle, LoaderCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { CountryLogo } from '@/components/tables/factory/country-display';

/** Étape active du changement de périmètre fiscal. */
export type TaxScopeSwitchStage = 'preparing' | 'session' | 'opening';

/** Ordre stable des étapes rendues dans l’overlay. */
const STEPS = ['preparing', 'session', 'opening'] as const;

const STAGE_INDEX: Record<TaxScopeSwitchStage, number> = {
  preparing: 0,
  session: 1,
  opening: 2,
};

/** Données de destination et d'avancement de la transition fiscale. */
export interface TaxScopeSwitchProgressProps {
  /** Étape active de la transition. */
  stage: TaxScopeSwitchStage;
  /** Code ISO du pays cible, ou `null` pour le périmètre global. */
  countryCode: string | null;
  /** Nom localisé du pays cible ou du périmètre global. */
  countryName: string;
  /** URL du logo pays résolu depuis le référentiel. */
  countryLogoUrl?: string | null;
}

/**
 * Affiche une progression plein écran jusqu'à l'ouverture du nouveau scope.
 *
 * @param props Étape courante et identité du scope cible.
 * @returns Overlay porté par `document.body`, ou rien avant montage côté client.
 */
export function TaxScopeSwitchProgress({
  stage,
  countryCode,
  countryName,
  countryLogoUrl,
}: TaxScopeSwitchProgressProps): React.JSX.Element | null {
  const t = useTranslations('admin.tax.scope.switchProgress');
  const activeIndex = STAGE_INDEX[stage];

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="bg-background text-foreground z-10000 fixed inset-0 flex items-center justify-center overflow-y-auto p-4"
      aria-busy="true"
      aria-live="polite"
      data-tax-scope-switch-progress
    >
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-xl p-5 sm:p-7"
        aria-label={t('title')}
        role="status"
      >
        <div className="mb-7 flex items-center gap-4">
          {countryCode ? (
            <CountryLogo
              countryCode={countryCode}
              logoUrl={countryLogoUrl}
              className="size-12 shrink-0"
            />
          ) : (
            <span className="bg-sidebar-primary text-sidebar-primary-foreground flex size-12 shrink-0 items-center justify-center rounded-lg text-sm font-bold">
              GUC
            </span>
          )}
          <div className="min-w-0 space-y-1">
            <p className="text-primary text-xs font-bold uppercase tracking-[0.14em]">
              {t('eyebrow')}
            </p>
            <h2 className="text-xl font-semibold tracking-tight">{t('title')}</h2>
            <p className="text-muted-foreground truncate text-sm">
              {t('target', { country: countryName })}
            </p>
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
    </div>,
    document.body,
  );
}
