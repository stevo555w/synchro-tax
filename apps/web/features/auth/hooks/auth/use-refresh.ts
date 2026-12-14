/**
 * Rôle : Hook **refresh orchestré multi-onglets** — prolonge la session
 * courante via `authApi.refresh()` (rotation de cookie httpOnly
 * `guc_session` côté backend). Coordination via **Web Locks API**
 * (atomicité native) avec fallback `BroadcastChannel` pour synchroniser
 * les onglets.
 *
 * **Architecture** :
 *
 *   1. **Leader-election via `navigator.locks`** — UN SEUL onglet
 *      exécute le refresh. Les autres reçoivent `lock === null` et
 *      skip (pas de queue, `ifAvailable: true`). Empêche la course
 *      de deux refresh simultanés qui invalideraient chacun le
 *      token de l'autre.
 *
 *   2. **BroadcastChannel** — après un refresh réussi (ou une
 *      session détectée morte), l'onglet leader broadcast à ses
 *      pairs. Les autres tabs reçoivent le message et réagissent
 *      (session-dead → logout propre ; refreshed → no-op, le cookie
 *      est déjà partagé par le navigateur).
 *
 *   3. **`scheduleRefresh(expiresAt)`** — programme un refresh
 *      proactif à ~80 % du TTL (`expiresAt - 20 %`), avant
 *      expiration. Après une rotation, l'échéance du prochain timer
 *      vient directement de la réponse du backend.
 *
 * ⚠️ **Pourquoi un refresh proactif** — le TTL serveur reste limité
 *    (`SESSION_TTL_SECONDS`, 24h par défaut). Le cookie est conservé
 *    jusqu'à 7 jours après cette échéance pour permettre une reprise
 *    contrôlée après une indisponibilité, sans prolonger les droits
 *    d'une session révoquée.
 *
 * ⚠️ **Rotation de token = anti-fixation** — `authApi.refresh()`
 *    appelle `POST /v1/auth/refresh` qui `UPDATE user_sessions SET
 *    token_hash = <new>`, invalidant l'ancien token immédiatement.
 *    Le BFF re-pose `Set-Cookie: guc_session=<new>` → le navigateur
 *    remplace l'ancien cookie. Sans rotation, un token volé
 *    resterait valide jusqu'à `expires_at` (24h).
 *
 * ⚠️ **Pourquoi Web Locks > `localStorage` mutex** — un pattern
 *    `localStorage.getItem` + `setItem` a une race window de quelques
 *    ms (get-then-set non atomique). Deux onglets dans la même
 *    fenêtre déclencheraient 2 refresh simultanés → le 2ᵉ échoue
 *    avec 401 (token déjà tourné par le 1er) → mauvais UX (redirect
 *    /login forcé). `navigator.locks.request(..., { ifAvailable: true })`
 *    est atomique au niveau navigateur — un seul onglet obtient
 *    `lock !== null`.
 *
 * ⚠️ **Fallback sans Web Locks** — Safari < 15.4 et navigateurs
 *    anciens ne supportent pas `navigator.locks`. Dans ce cas, on
 *    exécute `doRefresh()` sans lock → risque de double-refresh.
 *    Atténué par `BroadcastChannel` (le 2ᵉ onglet reçoit
 *    `session-dead` et se synchronise) mais pas parfait. À noter
 *    dans la doc utilisateur (V2 pourrait utiliser un fallback
 *    `localStorage` avec TTL 30s).
 *
 * ⚠️ **`invalidateQueries(authKeys.me())` après succès** — le profil
 *    (`/v1/me`) ne DEVRAIT pas changer après refresh (seul `expiresAt`
 *    change côté serveur, invisible côté client), mais c'est défensif
 *    au cas où le backend met à jour `lastSeenAt` ou `lastLoginAt`.
 *    Coût : 1 re-fetch par cycle de refresh (24h), négligeable.
 *
 * ⚠️ **`clearSession()` + redirect sur 401** — si le backend renvoie
 *    401 `auth.session_required` (session expirée côté serveur,
 *    révoquée par admin, ou token révoqué), on force le logout :
 *      - `clearSession()` — reset `AuthProvider`
 *      - `queryClient.clear()` — wipe cache (pas de données orphelines)
 *      - `router.push('/login')` + `router.refresh()` — navigation
 *      - broadcast `session-dead` — les autres onglets se synchronisent
 *
 * ⚠️ **`Promise<void>` retourné par `performRefresh()`** — pas besoin
 *    d'attendre le résultat côté appelant (fire-and-forget intentionnel).
 *    Le succès programme le prochain cycle depuis le nouvel `expiresAt`
 *    reçu; les erreurs transitoires programment une nouvelle tentative.
 *
 * ⚠️ **Pas de retry sur `transient-error`** — le prochain `setTimeout`
 *    (via `scheduleRefresh`) réessaiera au cycle suivant. Ajouter un
 *    retry immédiat créerait une boucle si le backend est down
 *    pendant plusieurs minutes. Log warn + laisser le schedule gérer.
 *
 * ⚠️ **401 sur `/api/auth/refresh`** — toute réponse 401 est terminale
 *    pour ce refresh. `SessionGuard` peut renvoyer un 401 générique sans
 *    `ErrorCode.AUTH_SESSION_REQUIRED`; le statut HTTP reste l'indicateur
 *    fiable que la session doit être abandonnée.
 *
 * Dépend de :
 *   - `@tanstack/react-query` (`useQueryClient`)
 *   - `next/navigation` (`useRouter`)
 *   - `react` (`useCallback`, `useEffect`, `useRef`)
 *   - `@/features/auth/api/api` (`authApi.refresh`)
 *   - `@/lib/api/errors` (`ErrorCode`, `getErrorCode`,
 *     `getErrorMessage`, `toApiError`)
 *   - `@/lib/state/query-keys` (`authKeys.me`)
 *   - `@/providers/auth-provider` (`useAuth().clearSession`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/layout.tsx` — `scheduleRefresh(session.expiresAt)`
 *     dans un `useEffect` qui watch `session.expiresAt`
 *   - `providers/refresh-provider.tsx` (V2 optionnel — wrappe
 *     `scheduleRefresh` + `visibilitychange` handler pour re-schedule
 *     après un retour d'onglet)
 *
 * Migrations d'origine :
 *   - `0002_identity` (user_sessions.token_hash, expires_at)
 */

