/**
 * Rôle : Barrel des hooks **core auth flow** — login, register, MFA,
 * logout, refresh, verify, password-reset. Point d'entrée
 * unique pour tous les composants qui orchestrent l'authentification.
 *
 * ⚠️ **Re-exporte uniquement les hooks COMPLETS** — les 4 manquants
 *    (`use-logout`, `use-refresh`, `use-verify`,
 *    `use-password-reset`) sont décommentés au fur et à mesure de leur
 *    génération. Décommenter = activer dans le barrel principal
 *    (`hooks/index.ts`).
 */
export * from './use-login';
export * from './use-register';
export * from './use-mfa-challenge';
export * from './use-logout';
export * from './use-refresh';
export * from './use-verify';
export * from './use-password-reset';
export * from './use-change-password';
export * from './use-contact-change';
