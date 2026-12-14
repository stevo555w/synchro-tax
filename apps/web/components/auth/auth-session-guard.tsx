'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from 'next-intl';

import { usePathname, useRouter } from '@/i18n/navigation';
import {
  checkBackendLiveness,
  isBackendUnavailableError,
  notifyBackendRecoveryConfirmed,
  notifyBackendUnavailable,
} from '@/lib/api/backend-availability';
import { getErrorCorrelationId, parseRetryAfterMs } from '@/lib/api/errors';
import { authPaths } from '@/lib/constants/routes';
import { LoadingState } from '@/components/layout/loading-state';

/** Réponse de contrôle indiquant où diriger une session authentifiée. */
interface SessionHomeResponse {
  /** Destination de l'utilisateur connecté, ou `null` si aucune session. */
  homePath: string | null;
}

/** Réponse BFF utilisée lorsque l'API backend est momentanément indisponible. */
interface BackendUnavailableResponse {
  /** Code stable de l'erreur de service temporaire. */
  error: 'backend_unavailable';
  /** Identifiant de corrélation fourni par le serveur, si disponible. */
  correlationId: string | null;
}

/**
 * Vérifie la forme minimale attendue de la destination de session.
 *
 * @param value Charge utile reçue du BFF.
 * @returns `true` si elle contient un `homePath` chaîne ou `null`.
 */
function isSessionHomeResponse(value: unknown): value is SessionHomeResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'homePath' in value &&
    (typeof value.homePath === 'string' || value.homePath === null)
  );
}

/**
 * Vérifie la charge utile d'indisponibilité renvoyée par le BFF.
 *
 * @param value Charge utile reçue du BFF.
 * @returns `true` si elle contient le code et la référence attendus.
 */
function isBackendUnavailableResponse(value: unknown): value is BackendUnavailableResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'error' in value &&
    value.error === 'backend_unavailable' &&
    'correlationId' in value &&
    (typeof value.correlationId === 'string' || value.correlationId === null)
  );
}

/**
 * Vérifie la session avant d'afficher une page publique, afin d'éviter le
 * flash d'un formulaire ou de la landing avant une redirection authentifiée.
 * Le logout et la reprise de session restent gérés par leurs flows dédiés.
 *
 * @param children Contenu public à afficher après vérification de la session.
 */
export function AuthSessionGuard({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const locationKey = `${locale}:${pathname}`;
  const [resolvedLocation, setResolvedLocation] = useState<string | null>(null);
  const [redirectingLocation, setRedirectingLocation] = useState<string | null>(null);
  const [checkingLocation, setCheckingLocation] = useState<string | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const isLogoutRoute = pathname === authPaths.logout;
  const isSessionRecoveryRoute = pathname === authPaths.sessionRecovery;

  useEffect(() => {
    if (isLogoutRoute || isSessionRecoveryRoute) return;

    const controller = new AbortController();
    const resolvePage = () => {
      if (!controller.signal.aborted) {
        setResolvedLocation(locationKey);
        setCheckingLocation(null);
      }
    };
    const retrySessionCheckAfterDelay = (retryAfterMs: number | null = null) => {
      if (controller.signal.aborted || retryTimerRef.current !== null) return;
      const backoffMs = Math.min(1_000 * 2 ** Math.min(attempt, 5), 30_000);
      const jitteredBackoffMs = Math.floor(backoffMs * (0.7 + Math.random() * 0.3));
      retryTimerRef.current = window.setTimeout(() => {
        retryTimerRef.current = null;
        if (controller.signal.aborted) return;
        setAttempt((value) => value + 1);
      }, retryAfterMs ?? jitteredBackoffMs);
    };
    const reportUnavailableIfConfirmed = async (correlationId: string | null = null) => {
      try {
        await checkBackendLiveness(2_500);
        return false;
      } catch (error) {
        if (controller.signal.aborted) return false;
        if (isBackendUnavailableError(error)) {
          notifyBackendUnavailable(getErrorCorrelationId(error) ?? correlationId);
          return true;
        }
        return false;
      }
    };
    const timerId = window.setTimeout(() => {
      if (attempt === 0) setCheckingLocation(locationKey);
      const isVerificationLink =
        pathname.endsWith('/verify') && new URLSearchParams(window.location.search).has('token');
      if (isVerificationLink) {
        resolvePage();
        return;
      }

      const checkSession = async () => {
        try {
          const response = await fetch(
            `/api/auth/session/home?locale=${encodeURIComponent(locale)}`,
            { cache: 'no-store', signal: controller.signal },
          );
          const payload: unknown = await response.json();
          if (controller.signal.aborted) return;

          if (!response.ok) {
            if (response.status === 429) {
              resolvePage();
              retrySessionCheckAfterDelay(parseRetryAfterMs(response.headers.get('Retry-After')));
              return;
            }
            if (isBackendUnavailableResponse(payload)) {
              const correlationId = isBackendUnavailableResponse(payload)
                ? payload.correlationId
                : null;
              const unavailable = await reportUnavailableIfConfirmed(correlationId);
              resolvePage();
              retrySessionCheckAfterDelay(unavailable ? 30_000 : null);
              return;
            }
            console.error(`Session check returned ${response.status}.`);
            resolvePage();
            return;
          }

          if (!isSessionHomeResponse(payload)) {
            console.error('Session check returned an invalid response.');
            resolvePage();
            return;
          }

          if (payload.homePath) {
            const isSafeHomePath =
              payload.homePath.startsWith('/') &&
              !payload.homePath.startsWith('//') &&
              !payload.homePath.includes('\\');
            if (!isSafeHomePath) {
              console.error('Session check returned an invalid home path.');
              resolvePage();
              return;
            }
          }

          notifyBackendRecoveryConfirmed();
          if (payload.homePath && payload.homePath !== pathname) {
            setRedirectingLocation(locationKey);
            router.replace(payload.homePath);
            return;
          }

          resolvePage();
        } catch (error) {
          if (controller.signal.aborted) return;
          const unavailable = await reportUnavailableIfConfirmed(getErrorCorrelationId(error));
          resolvePage();
          retrySessionCheckAfterDelay(unavailable ? 30_000 : null);
        }
      };

      void checkSession();
    }, 0);
    return () => {
      window.clearTimeout(timerId);
      controller.abort();
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [attempt, isLogoutRoute, isSessionRecoveryRoute, locale, locationKey, pathname, router]);

  const loadingState = <LoadingState variant="full-page" className="bg-background flex-1" />;
  if (isLogoutRoute || isSessionRecoveryRoute) return children;
  if (redirectingLocation === locationKey || resolvedLocation !== locationKey) return loadingState;
  if (checkingLocation === locationKey) {
    return (
      <>
        {children}
        <div className="bg-background z-100 fixed inset-0">{loadingState}</div>
      </>
    );
  }
  return children;
}
