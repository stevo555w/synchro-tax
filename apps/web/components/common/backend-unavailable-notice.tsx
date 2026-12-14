'use client';

/**
 * Rôle : panneau inférieur non bloquant d'information et de reprise quand
 * un service backend ne répond plus. Il reste monté dans tout le parcours.
 *
 * Dépend de :
 *   - le composant Dialog partagé pour la modalité, le focus et le scroll lock ;
 *   - le composant Button partagé pour les actions accessibles ;
 *   - `next-intl` et le routeur localisé pour les messages et l'assistance ;
 *   - le BFF same-origin pour tester `/health/live` après un incident
 *     et lors d'une demande explicite de reprise ;
 *   - `lib/api/backend-availability.ts` pour écouter les événements globaux.
 *
 * Utilisé par :
 *   - `providers/app-providers.tsx` — montage à la racine de l'application.
 */

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Alert02Icon,
  ArrowRight01Icon,
  HelpCircleIcon,
  Loading03Icon,
  Mail01Icon,
  RefreshIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { Dialog, DialogContent, DialogTitle } from '@workspace/ui/components/dialog';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import {
  BACKEND_AVAILABLE_EVENT,
  BACKEND_RECOVERY_CONFIRMED_EVENT,
  BACKEND_UNAVAILABLE_EVENT,
  checkBackendLiveness,
  clearLastBackendUnavailable,
  getBackendRecoveryDelay,
  getLastBackendUnavailable,
  isBackendUnavailableError,
  notifyBackendAvailable,
  type BackendUnavailableEventDetail,
} from '@/lib/api/backend-availability';
import { getErrorCorrelationId } from '@/lib/api/errors';
import { EXTERNAL_LINKS } from '@/lib/constants/routes';

const INITIAL_RECOVERY_CHECK_DELAY_MS = 1_000;
const RECOVERY_CHECK_TIMEOUT_MS = 3_000;

/**
 * Vérifie que l'événement contient un identifiant de corrélation valide.
 *
 * @param event Événement reçu du navigateur.
 * @returns `true` si le détail possède la forme attendue.
 */
function isBackendUnavailableEvent(
  event: Event,
): event is CustomEvent<BackendUnavailableEventDetail> {
  return (
    event instanceof CustomEvent &&
    typeof event.detail === 'object' &&
    event.detail !== null &&
    (typeof event.detail.correlationId === 'string' || event.detail.correlationId === null)
  );
}

/**
 * Affiche le panneau après confirmation d'une panne, puis surveille le
 * rétablissement du backend sans sonder les navigations ordinaires.
 *
 * @returns Le panneau global, absent tant qu'aucune panne n'a été signalée.
 */
