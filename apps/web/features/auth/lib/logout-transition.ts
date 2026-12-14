export interface LogoutTransition {
  failed: boolean;
  pending: boolean;
  returnTo: string;
}

interface PendingLogoutTransition extends LogoutTransition {
  createdAt: number;
}

const TRANSITION_TTL_MS = 30_000;
const DEFAULT_RETURN_TO = '/login';

let pendingTransition: PendingLogoutTransition | null = null;
const listeners = new Set<(transition: LogoutTransition) => void>();

// This only carries UI transition state; it is not an authorization control.
export function publishLogoutTransition(update: {
  failed: boolean;
  pending?: boolean;
  returnTo?: string;
}): void {
  const transition = {
    failed: update.failed,
    pending: update.pending ?? false,
    returnTo: update.returnTo ?? pendingTransition?.returnTo ?? DEFAULT_RETURN_TO,
    createdAt: Date.now(),
  };
  pendingTransition = transition;

  for (const listener of listeners) {
    listener({
      failed: transition.failed,
      pending: transition.pending,
      returnTo: transition.returnTo,
    });
  }
}

export function consumeLogoutTransition(): LogoutTransition | null {
  const transition = pendingTransition;
  pendingTransition = null;

  if (!transition || Date.now() - transition.createdAt > TRANSITION_TTL_MS) {
    return null;
  }

  return {
    failed: transition.failed,
    pending: transition.pending,
    returnTo: transition.returnTo,
  };
}

export function getLogoutReturnTo(): string {
  return pendingTransition?.returnTo ?? DEFAULT_RETURN_TO;
}

export function subscribeToLogoutTransition(
  listener: (transition: LogoutTransition) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