'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef } from 'react';

import { authApi } from '@/features/auth/api/api';
import { ErrorCode, getErrorCode, getErrorMessage, toApiError } from '@/lib/api/errors';
import { authKeys } from '@/lib/state/query-keys';
import { useAuth } from '@/providers/auth-provider';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Nom du BroadcastChannel — utilisé par TOUS les onglets du domaine
 * pour se synchroniser.
 */
const BROADCAST_CHANNEL_NAME = 'guc:refresh';

/**
 * Nom du verrou Web Locks — utilisé par TOUS les onglets du domaine
 * pour élire un leader unique.
 */
export const SESSION_REFRESH_LOCK_NAME = 'guc:refresh';

/**
 * Intervalle de retry après une erreur transitoire (60s).
 */
const MIN_REFRESH_DELAY_MS = 60_000;

/**
 * Une session dans cette fenêtre est renouvelée immédiatement, notamment
 * au retour d'un onglet suspendu.
 */
const REFRESH_WINDOW_MS = 5 * 60_000;

/**
 * Ratio du TTL pour déclencher le refresh proactif — 80 % du TTL.
 * Marge de 20 % (ex. 4h 48min pour un TTL de 24h) pour absorber
 * les latences réseau et les pauses de l'utilisateur.
 */
const REFRESH_RATIO = 0.8;

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Résultat d'une tentative de refresh — permet au caller de savoir
 * ce qui s'est passé sans capturer d'exception.
 *
 * ⚠️ **`skipped`** = un autre onglet a le lock. Pas d'erreur, juste
 *    pas de travail à faire ici.
 */
