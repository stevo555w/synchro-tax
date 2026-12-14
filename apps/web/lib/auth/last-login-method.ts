'use client';

/**
 * Rôle : Suivi du **dernier canal de connexion utilisé** par
 * l'utilisateur. Deux usages distincts dans l'UI :
 *
 *   1. **Badge « Dernier utilisé »** dans le formulaire de login
 *      (à côté du label email ou téléphone) — voir `LoginForm` →
 *      `<Badge variant="secondary">{t('lastUsed')}</Badge>`.
 *
 *   2. **Pré-sélection du canal** à la prochaine visite (si aucun
 *      `?email=` / `?phone=` dans l'URL) — voir `LoginForm` initial
 *      state via `useLastLoginMethod()`.
 *
 * **Deux clés de stockage distinctes** :
 *
 *   - **`guc:last-login-method`** (`localStorage`) — préférence
 *     **DURABLE**. Écrite UNIQUEMENT après un login RÉUSSI. Persiste
 *     entre onglets et sessions navigateur. Lue au mount du
 *     `LoginForm` pour afficher le badge.
 *
 *   - **`guc:pending-login-method`** (`sessionStorage`) — canal
 *     **EN COURS** de tentative. Écrite à la SOUMISSION du form
 *     (`setPendingLoginMethod`). Effacée ou promue en `last` après
 *     validation (`confirmPendingLoginMethod` /
 *     `clearPendingLoginMethod`).
 *
 * **Pourquoi 2 clés ?** — On ne veut **PAS** écrire `last` avant que
 * le login ne réussisse. Sinon, un mot de passe erroné changerait
 * quand même le badge « Dernier utilisé », ce qui serait trompeur
 * (l'utilisateur n'a pas réussi avec ce canal, le badge ne devrait
 * pas le suggérer la prochaine fois).
 *
 * **Cycle de vie complet** :
 *
 *   1. **Mount du LoginForm** → `useLastLoginMethod()` lit
 *      `guc:last-login-method` (via `useSyncExternalStore` pour
 *      rester en sync entre onglets). Affiche le badge si présent.
 *
 *   2. **Submit du LoginForm** (`LoginForm.handleSubmit`) →
 *      `setPendingLoginMethod('email' | 'phone')`. Écrit
 *      `guc:pending-login-method` en `sessionStorage`.
 *
 *   3. **Login réussi** (`use-login.onSuccess` /
 *      `use-mfa-challenge.onSuccess`) → `confirmPendingLoginMethod()`
 *      OU `clearPendingLoginMethod()` + `rememberLastLoginMethod()`.
 *      Lit `pending`, l'écrit en `last`, supprime `pending`.
 *      Déclenche un event `guc:last-login-method-change` pour
 *      re-render les composants abonnés.
 *
 *   4. **Login échoué** (`use-login.onError` /
 *      `use-mfa-challenge.onError`) → `clearPendingLoginMethod()`.
 *      Supprime `pending` (le badge `last` n'est PAS modifié).
 *
 * **5 valeurs supportées** (`LastLoginMethod`) :
 *   - `'email'` — login email/password ;
 *   - `'phone'` — login téléphone/password ;
 *   - `'google'` / `'facebook'` / `'apple'` — login OAuth.
 *
 * ⚠️ **`useSyncExternalStore` — pas `useEffect`** — le hook
 *    `useLastLoginMethod` utilise `useSyncExternalStore` (React 18+)
 *    pour garantir :
 *      - **SSR-safe** — retourne `null` côté serveur (pas de
 *        `localStorage` en SSR), l'hydratation ne flash pas.
 *      - **Sync entre onglets** — l'événement `storage` est écouté
 *        (déjà natif du navigateur). Si l'utilisateur se logge dans
 *        l'onglet A, l'onglet B voit le badge se mettre à jour.
 *      - **Sync dans l'onglet courant** — l'événement custom
 *        `guc:last-login-method-change` est dispatché par
 *        `rememberLastLoginMethod`, ce qui re-render les composants
 *        abonnés.
 *
 *    Un `useEffect` classique ne fournirait AUCUN des trois
 *    (retournerait `null` avant le premier render, pas de sync
 *    cross-tab, pas de cache snapshot).
 *
 * ⚠️ **`try/catch` autour des accès storage** — `localStorage` et
 *    `sessionStorage` peuvent throw :
 *      - **`SecurityError`** — cookies/storage bloqués (Safari
 *        private mode, navigateur configuré en strict) ;
 *      - **`QuotaExceededError`** — quota plein (après plusieurs Mo
 *        d'autres données) ;
 *      - **`InvalidStateError`** — storage désactivé par extension.
 *
 *    On ne crash PAS l'app — `console.warn` + fallback `null`.
 *    Le login fonctionne normalement, seul le badge
 *    « Dernier utilisé » est absent. UX dégradée mais fonctionnelle.
 *
 * ⚠️ **`sessionStorage` pour `pending`, `localStorage` pour `last`** :
 *      - `pending` en `sessionStorage` — la préférence en cours ne
 *        doit PAS survivre au-delà de l'onglet. Un login échoué puis
 *        onglet fermé → pas de trace résiduelle.
 *      - `last` en `localStorage` — la préférence durable DOIT
 *        persister entre sessions navigateur (retour visiteur).
 *
 * ⚠️ **Aucune PII stockée** — on ne stocke QUE le canal
 *    (`'email'` / `'phone'` / `'google'` / etc.), JAMAIS l'email, le
 *    téléphone, le nom ou un token. Le canal ne permet pas
 *    d'identifier l'utilisateur — c'est une préférence UI, pas une
 *    donnée personnelle.
 *
 * ⚠️ **Appel depuis les hooks, pas depuis le layout** — la promotion
 *    `pending` → `last` doit se faire AU MOMENT où la session passe
 *    de `null` à valide (dans `use-login.onSuccess` et
 *    `use-mfa-challenge.onSuccess`). NE PAS appeler
 *    `confirmPendingLoginMethod()` dans `AppLayout` — le layout est
 *    un Server Component (pas de `useEffect` possible) et se
 *    déclenche à chaque navigation (pas seulement au login), ce qui
 *    promouvrait un `pending` résiduel à tort.
 *
 * Dépend de :
 *   - `react` (`useSyncExternalStore`)
 *
 * Utilisé par :
 *   - `features/auth/components/login-form.tsx` — badge « Dernier
 *     utilisé » + canal initial + `setPendingLoginMethod` au submit.
 *   - `features/auth/hooks/auth/use-login.ts` —
 *     `confirmPendingLoginMethod` on success,
 *     `clearPendingLoginMethod` on error.
 *   - `features/auth/hooks/auth/use-mfa-challenge.ts` — idem.
 *   - `features/auth/hooks/auth/use-oauth-callback.ts` (futur OAuth)
 *     — `rememberLastLoginMethod('google' | 'facebook' | 'apple')`
 *     après validation du callback OAuth.
 *
 * Migrations d'origine : aucune (feature UI pure, localStorage only).
 */

