/**
 * Rôle : **Media queries réactives** — expose le résultat d'une CSS
 * media query comme un booléen React, réactif aux changements de
 * fenêtre/orientation/zoom. Construit sur `useSyncExternalStore`
 * (React 18+) pour une intégration propre au rendu concurrent.
 *
 * 2 exports :
 *
 *   1. **`useMediaQuery(query)`** — générique, accepte n'importe
 *      quelle media query CSS (`'(min-width: 768px)'`,
 *      `'(prefers-color-scheme: dark)'`, `'(orientation: portrait)'`,
 *      `'(hover: hover)'`, etc.).
 *
 *   2. **`useIsMobile()`** — raccourci pour
 *      `'(max-width: 767px)'` (breakpoint Tailwind `md`). Utilisé
 *      par les sidebars/drawers responsives.
 *
 * ⚠️ **SSR-safe via `getServerSnapshot`** — au premier rendu serveur,
 *    `matchMedia` n'existe pas (`window` undefined). On retourne
 *    `false` par défaut côté serveur. Le client re-calcule
 *    immédiatement après hydratation (via `useSyncExternalStore` qui
 *    compare snapshot serveur et client). **Pas de hydration
 *    mismatch** car React sait que `getServerSnapshot` est
 *    l'approximation serveur.
 *
 * ⚠️ **`useSyncExternalStore` plutôt que `useState` + `useEffect`** —
 *    le pattern classique crée un décalage d'un rendu (état initial
 *    `false`, puis `useEffect` corrige). Pendant ce décalage, le
 *    premier rendu client affiche la valeur `false` — un flash de
 *    mauvaise mise en page. `useSyncExternalStore` synchronise
 *    l'état AVANT le premier paint client → pas de flash.
 *
 * ⚠️ **Listener cleanup** — `mql.removeEventListener('change', …)`
 *    dans le retour du subscribe. Sans ça, chaque changement de
 *    `query` (re-création du hook) laisserait un listener orphelin
 *    → fuite mémoire + appels sur composant démonté.
 *
 * ⚠️ **Cache `matchMedia`** — `window.matchMedia(query)` est appelé
 *    à chaque `getSnapshot()`. Les navigateurs cachent les résultats
 *    par string de query (Map interne) → pas de coût mesurable.
 *    Si tu observes un coût (profiling), crée une Map manuelle
 *    `query → MediaQueryList`. Prématuré aujourd'hui.
 *
 * ⚠️ **Pas de `typeof window === 'undefined'` dans `getSnapshot`** —
 *    `getSnapshot` n'est appelé QUE côté client (React garantit que
 *    `getServerSnapshot` couvre le SSR). Un check défensif nuirait
 *    à la lisibilité sans bénéfice.
 *
 * ⚠️ **`useIsMobile` — breakpoint 768px** — aligné sur Tailwind `md`
 *    (`md:min-width: 768px`). Une fenêtre ≥ 768px = desktop. Un
 *    `< 768px` = mobile. Ne PAS confondre avec `sm` (640) ou `lg`
 *    (1024) — cf. `tailwind.config`.
 *
 * Dépend de :
 *   - `react` (`useCallback`, `useSyncExternalStore`)
 *
 * Utilisé par :
 *   - `components/layout/sidebar.tsx` — mode mobile (drawer) vs desktop (fixe)
 *   - `components/layout/topbar.tsx` — menu burger en mobile
 *   - `components/common/data-table.tsx` — colonnes cachées en mobile
 *   - `components/form/date-picker.tsx` — picker inline vs dialog
 *
 * Migrations d'origine : aucune (hook UI pur).
 */

'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Breakpoint mobile (px) — aligné sur Tailwind `md`.
 *
 * ⚠️ **Doit rester synchronisé** avec `tailwind.config.ts` (thème
 *    screens). Un changement ici sans changement Tailwind créerait
 *    un décalage entre le CSS (`md:`) et le JS (`useIsMobile`).
 */