type RefreshOutcome =
  | { kind: 'success'; expiresAt: string }
  | { kind: 'skipped'; reason: 'another-tab-refreshing' }
  | { kind: 'session-dead' }
  | { kind: 'transient-error'; error: unknown };

/**
 * Message broadcasté entre onglets.
 */
type BroadcastMessage = { type: 'refreshed'; at: number } | { type: 'session-dead'; at: number };

/**
 * Résultat de `useRefresh()` — actions + helpers.
 */
export interface UseRefreshResult {
  /**
   * Programme un refresh proactif à ~80 % du TTL restant.
   *
   * ⚠️ **Idempotent** — appels successifs annulent le timer précédent.
   *    Utiliser `useEffect(() => scheduleRefresh(session.expiresAt),
   *    [session?.expiresAt])` pour re-scheduler sur chaque changement.
   */
  scheduleRefresh: (expiresAt: string) => void;
  /**
   * Déclenche un refresh IMMÉDIAT (sans attendre le timer).
   *
   * ⚠️ **Usage** — bouton "Rafraîchir ma session" (rare), ou
   *    handler `visibilitychange` (V2) quand l'utilisateur revient
   *    sur l'onglet et que le TTL est proche de l'expiration.
   */
  performRefresh: () => Promise<void>;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Calcule le délai avant le prochain refresh proactif.
 *
 * @param expiresAtIso - Date ISO 8601 d'expiration de la session.
 * @returns Délai en ms; une session proche de l'expiration est renouvelée
 *          immédiatement afin de préserver une marge avant son échéance.
 */
function computeRefreshDelay(expiresAtIso: string): number {
  const expiresAtMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expiresAtMs)) return MIN_REFRESH_DELAY_MS;
  const ttlMs = expiresAtMs - Date.now();
  if (ttlMs <= REFRESH_WINDOW_MS) return 0;
  return Math.floor(ttlMs * REFRESH_RATIO);
}

/**
 * Broadcast un message aux autres onglets du domaine.
 *
 * ⚠️ **No-op si `BroadcastChannel` indisponible** — SSR, Workers,
 *    tests Node. Défense en profondeur.
 */
function broadcast(message: BroadcastMessage): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.postMessage(message);
    channel.close();
  } catch {
    // BroadcastChannel peut throw en cas de QuotaExceeded ou
    // de contexte restrictif — on ignore (best-effort).
  }
}

export function broadcastSessionRefreshed(): void {
  broadcast({ type: 'refreshed', at: Date.now() });
}

export function broadcastSessionDead(): void {
  broadcast({ type: 'session-dead', at: Date.now() });
}

/**
 * Exécute `authApi.refresh()` et normalise le résultat.
 */
async function runRefresh(): Promise<RefreshOutcome> {
  try {
    const response = await authApi.refresh();
    return { kind: 'success', expiresAt: response.session.expiresAt };
  } catch (raw) {
    const err = toApiError(raw);
    const code = getErrorCode(err);

    // 401 — session morte, même si le filtre backend n'ajoute pas de code.
    if (err.status === 401 || code === ErrorCode.AUTH_SESSION_REQUIRED) {
      return { kind: 'session-dead' };
    }

    // Autre erreur (network, 5xx, BFF) — transitoire.
    return { kind: 'transient-error', error: err };
  }
}

/**
 * Tente un refresh protégé par Web Locks (leader-election).
 *
 * ⚠️ **Web Locks** — si disponible, un seul onglet obtient le lock
 *    (`lock !== null`), les autres reçoivent `null` immédiatement
 *    (pas de queue). Le travail DOIT être exécuté dans le callback
 *    pour que le lock soit maintenu pendant toute la durée du
 *    refresh.
 *
 * ⚠️ **Fallback sans Web Locks** — Safari < 15.4, navigateurs
 *    anciens. On exécute `runRefresh()` directement (risque de
 *    double-refresh atténué par BroadcastChannel).
 */