import { useSyncExternalStore } from 'react';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Canaux de connexion trackables.
 *
 * ⚠️ **Doit rester synchronisé** avec `METHODS` (le tuple runtime
 *    utilisé par `isLastLoginMethod`). Un ajout dans le type sans
 *    ajout dans le tuple = guard qui retourne `false` pour la
 *    nouvelle valeur.
 */
export type LastLoginMethod = 'email' | 'phone' | 'google' | 'facebook' | 'apple';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clé `localStorage` pour la préférence DURABLE (`last`).
 *
 * ⚠️ **Préfixe `guc:`** — évite les collisions avec d'autres apps
 *    qui partageraient le même origin (rare mais possible en dev si
 *    plusieurs projets tournent sur `localhost:3000` alternativement).
 */
const STORAGE_KEY = 'guc:last-login-method';

/**
 * Clé `sessionStorage` pour le canal EN COURS (`pending`).
 *
 * ⚠️ **`sessionStorage`** — survit au reload de l'onglet, mais pas
 *    à sa fermeture. C'est exactement le cycle de vie voulu pour un
 *    état intermédiaire.
 */
const PENDING_STORAGE_KEY = 'guc:pending-login-method';

/**
 * Nom de l'événement custom dispatché sur `window` après une
 * écriture réussie dans `localStorage`.
 *
 * ⚠️ **Nécessaire car `storage` ne fire PAS dans l'onglet qui a
 *    fait l'écriture** — l'événement `storage` est uniquement
 *    cross-tab. Pour que les composants abonnés DANS LE MÊME onglet
 *    se re-render immédiatement, on dispatch un événement custom.
 *
 * ⚠️ **Préfixe `guc:`** — cohérent avec les clés, évite les
 *    collisions avec d'autres libraries.
 */