export function BackendUnavailableNotice() {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations('common.backendUnavailable');
  const [open, setOpen] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [correlationId, setCorrelationId] = useState<string | null>(null);
  const [continueHref, setContinueHref] = useState<string | null>(null);
  const incidentRef = useRef<BackendUnavailableEventDetail | null>(null);
  const timerRef = useRef<number | null>(null);
  const checkAvailabilityRef = useRef<() => Promise<void>>(async () => {});
  const checkingRef = useRef(false);
  const openRef = useRef(false);
  const routeRetryAttemptedRef = useRef(false);
  const recoveryFailuresRef = useRef(0);
  const manualRetryRef = useRef(false);

  useEffect(() => {
    let active = true;

    const clearRecoveryTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const mergeIncident = (
      detail: BackendUnavailableEventDetail,
    ): BackendUnavailableEventDetail => {
      const previous = incidentRef.current;
      if (!previous) return detail;

      return {
        ...previous,
        ...detail,
        correlationId: detail.correlationId ?? previous.correlationId,
        continueHref: detail.continueHref ?? previous.continueHref,
        retryRoute: detail.retryRoute ?? previous.retryRoute,
      };
    };

    const handleAvailable = () => {
      const incident = incidentRef.current;
      clearRecoveryTimer();
      if (!incident) return;

      const shouldRetryRoute =
        Boolean(incident.retryRoute) && (manualRetryRef.current || !routeRetryAttemptedRef.current);
      if (shouldRetryRoute) routeRetryAttemptedRef.current = true;
      manualRetryRef.current = false;
      recoveryFailuresRef.current = 0;
      incidentRef.current = null;
      openRef.current = false;
      setOpen(false);
      setContinueHref(null);
      if (shouldRetryRoute) incident.retryRoute?.();
    };

    const handleRecoveryConfirmed = () => {
      routeRetryAttemptedRef.current = false;
      recoveryFailuresRef.current = 0;
    };

    const checkAvailability = async () => {
      if (!active || checkingRef.current) return;
      checkingRef.current = true;
      if (openRef.current) setIsChecking(true);

      try {
        await checkBackendLiveness(RECOVERY_CHECK_TIMEOUT_MS);
        if (active) {
          notifyBackendAvailable();
        }
      } catch (error) {
        if (!active || !incidentRef.current) return;
        manualRetryRef.current = false;

        const detail = incidentRef.current;
        const nextCorrelationId = getErrorCorrelationId(error);
        if (nextCorrelationId) {
          setCorrelationId(nextCorrelationId);
          if (detail) incidentRef.current = { ...detail, correlationId: nextCorrelationId };
        }

        if (!isBackendUnavailableError(error)) {
          console.warn(
            'La vérification de disponibilité du backend a échoué.',
            nextCorrelationId ?? t('referenceUnavailable'),
          );
        }

        openRef.current = true;
        setOpen(true);
        clearRecoveryTimer();
        recoveryFailuresRef.current += 1;
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          void checkAvailability();
        }, getBackendRecoveryDelay(recoveryFailuresRef.current));
      } finally {
        checkingRef.current = false;
        if (active) setIsChecking(false);
      }
    };

    const scheduleRecoveryCheck = (detail: BackendUnavailableEventDetail, delayMs: number) => {
      incidentRef.current = mergeIncident(detail);
      if (timerRef.current !== null) return;
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void checkAvailability();
      }, delayMs);
    };
    checkAvailabilityRef.current = checkAvailability;

    const showUnavailable = (detail: BackendUnavailableEventDetail) => {
      setCorrelationId((current) => detail.correlationId ?? current);
      if (detail.continueHref !== undefined || detail.retryRoute !== undefined) {
        const href = detail.continueHref;
        setContinueHref(
          typeof href === 'string' && href.startsWith('/') && !href.startsWith('//') ? href : null,
        );
      }
      if (checkingRef.current) {
        incidentRef.current = mergeIncident(detail);
        return;
      }
      scheduleRecoveryCheck(detail, INITIAL_RECOVERY_CHECK_DELAY_MS);
    };
    const handleUnavailable = (event: Event) => {
      if (isBackendUnavailableEvent(event)) {
        showUnavailable(event.detail);
      } else {
        setCorrelationId(null);
        setContinueHref(null);
        scheduleRecoveryCheck({ correlationId: null }, INITIAL_RECOVERY_CHECK_DELAY_MS);
      }
    };

    window.addEventListener(BACKEND_UNAVAILABLE_EVENT, handleUnavailable);
    window.addEventListener(BACKEND_AVAILABLE_EVENT, handleAvailable);
    window.addEventListener(BACKEND_RECOVERY_CONFIRMED_EVENT, handleRecoveryConfirmed);
    const lastUnavailable = getLastBackendUnavailable();
    if (lastUnavailable) showUnavailable(lastUnavailable);

    return () => {
      active = false;
      clearRecoveryTimer();
      checkAvailabilityRef.current = async () => {};
      window.removeEventListener(BACKEND_UNAVAILABLE_EVENT, handleUnavailable);
      window.removeEventListener(BACKEND_AVAILABLE_EVENT, handleAvailable);
      window.removeEventListener(BACKEND_RECOVERY_CONFIRMED_EVENT, handleRecoveryConfirmed);
    };
  }, [router, t]);

  const continueBrowsing = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    incidentRef.current = null;
    openRef.current = false;
    setOpen(false);
    setContinueHref(null);
    clearLastBackendUnavailable();
    routeRetryAttemptedRef.current = false;
    recoveryFailuresRef.current = 0;
    manualRetryRef.current = false;
    if (continueHref) router.replace(continueHref);
  };

  const dismissNotice = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    incidentRef.current = null;
    openRef.current = false;
    setOpen(false);
    setContinueHref(null);
    clearLastBackendUnavailable();
    routeRetryAttemptedRef.current = false;
    recoveryFailuresRef.current = 0;
    manualRetryRef.current = false;
  };

  const supportHref = correlationId
    ? `/support?reference=${encodeURIComponent(correlationId)}#contact`
    : '/support';

  const reportHref = `${EXTERNAL_LINKS.support}?subject=${encodeURIComponent(
    t('reportSubject'),
  )}&body=${encodeURIComponent(
    t('reportBody', {
      path: pathname,
      reference: correlationId ?? t('referenceUnavailable'),
    }),
  )}`;

  const retryAvailability = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    manualRetryRef.current = true;
    void checkAvailabilityRef.current();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) dismissNotice();
      }}
    >
      <DialogContent
        showCloseButton={false}
        overlayClassName="bg-black/60 backdrop-blur-lg"
        className="data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom z-70 fixed bottom-0 left-0 right-0 top-auto mx-auto grid h-auto max-h-svh w-full max-w-3xl translate-x-0 translate-y-0 gap-0 overflow-hidden rounded-b-none rounded-t-[0.75rem] border-x border-t p-0 shadow-[0_-24px_100px_-40px_rgba(15,23,42,0.55)] sm:max-w-3xl"
        aria-describedby="backend-unavailable-description"
      >
        <section className="border-border/80 bg-background/98 relative isolate mx-auto w-full max-w-3xl overflow-hidden rounded-t-[0.75rem] border-x border-t shadow-[0_-24px_100px_-40px_rgba(15,23,42,0.55)]">
          <div
            aria-hidden="true"
            className="from-destructive/10 via-background/95 to-primary/10 bg-linear-to-br pointer-events-none absolute inset-0 z-0"
          />
          <div
            aria-hidden="true"
            className="bg-destructive/12 pointer-events-none absolute -left-24 -top-24 z-0 size-64 rounded-full blur-3xl"
          />
          <div
            aria-hidden="true"
            className="bg-primary/12 pointer-events-none absolute -bottom-28 -right-20 z-0 size-64 rounded-full blur-3xl"
          />

          <div className="relative z-10 px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-5 sm:px-7 sm:pb-6 sm:pt-6">
            <div className="flex items-start gap-3 sm:gap-4">
              <span className="bg-destructive/10 text-destructive ring-destructive/15 flex size-11 shrink-0 items-center justify-center rounded-2xl ring-1 sm:size-12">
                <HugeiconsIcon icon={Alert02Icon} className="size-5 sm:size-6" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <DialogTitle
                  id="backend-unavailable-title"
                  className="text-foreground text-lg font-semibold tracking-tight sm:text-xl"
                >
                  {t('title')}
                </DialogTitle>
                <p
                  id="backend-unavailable-description"
                  className="text-muted-foreground mt-1.5 text-sm leading-5 sm:text-base sm:leading-6"
                >
                  {t('description')}
                </p>
                <p className="text-muted-foreground/80 mt-2 flex items-center gap-1.5 font-mono text-[11px]">
                  <HugeiconsIcon
                    icon={HelpCircleIcon}
                    className="text-primary size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {t('referenceLabel')}: {correlationId ?? t('referenceUnavailable')}
                  </span>
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2 sm:gap-2.5">
              <Button
                type="button"
                disabled={isChecking}
                onClick={retryAvailability}
                className="h-10 min-w-0 gap-2 px-2.5 text-xs sm:h-11 sm:text-sm"
              >
                <HugeiconsIcon
                  icon={isChecking ? Loading03Icon : RefreshIcon}
                  className={
                    isChecking ? 'size-4 shrink-0 motion-safe:animate-spin' : 'size-4 shrink-0'
                  }
                  aria-hidden="true"
                />
                <span className="truncate">{isChecking ? t('retrying') : t('retry')}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={continueBrowsing}
                className="border-border/80 bg-background/70 h-10 min-w-0 gap-2 px-2.5 text-xs sm:h-11 sm:text-sm"
              >
                <HugeiconsIcon
                  icon={ArrowRight01Icon}
                  className="size-4 shrink-0"
                  aria-hidden="true"
                />
                <span className="truncate">{t('continue')}</span>
              </Button>
            </div>

            <div className="border-border/70 text-muted-foreground mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-3 text-xs">
              <Button
                variant="link"
                nativeButton={false}
                render={<Link href={supportHref} />}
                onClick={dismissNotice}
                className="text-muted-foreground hover:text-foreground h-auto gap-1.5 p-0 text-xs"
              >
                <HugeiconsIcon icon={HelpCircleIcon} className="size-3.5" aria-hidden="true" />
                {t('contactSupport')}
              </Button>
              <a
                href={reportHref}
                onClick={dismissNotice}
                className="hover:text-foreground inline-flex min-h-8 items-center gap-1.5 underline-offset-4 transition-colors hover:underline"
              >
                <HugeiconsIcon icon={Mail01Icon} className="size-3.5" aria-hidden="true" />
                {t('report')}
              </a>
            </div>
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}

BackendUnavailableNotice.displayName = 'BackendUnavailableNotice';