const MOBILE_BREAKPOINT_PX = 768;

/**
 * Media query mobile — `(max-width: 767px)`.
 *
 * Équivalent Tailwind : `(max-width: 767px)` = tout ce qui est
 * INFÉRIEUR à `md` (768).
 */
const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_BREAKPOINT_PX - 1}px)`;

/**
 * Abonnement à une media query — passé à `useSyncExternalStore`.
 *
 * ⚠️ **Retourne une fonction de désabonnement** — React l'appelle au
 *    démontage ou au changement de `query`. Sans ce retour, la
 *    media query resterait active et appellerait `callback` sur un
 *    composant démonté (warning React + fuite).
 *
 * @param query    - Media query CSS.
 * @param callback - Appelée par le navigateur à chaque changement.
 * @returns Fonction de cleanup (`removeEventListener`).
 */
function subscribe(query: string, callback: () => void): () => void {
  const mql = window.matchMedia(query);
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}

/**
 * Snapshot côté client — valeur COURANTE de la media query.
 *
 * Appelé à chaque rendu client + à chaque changement (via subscribe).
 * Doit être **pur** et **idempotent** : React compare les snapshots
 * pour détecter les changements → appels multiples par rendu.
 */
function getClientSnapshot(query: string): boolean {
  return window.matchMedia(query).matches;
}

/**
 * Snapshot côté serveur — toujours `false`.
 *
 * ⚠️ **Valeur arbitraire mais stable** — React utilise cette valeur
 *    pendant le SSR et la compare au snapshot client à l'hydratation.
 *    `false` est le choix le plus sûr : mobile-first (le CSS mobile
 *    s'applique, pas de layout desktop qui « saute »).
 */
function getServerSnapshot(): boolean {
  return false;
}

/**
 * Retourne `true` si la media query matche — **réactif**.
 *
 * @param query - Media query CSS valide (ex. `'(min-width: 1024px)'`).
 * @returns Booléen synchronisé avec `window.matchMedia(query).matches`.
 *
 * @example Détecter le dark mode système
 *   ```tsx
 *   const prefersDark = useMediaQuery('(prefers-color-scheme: dark)');
 *   ```
 *
 * @example Détecter un écran large
 *   ```tsx
 *   const isDesktop = useMediaQuery('(min-width: 1024px)');
 *   ```
 *
 * @example Détecter la préférence reduced-motion
 *   ```tsx
 *   const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
 *   ```
 */
export function useMediaQuery(query: string): boolean {
  const subscribeFn = useCallback((callback: () => void) => subscribe(query, callback), [query]);
  const getSnapshotFn = useCallback(() => getClientSnapshot(query), [query]);

  return useSyncExternalStore(subscribeFn, getSnapshotFn, getServerSnapshot);
}

/**
 * Retourne `true` si la fenêtre est en mode mobile (`< 768px`).
 *
 * Raccourci sémantique de `useMediaQuery('(max-width: 767px)')` —
 * utilisé par les layouts responsives.
 *
 * ⚠️ **Breakpoint 768px** — aligné sur Tailwind `md`. Un écran de
 *    exactement 768px = desktop (`md:` s'applique).
 *
 * ⚠️ **`false` au premier rendu serveur** — mobile-first : la version
 *    mobile est le fallback. Au premier paint client, la vraie valeur
 *    s'applique (via `useSyncExternalStore`, sans flash).
 *
 * @returns `true` si la fenêtre fait `< 768px`.
 *
 * @example Sidebar responsive
 *   ```tsx
 *   function Sidebar() {
 *     const isMobile = useIsMobile();
 *     return isMobile ? <MobileDrawer /> : <DesktopSidebar />;
 *   }
 *   ```
 */
export function useIsMobile(): boolean {
  return useMediaQuery(MOBILE_MEDIA_QUERY);
}