const CHANGE_EVENT = 'guc:last-login-method-change';

/**
 * Tuple runtime des canaux supportés — utilisé par le type guard
 * `isLastLoginMethod`.
 *
 * ⚠️ **`readonly`** — empêche un mutation accidentelle (le tuple
 *    n'est jamais modifié après initialization).
 */
const METHODS: readonly LastLoginMethod[] = ['email', 'phone', 'google', 'facebook', 'apple'];

// ════════════════════════════════════════════════════════════════════════════
// GUARDS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Type guard runtime — vérifie qu'une valeur `string | null` est un
 * `LastLoginMethod` valide.
 *
 * ⚠️ **Nécessaire pour la désérialisation** — `localStorage` et
 *    `sessionStorage` retournent `string | null`. On ne peut pas
 *    faire confiance à la valeur (l'utilisateur peut modifier via
 *    DevTools, ou un ancien canal retiré peut traîner).
 *
 * @param value - Valeur brute lue depuis `localStorage` /
 *        `sessionStorage` (peut être `null` si clé absente).
 * @returns `true` si `value` est un `LastLoginMethod` valide,
 *          `false` sinon.
 */
function isLastLoginMethod(value: string | null): value is LastLoginMethod {
  return value !== null && METHODS.some((method) => method === value);
}

// ════════════════════════════════════════════════════════════════════════════
// SYNC EXTERNAL STORE — snapshot + subscribe
// ════════════════════════════════════════════════════════════════════════════

/**
 * Lit le canal `last` depuis `localStorage`.
 *
 * ⚠️ **SSR-safe** — retourne `null` si `window` est `undefined`
 *    (rendu serveur). Évite un crash `ReferenceError: window is not
 *    defined` en SSR.
 *
 * ⚠️ **`try/catch`** — `localStorage.getItem` peut throw
 *    `SecurityError` (storage bloqué) ou `QuotaExceededError` (très
 *    rare en lecture, mais possible). On retourne `null` en cas
 *    d'erreur — l'app continue sans badge.
 *
 * @returns Le canal `last` valide, ou `null` si absent / invalide /
 *          erreur storage.
 */
function getSnapshot(): LastLoginMethod | null {
  if (typeof window === 'undefined') return null;

  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return isLastLoginMethod(value) ? value : null;
  } catch (error) {
    console.warn('[auth/last-login-method] Unable to read preference', error);
    return null;
  }
}

