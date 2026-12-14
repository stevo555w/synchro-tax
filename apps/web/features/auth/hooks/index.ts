/**
 * Rôle : **Barrel principal des hooks auth** — re-exporte tous les
 * hooks organisés par sous-domaine. Les composants qui ne veulent pas
 * connaître l'organisation interne importent depuis
 * `@/features/auth/hooks` (barrel) ; ceux qui veulent taper l'API
 * exacte peuvent importer depuis le sous-dossier.
 */

// ── Auth flow (login / register / mfa / logout / refresh / verify / reset)
export * from './auth';

// ── OAuth (authorize URL / link / unlink / apple-sign-in)
export * from './oauth';

// ── Me (self-service : profile / devices / mfa-factors / sessions / consents)
export * from './me';

// ── Platform (admin)
export * from './platform';
