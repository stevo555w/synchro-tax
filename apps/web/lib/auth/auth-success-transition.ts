/** Current phase shown by the authenticated redirect timeline. */
export type AuthSuccessStage = 'confirming' | 'redirecting';

/** Briefly keeps the final timeline phase visible without slowing navigation. */
export const AUTH_SUCCESS_REDIRECT_DELAY_MS = 250;

/** Keeps the final progress state visible briefly before route navigation. */
export function waitForAuthSuccessRedirect(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, AUTH_SUCCESS_REDIRECT_DELAY_MS);
  });
}