/**
 * Abonnement `useSyncExternalStore` — notifie le hook quand le canal
 * `last` change.
 *
 * ⚠️ **2 sources d'événements** :
 *      - **`storage`** — natif, fire dans les AUTRES onglets quand
 *        `localStorage` change. Permet la sync cross-tab.
 *      - **`guc:last-login-method-change`** — custom, fire dans
 *        L'ONGLET COURANT via `rememberLastLoginMethod`. Permet la
 *        sync intra-tab (le `storage` event ne fire pas dans
 *        l'onglet émetteur).
 *
 * ⚠️ **`storage` fire pour TOUTES les clés** — on ne filtre PAS
 *    (`event.key === STORAGE_KEY`) car :
 *      - le coût de re-render est négligeable (badge rarement monté
 *        sur plusieurs onglets simultanément) ;
 *      - filtrer exige un listener signature différente de
 *        `() => void` (`(e: StorageEvent) => void`), ce qui casse
 *        l'API de `useSyncExternalStore`.
 *    Le `getSnapshot()` retournera la même valeur si la clé
 *    unrelated a changé → React bail out (pas de re-render).
 *
 * ⚠️ **Cleanup correct** — `removeEventListener` avec les mêmes
 *    références (`onChange`). React appelle `unsubscribe` au unmount
 *    du composant. Pas de leak.
 *
 * @param onChange - Callback appelé quand une des 2 sources fire.
 * @returns Fonction de cleanup pour `useSyncExternalStore`.
 */
function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK PUBLIC
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook React — retourne le canal `last` (ou `null`) en restant
 * synchronisé entre onglets et dans l'onglet courant.
 *
 * ⚠️ **`useSyncExternalStore`** — pattern React 18+ pour lire un
 *    store EXTERNE (localStorage) sans `useEffect` ni flash SSR.
 *    Le 3ᵉ argument (`() => null`) est le **server snapshot** :
 *    utilisé en SSR + pendant l'hydratation, garantit un rendu
 *    identique serveur/client (pas de `Hydration failed`).
 *
 * ⚠️ **Retour `null` côté serveur ET au premier render client** —
 *    c'est normal et voulu. Le badge « Dernier utilisé » apparaît
 *    au 2ᵉ render (après `useSyncExternalStore` a lu le snapshot
 *    client). Sur un log de connexion, on accepte ce délai
 *    (quelques ms) pour éviter un flash serveur→client.
 *
 * @returns Le canal `last` (`'email'` / `'phone'` / `'google'` /
 *          `'facebook'` / `'apple'`), ou `null` si :
 *            - aucun login réussi n'a encore eu lieu ;
 *            - storage bloqué (Safari private, cookies off) ;
 *            - valeur invalide en storage (DevTools modification).
 *
 * @example Afficher un badge conditionnel
 *   ```tsx
 *   const last = useLastLoginMethod();
 *
 *   return (
 *     <FormField action={last === 'email' ? <Badge>Dernier utilisé</Badge> : null}>
 *       <EmailInput ... />
 *     </FormField>
 *   );
 *   ```
 */
export function useLastLoginMethod(): LastLoginMethod | null {
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}

// ════════════════════════════════════════════════════════════════════════════
// MUTATIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Enregistre un canal `last` (préférence DURABLE).
 *
 * ⚠️ **À appeler UNIQUEMENT après un login réussi** — voir
 *    `use-login.onSuccess` et `use-mfa-challenge.onSuccess`.
 *    JAMAIS à la soumission du form (ce serait un faux positif :
 *    l'utilisateur n'a pas encore prouvé qu'il réussit avec ce
 *    canal).
 *
 * ⚠️ **Utilisé aussi par OAuth** — après validation du callback
 *    OAuth (`/api/auth/oauth/:provider/callback` → session posée),
 *    le hook client peut appeler `rememberLastLoginMethod('google')`
 *    (ou `facebook` / `apple`) directement. Pas de flow
 *    `setPendingLoginMethod` → `confirmPendingLoginMethod` pour
 *    OAuth car il n'y a pas de "submit" intermédiaire — la
 *    navigation va directement vers `/dashboard/*`.
 *
 * ⚠️ **Dispatch `CHANGE_EVENT`** — indispensable pour que les
 *    composants abonnés DANS L'ONGLET COURANT se re-render
 *    immédiatement. Sans ça, seul un reload ou un événement
 *    `storage` (autre onglet) mettrait à jour l'UI.
 *
 * ⚠️ **Best-effort** — un throw (storage plein, Safari private) est
 *    logué en `console.warn` mais n'interrompt pas le flow. Le
 *    login réussit quand même, seul le badge est absent.
 *
 * @param method - Canal à enregistrer comme « dernier utilisé ».
 */