async function tryRefreshWithLock(): Promise<RefreshOutcome> {
  // Web Locks API disponible ?
  const nav =
    typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }) : null;

  if (nav?.locks) {
    let outcome: RefreshOutcome = {
      kind: 'skipped',
      reason: 'another-tab-refreshing',
    };

    await nav.locks.request(SESSION_REFRESH_LOCK_NAME, { ifAvailable: true }, async (lock) => {
      if (!lock) {
        // Un autre onglet a le lock — on skip.
        return;
      }
      // On est leader — exécute le refresh.
      outcome = await runRefresh();
    });

    return outcome;
  }

  // Fallback : pas de Web Locks. Exécute directement.
  return runRefresh();
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Hook de refresh orchestré multi-onglets.
 *
 * @returns `{ scheduleRefresh, performRefresh }`.
 *
 * @example Montage dans le layout serveur (via un wrapper client)
 *   ```tsx
 *   // app/[locale]/(app)/layout.tsx (Server Component)
 *   // ⚠️ Ne peut PAS appeler useRefresh directement — passer par
 *   //     un Client Component wrapper.
 *
 *   // app/[locale]/(app)/refresh-mount.tsx (Client Component)
 *   'use client';
 *   import { useEffect } from 'react';
 *   import { useAuth } from '@/providers/auth-provider';
 *   import { useRefresh } from '@/features/auth/hooks/auth/use-refresh';
 *
 *   export function RefreshMount() {
 *     const { session } = useAuth();
 *     const { scheduleRefresh } = useRefresh();
 *     useEffect(() => {
 *       if (session?.expiresAt) scheduleRefresh(session.expiresAt);
 *     }, [session?.expiresAt, scheduleRefresh]);
 *     return null;
 *   }
 *   ```
 *
 *   ```tsx
 *   // app/[locale]/(app)/layout.tsx (retour)
 *   <RefreshMount />
 *   ```
 *
 * @example Rafraîchir manuellement (bouton debug)
 *   ```tsx
 *   'use client';
 *   const { performRefresh } = useRefresh();
 *   return <button onClick={() => performRefresh()}>Forcer refresh</button>;
 *   ```
 */
