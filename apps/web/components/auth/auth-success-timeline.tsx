'use client';

import { Check, LoaderCircle } from 'lucide-react';
import { motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import { cn } from '@workspace/ui/lib/utils';

import {
  AUTH_SUCCESS_REDIRECT_DELAY_MS,
  type AuthSuccessStage,
} from '@/lib/auth/auth-success-transition';

export interface AuthSuccessTimelineProps {
  /** Current phase of session preparation and workspace navigation. */
  stage: AuthSuccessStage;
}

/** Confirmation screen shown while the authenticated destination opens. */
export function AuthSuccessTimeline({ stage }: AuthSuccessTimelineProps) {
  const t = useTranslations('common.authTransitions');
  const steps = [t('credentialsAccepted'), t('sessionConfirming'), t('workspaceOpening')];
  const currentStep = stage === 'confirming' ? 1 : 2;
  const progress = `${(currentStep / (steps.length - 1)) * 100}%`;
  const title = stage === 'confirming' ? t('loginVerifying') : t('loginSuccess');
  const description =
    stage === 'confirming' ? t('loginVerifyingDescription') : t('loginSuccessDescription');

  return (
    <section role="status" aria-live="polite" className="mx-auto w-full max-w-md py-8">
      <header className="mb-8 text-center">
        <span
          className={cn(
            'mx-auto mb-4 flex size-12 items-center justify-center rounded-full',
            stage === 'confirming'
              ? 'bg-primary/10 text-primary'
              : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
          )}
        >
          {stage === 'confirming' ? (
            <LoaderCircle className="size-6 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-6" aria-hidden="true" />
          )}
        </span>
        <h1 className="text-foreground text-xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground mt-2 text-sm leading-6">{description}</p>
      </header>

      <ol aria-label={t('loginProgressLabel')} className="relative space-y-5">
        <li aria-hidden="true" className="bg-border absolute bottom-3 start-[11px] top-3 w-px">
          <span
            className="bg-primary block w-full transition-[height] duration-700 ease-out"
            style={{ height: progress }}
          />
        </li>
        {steps.map((label, index) => {
          const isComplete = index < currentStep;
          const isCurrent = index === currentStep;

          return (
            <li
              key={label}
              aria-current={isCurrent ? 'step' : undefined}
              className="relative flex min-h-6 items-center gap-3"
            >
              <span
                className={cn(
                  'z-10 flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium',
                  isComplete && 'border-primary bg-primary text-primary-foreground',
                  isCurrent &&
                    'border-primary bg-background text-primary ring-primary/15 ring-4 motion-safe:animate-pulse',
                  !isComplete && !isCurrent && 'border-border bg-muted text-muted-foreground',
                )}
              >
                {isComplete ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}
              </span>
              <span
                className={cn(
                  'text-sm',
                  isComplete && 'text-foreground',
                  isCurrent && 'text-foreground font-medium',
                  !isComplete && !isCurrent && 'text-muted-foreground',
                )}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>
      {stage === 'redirecting' && (
        <div aria-hidden="true" className="bg-muted mt-7 h-1 overflow-hidden rounded-full">
          <motion.div
            className="bg-primary h-full"
            initial={{ width: '0%' }}
            animate={{ width: '100%' }}
            transition={{
              duration: AUTH_SUCCESS_REDIRECT_DELAY_MS / 1000,
              ease: 'linear',
            }}
          />
        </div>
      )}
    </section>
  );
}

AuthSuccessTimeline.displayName = 'AuthSuccessTimeline';