export function rememberLastLoginMethod(method: LastLoginMethod): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, method);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch (error) {
    console.warn('[auth/last-login-method] Unable to save preference', error);
  }
}

/**
 * Enregistre un canal `pending` (tentative EN COURS).
 *
 * ⚠️ **À appeler à la SOUMISSION du form** — voir
 *    `LoginForm.handleSubmit` avant `onSubmit(...)`. Le canal
 *    reste en `sessionStorage` jusqu'à ce que :
 *      - `use-login.onSuccess` le promeuve en `last` (via
 *        `rememberLastLoginMethod`) et le supprime ;
 *      - OU `use-mfa-challenge.onSuccess` le promeuve (via
 *        `confirmPendingLoginMethod`) ;
 *      - OU `use-login.onError` / `use-mfa-challenge.onError` le
 *        suppriment (via `clearPendingLoginMethod`).
 *
 * ⚠️ **Best-effort** — un throw n'interrompt pas le submit. Le
 *    login fonctionne, seul le badge de la prochaine visite sera
 *    absent (le `pending` n'a pas été enregistré, donc rien à
 *    promouvoir).
 *
 * @param method - Canal en cours de tentative.
 */
export function setPendingLoginMethod(method: LastLoginMethod): void {
  try {
    window.sessionStorage.setItem(PENDING_STORAGE_KEY, method);
  } catch (error) {
    console.warn('[auth/last-login-method] Unable to store pending method', error);
  }
}

/**
 * Promeut le canal `pending` en canal `last` (login réussi).
 *
 * ⚠️ **Séquence interne** :
 *      1. Lit `sessionStorage.pending`.
 *      2. Si valide, appelle `rememberLastLoginMethod(pending)` —
 *         écrit `localStorage.last` + dispatch event.
 *      3. Supprime `sessionStorage.pending` (TOUJOURS, même si
 *         l'étape 2 a échoué — le pending n'a plus de raison
 *         d'exister une fois le login validé).
 *
 * ⚠️ **Idempotent** — un appel avec `pending` absent (cas rare :
 *    MFA flow sans `setPendingLoginMethod` préalable) est un no-op
 *    silencieux. Aucun throw, aucun log WARN.
 *
 * ⚠️ **Best-effort** — un throw sur `removeItem` est logué mais
 *    n'interrompt pas la promotion (qui a déjà été tentée). Le
 *    pire cas : `pending` résiduel en `sessionStorage` jusqu'à la
 *    fermeture de l'onglet — bénin car jamais lu après promotion.
 */
export function confirmPendingLoginMethod(): void {
  try {
    const method = window.sessionStorage.getItem(PENDING_STORAGE_KEY);
    if (isLastLoginMethod(method)) {
      rememberLastLoginMethod(method);
    }
    window.sessionStorage.removeItem(PENDING_STORAGE_KEY);
  } catch (error) {
    console.warn('[auth/last-login-method] Unable to confirm pending method', error);
  }
}

/**
 * Supprime le canal `pending` SANS toucher au `last`.
 *
 * ⚠️ **À appeler en cas d'échec** — voir `use-login.onError` et
 *    `use-mfa-challenge.onError`. Le badge `last` (préférence
 *    durable) N'EST PAS modifié — l'utilisateur garde son badge
 *    du login réussi PRÉCÉDENT, ce qui est correct (il n'a pas
 *    réussi avec le nouveau canal).
 *
 * ⚠️ **Idempotent** — appel multiple = no-op. `removeItem` sur
 *    une clé absente ne throw PAS.
 *
 * ⚠️ **Best-effort** — un throw est logué mais silencieux côté UX
 *    (l'utilisateur voit son message d'erreur login, pas le WARN
 *    storage).
 */
export function clearPendingLoginMethod(): void {
  try {
    window.sessionStorage.removeItem(PENDING_STORAGE_KEY);
  } catch (error) {
    console.warn('[auth/last-login-method] Unable to clear pending method', error);
  }
}