export function useRefresh(): UseRefreshResult {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { clearSession } = useAuth();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expiresAtRef = useRef<string | null>(null);
  const performRefreshRef = useRef<() => Promise<void>>(() => Promise.resolve());

  // ══════════════════════════════════════════════════════════════════════════
  // PERFORM REFRESH — action principale
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Exécute un refresh immédiat (avec leader-election + broadcast).
   *
   * ⚠️ **`Promise<void>`** — le résultat n'intéresse pas le caller
   *    (background). Toutes les issues (succès, session-dead,
   *    transient-error) sont gérées en interne.
   */
  const performRefresh = useCallback(async (): Promise<void> => {
    function scheduleRetry() {
      const expiresAt = expiresAtRef.current;
      if (!expiresAt) return;

      const remainingMs = new Date(expiresAt).getTime() - Date.now();
      if (remainingMs <= 1_000) return;

      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(
        () => void performRefreshRef.current(),
        Math.min(MIN_REFRESH_DELAY_MS, remainingMs - 1_000),
      );
    }

    const outcome = await tryRefreshWithLock();

    switch (outcome.kind) {
      // ── 1. Succès — cache invalide + broadcast ─────────────────────
      case 'success': {
        expiresAtRef.current = outcome.expiresAt;
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(
          () => void performRefreshRef.current(),
          computeRefreshDelay(outcome.expiresAt),
        );

        // ⚠️ **Invalidation défensive** — le profil ne devrait pas
        //    changer après refresh, mais safe si le backend met à
        //    jour `lastSeenAt` / `lastLoginAt`.
        //
        // ⚠️ **`void`** — pas d'attente (fire-and-forget). Si la
        //    query n'est pas montée, `invalidateQueries` est un no-op.
        void queryClient.invalidateQueries({ queryKey: authKeys.me() });
        router.refresh();

        // Notifie les autres onglets (no-op pour eux — cookie partagé).
        broadcastSessionRefreshed();
        break;
      }

      // ── 2. Session morte — logout forcé + broadcast ────────────────
      case 'session-dead': {
        console.warn('[use-refresh] session expirée/révoquée — logout forcé');
        clearSession();
        queryClient.clear();
        expiresAtRef.current = null;
        if (timerRef.current) clearTimeout(timerRef.current);
        router.push('/login');
        router.refresh();
        broadcastSessionDead();
        break;
      }

      // ── 3. Skip (un autre onglet refresh) — no-op ──────────────────
      case 'skipped': {
        // Rien à faire — l'autre onglet va broadcast `refreshed` ou
        // `session-dead`, on sera synchronisé par le listener ci-dessous.
        scheduleRetry();
        break;
      }

      // ── 4. Transient error — retry avant expiration ────────────────
      case 'transient-error': {
        console.warn(
          '[use-refresh] erreur transitoire (nouvel essai planifié):',
          getErrorMessage(outcome.error),
        );
        scheduleRetry();
        break;
      }
    }
  }, [router, queryClient, clearSession]);

  useEffect(() => {
    performRefreshRef.current = performRefresh;
  }, [performRefresh]);

  // ══════════════════════════════════════════════════════════════════════════
  // SCHEDULE REFRESH — programme le prochain cycle
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Programme un refresh proactif à ~80 % du TTL restant.
   *
   * ⚠️ **Idempotent** — annule le timer précédent, programme le nouveau.
   *    Appeler à chaque changement de `session.expiresAt` (via
   *    `useEffect` dans le wrapper).
   */
  const scheduleRefresh = useCallback(
    (expiresAt: string): void => {
      expiresAtRef.current = expiresAt;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      const delay = computeRefreshDelay(expiresAt);
      timerRef.current = setTimeout(() => {
        void performRefresh();
      }, delay);
    },
    [performRefresh],
  );

  // ══════════════════════════════════════════════════════════════════════════
  // BROADCAST LISTENER — synchronisation multi-onglets
  // ══════════════════════════════════════════════════════════════════════════

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;

    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    const handleMessage = (event: MessageEvent<BroadcastMessage>): void => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      // ── Un autre onglet a détecté session morte ─────────────────
      //
      // ⚠️ **Sync immédiate** — pas besoin d'attendre le 401 local.
      //    On force le logout propre (évite un flash "user connecté"
      //    alors que le backend a révoqué la session).
      if (msg.type === 'session-dead') {
        clearSession();
        queryClient.clear();
        expiresAtRef.current = null;
        router.push('/login');
        router.refresh();
      }

      // Le cookie est partagé entre onglets. Recharger l'arbre RSC
      // synchronise l'échéance locale et reprogramme ce tab.
      if (msg.type === 'refreshed') router.refresh();
    };

    channel.addEventListener('message', handleMessage);
    return () => {
      channel.removeEventListener('message', handleMessage);
      channel.close();
    };
  }, [router, queryClient, clearSession]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      const expiresAt = expiresAtRef.current;
      if (
        document.visibilityState === 'visible' &&
        expiresAt &&
        new Date(expiresAt).getTime() - Date.now() <= REFRESH_WINDOW_MS
      ) {
        void performRefresh();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [performRefresh]);

  // ══════════════════════════════════════════════════════════════════════════
  // CLEANUP — annule le timer au démontage
  // ══════════════════════════════════════════════════════════════════════════

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return { scheduleRefresh, performRefresh };
}
