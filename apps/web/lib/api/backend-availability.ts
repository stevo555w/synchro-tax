/**
 * Rôle : signaler une indisponibilité backend depuis les requêtes client
 * et centraliser sa présentation dans le panneau global de l'application.
 *
 * Dépend de :
 *   - `./errors` pour classifier les erreurs réseau et HTTP transitoires ;
 *   - les événements du navigateur pour notifier les composants montés.
 *
 * Utilisé par :
 *   - `lib/api/client.ts` — erreurs de requêtes navigateur ;
 *   - `components/common/backend-unavailable-notice.tsx` — panneau global ;
 *   - les vérifications de session et la boundary d'erreur locale.
 */

import {
  ApiError,
  getErrorCorrelationId,
  isApiError,
  isNetworkError,
  isTimeoutError,
  toApiError,
} from './errors';

/** Événement navigateur émis quand un service backend est indisponible. */
export const BACKEND_UNAVAILABLE_EVENT = 'guc:backend-unavailable';

/** Événement navigateur émis après une vérification backend réussie. */
export const BACKEND_AVAILABLE_EVENT = 'guc:backend-available';

/** Événement navigateur émis quand la page confirme que le rendu est rétabli. */
export const BACKEND_RECOVERY_CONFIRMED_EVENT = 'guc:backend-recovery-confirmed';

/**
 * Vérifie que le processus backend répond via sa sonde liveness BFF, sans
 * confondre une dépendance dégradée avec une API arrêtée.
 *
 * @param timeoutMs Durée maximale de la vérification.
 * @returns Une promesse résolue si le processus backend répond.
 * @throws `ApiError` sur une réponse HTTP non réussie et erreur normalisée
 *         sur les problèmes réseau ou timeout.
 */
export async function checkBackendLiveness(timeoutMs: number): Promise<void> {
  let response: Response;
  try {
    response = await fetch('/api/health/live', {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    throw toApiError(error);
  }

  if (response.ok) return;

  throw new ApiError({
    type: 'about:blank',
    title: `HTTP ${response.status}`,
    status: response.status,
    correlationId: response.headers.get('x-correlation-id') ?? undefined,
  });
}

/** Backoff exponentiel avec jitter, plafonné à 30 secondes. */
export function getBackendRecoveryDelay(failureCount: number): number {
  const exponent = Math.max(0, Math.min(failureCount - 1, 4));
  const ceiling = Math.min(2_000 * 2 ** exponent, 30_000);
  return Math.floor(ceiling * (0.7 + Math.random() * 0.3));
}

/** Détail transmis avec l'événement d'indisponibilité backend. */
export interface BackendUnavailableEventDetail {
  /** Référence de corrélation backend, absente si aucune réponse n'a été reçue. */
  correlationId: string | null;
  /** Destination de reprise sûre lorsque la page courante ne peut pas se rendre. */
  continueHref?: string | null;
  /** Réessaie le rendu du segment si la panne a remplacé la page courante. */
  retryRoute?: () => void;
}

let lastUnavailableDetail: BackendUnavailableEventDetail | null = null;
let recoveryConfirmationPending = false;

/**
 * Lit le dernier incident pour les composants montés après son émission.
 *
 * @returns Le détail du dernier incident non résolu, ou `null`.
 */
export function getLastBackendUnavailable(): BackendUnavailableEventDetail | null {
  return lastUnavailableDetail;
}

/** Efface l'incident mémorisé après une action explicite de fermeture. */
export function clearLastBackendUnavailable(): void {
  lastUnavailableDetail = null;
  recoveryConfirmationPending = false;
}

/**
 * Détermine si une erreur signifie que le backend n'est pas utilisable.
 *
 * @param error Erreur normalisée issue d'une requête backend.
 * @returns `true` pour une panne réseau, un timeout ou une réponse de passerelle
 *          indisponible (502, 503 ou 504). Les erreurs applicatives 500 doivent
 *          être confirmées par le contrôle de santé avant d'afficher une alerte.
 */
export function isBackendUnavailableError(error: unknown): boolean {
  if (isApiError(error)) {
    return isNetworkError(error) || isTimeoutError(error) || [502, 503, 504].includes(error.status);
  }

  if (typeof error !== 'object' || error === null) return false;

  const candidate = error as {
    name?: unknown;
    message?: unknown;
    status?: unknown;
    problem?: unknown;
    type?: unknown;
  };
  const problem =
    typeof candidate.problem === 'object' && candidate.problem !== null
      ? (candidate.problem as { status?: unknown; type?: unknown })
      : null;
  const status =
    typeof candidate.status === 'number'
      ? candidate.status
      : typeof problem?.status === 'number'
        ? problem.status
        : null;
  const type = typeof candidate.type === 'string' ? candidate.type : problem?.type;

  if (type === 'https://guc.cm/errors/network-error') return true;
  if (type === 'https://guc.cm/errors/network-timeout') return true;
  if (candidate.name === 'ApiError' && status !== null && [502, 503, 504].includes(status)) {
    return true;
  }

  return (
    candidate.message === 'Connexion impossible' || candidate.message === 'Délai de réponse dépassé'
  );
}

/**
 * Notifie le shell global de l'indisponibilité d'un service backend.
 *
 * @param correlationId Référence backend à inclure dans un rapport de support.
 * @param continueHref Destination interne à proposer si le rendu courant a échoué.
 * @param retryRoute Callback de reprise du rendu de route, s'il est disponible.
 */
export function notifyBackendUnavailable(
  correlationId: string | null = null,
  continueHref?: string | null,
  retryRoute?: () => void,
): void {
  if (typeof window === 'undefined') return;

  recoveryConfirmationPending = false;
  lastUnavailableDetail = { correlationId };
  if (continueHref !== undefined) lastUnavailableDetail.continueHref = continueHref;
  if (retryRoute) lastUnavailableDetail.retryRoute = retryRoute;
  window.dispatchEvent(
    new CustomEvent<BackendUnavailableEventDetail>(BACKEND_UNAVAILABLE_EVENT, {
      detail: lastUnavailableDetail,
    }),
  );
}

/** Notifie le shell global qu'une vérification de disponibilité a réussi. */
export function notifyBackendAvailable(): void {
  if (typeof window === 'undefined') return;

  if (lastUnavailableDetail) {
    recoveryConfirmationPending = true;
  }
  lastUnavailableDetail = null;
  window.dispatchEvent(new Event(BACKEND_AVAILABLE_EVENT));
}

/**
 * Confirme qu'une page ou une requête API a réussi après une reprise.
 * La confirmation réarme la prochaine reprise automatique.
 */
export function notifyBackendRecoveryConfirmed(): void {
  if (typeof window === 'undefined' || !recoveryConfirmationPending) return;

  recoveryConfirmationPending = false;
  window.dispatchEvent(new Event(BACKEND_RECOVERY_CONFIRMED_EVENT));
}

/**
 * Signale les erreurs qui indiquent une indisponibilité réelle du backend.
 *
 * @param error Erreur normalisée issue du client HTTP.
 * @param continueHref Destination interne à proposer si le rendu courant a échoué.
 * @param retryRoute Callback de reprise du rendu de route, s'il est disponible.
 * @returns `true` si l'erreur représente une panne réseau, un délai dépassé
 *          ou une réponse de passerelle indisponible.
 */
export function notifyIfBackendUnavailable(
  error: unknown,
  continueHref?: string | null,
  retryRoute?: () => void,
): boolean {
  if (!isBackendUnavailableError(error)) return false;

  notifyBackendUnavailable(getErrorCorrelationId(error) ?? null, continueHref, retryRoute);
  return true;
}
