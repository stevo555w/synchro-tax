'use client';

/**
 * Rôle : écran de transition après une demande de déconnexion. Il confirme
 * l'état de la session, rend visible le nettoyage local, puis accompagne le
 * retour vers la connexion. En cas d'échec réseau, l'écran reste accessible
 * et expose une nouvelle tentative.
 *
 * Composition visuelle :
 *   - colonne centrée avec frise verticale inspirée des transitions
 *     d'organisation de features/me/organizations ;
 *   - panneau illustratif abstrait à droite, séparé par une diagonale comme
 *     le hero d'onboarding ;
 *   - données de session réelles uniquement, sans information
 *     d'organisation après le nettoyage local.
 *
 * Accessibilité et mouvement :
 *   - chaque étape expose son état aux lecteurs d'écran ;
 *   - aria-live annonce la confirmation ou l'échec ;
 *   - une apparition douce, sans déplacement, respecte prefers-reduced-motion.
 *
 * Dépend de :
 *   - framer-motion (`motion`, `useReducedMotion`)
 *   - Hugeicons (`@hugeicons/core-free-icons`, `@hugeicons/react`)
 *   - `@/components/common/loading` (`Spinner`)
 *   - `next-intl` (`useTranslations`)
 *   - `useLogout()` pour relancer la révocation si nécessaire
 *   - le routeur localisé pour rejoindre la page de connexion
 */

import { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useLocale, useTranslations } from 'next-intl';
import {
  Alert02Icon,
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
  Loading03Icon,
  RefreshIcon,
  Shield01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

import { Spinner } from '@/components/common/loading';
import { useLogout } from '@/features/auth/hooks/auth/use-logout';
import {
  consumeLogoutTransition,
  subscribeToLogoutTransition,
  type LogoutTransition as LogoutTransitionState,
} from '@/features/auth/lib/logout-transition';
import { useRouter } from '@/i18n/navigation';
import { authPaths } from '@/lib/constants/routes';

/** Identifiants ordonnés de la frise de déconnexion. */
const LOGOUT_STEPS = ['session', 'local', 'redirect'] as const;

/**
 * Affiche la progression de déconnexion et redirige après confirmation.
 *
 * @returns Une frise de progression et une illustration responsive.
 */
export function LogoutRedirect() {
  const t = useTranslations('auth.logout');
  const isRtl = useLocale() === 'ar';
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const { logoutAsync, isPending } = useLogout();
  const [transition, setTransition] = useState<LogoutTransitionState | null>(null);
  const transitionRef = useRef<LogoutTransitionState | null | undefined>(undefined);
  const failed = transition?.failed ?? false;
  const pending = transition?.pending ?? false;
  const StatusIcon = failed ? Alert02Icon : Shield01Icon;
  const steps = [
    {
      id: LOGOUT_STEPS[0],
      title: t('steps.session.title'),
      description: failed ? t('steps.session.failedDescription') : t('steps.session.description'),
    },
    {
      id: LOGOUT_STEPS[1],
      title: t('steps.local.title'),
      description: t('steps.local.description'),
    },
    {
      id: LOGOUT_STEPS[2],
      title: t('steps.redirect.title'),
      description: t('steps.redirect.description'),
    },
  ];

  useEffect(() => {
    const unsubscribe = subscribeToLogoutTransition((nextTransition) => {
      transitionRef.current = nextTransition;
      setTransition(nextTransition);
    });

    if (transitionRef.current === undefined) {
      transitionRef.current = consumeLogoutTransition();
    }

    const initialTransition = transitionRef.current;
    setTransition(initialTransition);
    if (!initialTransition) {
      router.replace(authPaths.login);
    }

    return unsubscribe;
  }, [router]);

  useEffect(() => {
    if (!transition || failed || pending) return;

    const timeoutId = window.setTimeout(() => {
      router.replace(transition.returnTo || authPaths.login);
    }, 350);

    return () => window.clearTimeout(timeoutId);
  }, [failed, pending, router, transition]);

  const retryLogout = async () => {
    try {
      await logoutAsync({
        reason: 'user_logout',
        returnTo: transition?.returnTo ?? authPaths.login,
      });
    } catch (error) {
      console.error('La nouvelle tentative de déconnexion a échoué.', error);
    }
  };

  if (!transition) {
    return (
      <div
        aria-busy="true"
        aria-live="polite"
        className="flex min-h-0 flex-1 items-center justify-center"
      >
        <Spinner size="lg" ariaLabel={t('progressEyebrow')} />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-y-auto overflow-x-hidden px-5 py-10 sm:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="bg-primary/5 -inset-s-28 absolute -top-28 size-72 rounded-full blur-3xl" />
        <span className="bg-primary/5 -inset-e-28 absolute -bottom-36 size-80 rounded-full blur-3xl" />
      </div>

      <motion.section
        aria-labelledby="logout-title"
        aria-live="polite"
        aria-busy={isPending}
        className="relative grid w-full max-w-6xl items-center gap-10 lg:grid-cols-[minmax(0,1.08fr)_minmax(20rem,0.92fr)] lg:gap-0"
        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.985 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: 'easeOut' }}
      >
        <div className="relative z-10 mx-auto w-full max-w-xl py-4 lg:mx-0 lg:py-12 lg:pe-14">
          <p className="text-primary text-[10px] font-semibold uppercase tracking-[0.18em] sm:text-[11px]">
            {t('progressEyebrow')}
          </p>

          <div className="mt-6 flex items-center gap-3">
            <span
              className={cn(
                'grid size-12 shrink-0 place-items-center rounded-2xl ring-1',
                failed
                  ? 'bg-destructive/10 text-destructive ring-destructive/20'
                  : 'bg-primary/10 text-primary ring-primary/15',
              )}
            >
              <HugeiconsIcon icon={StatusIcon} className="size-5" aria-hidden="true" />
            </span>
            <span className="text-muted-foreground text-xs font-medium">
              {failed ? t('retryBadge') : t('securityBadge')}
            </span>
          </div>

          <h1
            id="logout-title"
            className="mt-5 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl"
          >
            {failed ? t('retryTitle') : t('redirectTitle')}
          </h1>
          <p className="text-muted-foreground mt-3 max-w-lg text-sm leading-6 sm:text-base">
            {failed
              ? t('retryDescription')
              : pending
                ? t('steps.session.description')
                : t('redirectDescription')}
          </p>

          <ol className="mt-8 max-w-lg">
            {steps.map((step, index) => {
              const isFailedStep = failed && step.id === 'session';
              const isComplete =
                !pending && (step.id === 'local' || (!failed && step.id === 'session'));
              const isCurrent =
                !failed &&
                ((pending && step.id === 'session') || (!pending && step.id === 'redirect'));
              const isLast = index === steps.length - 1;
              const StepIcon = isFailedStep
                ? Alert02Icon
                : isComplete
                  ? CheckmarkCircle02Icon
                  : isCurrent
                    ? Loading03Icon
                    : InformationCircleIcon;

              return (
                <motion.li
                  key={step.id}
                  aria-current={isCurrent ? 'step' : undefined}
                  className="relative flex gap-4 pb-6 last:pb-0"
                  initial={prefersReducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.2,
                    delay: prefersReducedMotion ? 0 : index * 0.04,
                    ease: 'easeOut',
                  }}
                >
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inset-s-3.75 absolute top-8 h-[calc(100%-1rem)] w-px',
                        isComplete ? 'bg-primary/45' : 'bg-border',
                      )}
                    />
                  )}
                  <span
                    className={cn(
                      'ring-background relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4',
                      isFailedStep
                        ? 'bg-destructive/10 text-destructive'
                        : isComplete
                          ? 'bg-primary text-primary-foreground'
                          : isCurrent
                            ? 'bg-background text-primary ring-primary/10'
                            : 'bg-muted text-muted-foreground',
                    )}
                    aria-hidden="true"
                  >
                    {isCurrent ? (
                      <Spinner size="sm" ariaLabel={t('stepCurrent')} />
                    ) : (
                      <HugeiconsIcon icon={StepIcon} className="size-4" aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <h2
                      className={cn(
                        'text-sm font-semibold',
                        (isCurrent || isFailedStep) && 'text-foreground',
                        !(isCurrent || isFailedStep) && 'text-muted-foreground',
                      )}
                    >
                      {step.title}
                    </h2>
                    <p className="text-muted-foreground mt-1 text-sm leading-5">
                      {step.description}
                    </p>
                    <span className="sr-only">
                      {isFailedStep
                        ? t('stepFailed')
                        : isComplete
                          ? t('stepCompleted')
                          : isCurrent
                            ? t('stepCurrent')
                            : t('stepPending')}
                    </span>
                  </div>
                </motion.li>
              );
            })}
          </ol>

          {failed ? (
            <Button
              type="button"
              size="lg"
              className="mt-8 h-11 gap-2 rounded-xl px-5"
              onClick={retryLogout}
              disabled={isPending}
            >
              {isPending ? (
                <span aria-hidden="true">
                  <Spinner size="sm" ariaLabel={t('retrying')} />
                </span>
              ) : (
                <HugeiconsIcon icon={RefreshIcon} className="size-4" aria-hidden="true" />
              )}
              {isPending ? t('retrying') : t('retryButton')}
            </Button>
          ) : null}
        </div>

        <motion.aside
          aria-hidden="true"
          className={cn(
            'bg-linear-to-br from-primary/8 via-primary/3 to-muted/35 min-h-108 relative isolate hidden items-center justify-center overflow-hidden lg:flex lg:ps-14',
            isRtl
              ? 'lg:[clip-path:polygon(0_0,88%_0,100%_100%,0_100%)]'
              : 'lg:[clip-path:polygon(12%_0,100%_0,100%_100%,0_100%)]',
          )}
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.985 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.32,
            ease: 'easeOut',
          }}
        >
          <span className="border-primary/10 absolute inset-10 rounded-full border" />
          <span className="border-primary/15 absolute inset-20 rounded-full border" />
          <span className="bg-primary/5 inset-30 absolute rounded-full" />
          <span className="bg-primary/35 inset-s-[22%] absolute top-[22%] size-2 rounded-full" />
          <span className="bg-primary/25 inset-e-[20%] absolute bottom-[24%] size-1.5 rounded-full" />

          <div className="relative z-10 flex flex-col items-center gap-8 text-center">
            <div
              className={cn(
                'bg-background/80 shadow-primary/10 grid size-32 place-items-center rounded-[2rem] shadow-xl ring-1 backdrop-blur-sm',
                failed ? 'text-destructive ring-destructive/15' : 'text-primary ring-primary/15',
              )}
            >
              <HugeiconsIcon
                icon={StatusIcon}
                className="size-14"
                strokeWidth={1.35}
                aria-hidden="true"
              />
            </div>
            <div className="max-w-xs">
              <p className="text-foreground text-base font-semibold tracking-tight">
                {failed ? t('illustrationRetryTitle') : t('illustrationTitle')}
              </p>
              <p className="text-muted-foreground mt-2 text-sm leading-6">
                {failed ? t('illustrationRetryDescription') : t('illustrationDescription')}
              </p>
            </div>
            <div className="text-primary/75 flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-current" />
              <span className="bg-current/60 size-1.5 rounded-full" />
              <span className="bg-current/30 size-1.5 rounded-full" />
              <HugeiconsIcon
                icon={ArrowRight01Icon}
                className={cn('ms-2 size-4', isRtl && 'rotate-180')}
              />
            </div>
          </div>
        </motion.aside>
      </motion.section>
    </div>
  );
}
