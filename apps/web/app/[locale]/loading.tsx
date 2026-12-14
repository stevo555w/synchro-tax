/**
 * Rôle : **Loading global du segment `[locale]`** — rendu par Next.js
 * pendant le chargement d'un Server Component (route transition,
 * streaming Suspense).
 *
 * **Server Component — pas de `'use client'`** — aucun state, aucun
 * hook. Le rendu SSR est immédiat (0 JS avant affichage).
 *
 * **Feedback de progression** — `<FormTransitionStatus>` indique que
 *    la session et les données de la page sont en cours de chargement.
 *
 *    Il garde un état animé visible pendant que le layout authentifié
 *    attend la réponse API, notamment au démarrage du serveur.
 *
 * ⚠️ **`aria-busy="true"` + `aria-live="polite"`** — sur le `<main>`
 *    pour annoncer l'état aux lecteurs d'écran. Le `<p className="sr-only">`
 *    fournit le texte équivalent (redondance, mais certains screen
 *    readers ne lisent pas le `aria-busy`).
 *
 * Dépend de : `@/components/form/form-transition-status`.
 *
 * Utilisé par : Next.js automatiquement (Suspense boundary du segment
 * `[locale]`).
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Loading global — affiché pendant le chargement du segment `[locale]`.
 *
 * @example Route transition vers `/o/:id/dashboard`
 *   ```tsx
 *   // Next.js rend automatiquement ce composant avant que
 *   // <DashboardPage> n'ait terminé son fetch serveur.
 *   <LocaleLoading />
 *   ```
 */
export default function LocaleLoading() {
  return (
    <div className="bg-background flex min-h-svh flex-col">
      <LoadingState variant="full-page" className="flex-1" />
    </div>
  );
}
