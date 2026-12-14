/**
 * Rôle : Barrel des hooks **OAuth** — login redirect, liste des liens
 * liés, link (bas + haut niveau), unlink, Sign in with Apple natif.
 * Point d'entrée unique pour les composants qui gèrent les flows
 * OAuth.
 *
 * ⚠️ **Re-exporte uniquement les hooks COMPLETS** — `use-apple-sign-in`
 *    est commenté par défaut (à décommenter quand il sera généré).
 *    Décommenter = activer dans le barrel principal (`hooks/index.ts`).
 *
 * ⚠️ **2 hooks link** — `use-oauth-link` (bas niveau, attend
 *    `{ code, state }`) et `use-oauth-link-popup` (haut niveau,
 *    orchestration popup complète). L'UI standard utilise le second.
 */
export * from './use-oauth';
export * from './use-oauth-link';
export * from './use-oauth-link-popup';
export * from './use-oauth-unlink';
// export * from './use-apple-sign-in'; // ← à décommenter après génération
