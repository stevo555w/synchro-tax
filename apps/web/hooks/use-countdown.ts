/**
 * Rôle : **Hook `useCountdown`** — compte à rebours live (1 tick/s),
 * re-render chaque seconde jusqu'à 0. Utilisé par les 3 formulaires
 * OTP pour afficher le temps restant et piloter le cooldown du
 * bouton "Renvoyer".
 *
 * ⚠️ **Pas de `setInterval` permanent** — le timer s'arrête à 0
 *    (pas de re-render après expiration). Évite la consommation CPU
 *    inutile quand le compte est écoulé.
 *
 * ⚠️ **Reset via `targetIso`** — quand la prop change (nouveau
 *    `resendAvailableAt` après un resend réussi), le hook recalcule
 *    le countdown à partir de la nouvelle valeur.
 *
 * ⚠️ **SSR-safe** — au premier render (server), `remaining` = valeur
 *    initiale calculée depuis `targetIso`. Hydratation identique
 *    (le calcul est déterministe côté serveur et client).
 *
 * Dépend de : `react` (`useEffect`, `useState`).
 *
 * Utilisé par :
 *   - `components/auth/verify-form.tsx`
 *   - `components/auth/mfa-challenge-form.tsx`
 *   - `components/auth/verify-reset-code-form.tsx`
 */

'use client';

import { useEffect, useState } from 'react';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options du hook `useCountdown`.
 */
export interface UseCountdownOptions {
  /**
   * Timestamp ISO 8601 cible (`expiresAt` ou `resendAvailableAt`).
   * `undefined` / `null` → `remaining = 0`, pas de timer lancé.
   */
  targetIso?: string | null;
  /**
   * Callback appelé UNE FOIS quand `remaining` atteint 0 (transition
   * > 0 → 0). Utile pour auto-clear un state, jouer un son, etc.
   */
  onExpire?: () => void;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Calcule les secondes restantes depuis `targetIso` jusqu'à
 * `Date.now()`. Retourne 0 si absent ou dépassé.
 */
function computeRemaining(targetIso: string | null | undefined): number {
  if (!targetIso) return 0;
  const ts = Date.parse(targetIso);
  if (!Number.isFinite(ts)) return 0;
  return Math.max(0, Math.ceil((ts - Date.now()) / 1000));
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Compte à rebours live en secondes.
 *
 * @param options - `{ targetIso?, onExpire? }`.
 * @returns Nombre de secondes restantes (`0` si expiré / pas de cible).
 *
 * @example Compte à rebours du bouton "Renvoyer"
 *   ```tsx
 *   const remaining = useCountdown({ targetIso: resendAvailableAt });
 *   <button disabled={remaining > 0}>
 *     {remaining > 0 ? `Renvoyer dans ${remaining}s` : 'Renvoyer'}
 *   </button>
 *   ```
 *
 * @example Auto-redirect à expiration du challenge
 *   ```tsx
 *   useCountdown({
 *     targetIso: challenge.expiresAt,
 *     onExpire: () => router.replace('/password/forgot'),
 *   });
 *   ```
 */
export function useCountdown({ targetIso, onExpire }: UseCountdownOptions = {}): number {
  const [remaining, setRemaining] = useState<number>(() => computeRemaining(targetIso));

  useEffect(() => {
    // ── Recalcul immédiat quand la cible change ────────────────────
    const initial = computeRemaining(targetIso);
    setRemaining(initial);

    // ── Pas de timer si déjà expiré / pas de cible ─────────────────
    if (initial === 0) {
      if (targetIso) onExpire?.();
      return;
    }

    // ── Tick chaque seconde jusqu'à 0 ──────────────────────────────
    const id = window.setInterval(() => {
      const next = computeRemaining(targetIso);
      setRemaining(next);
      if (next === 0) {
        window.clearInterval(id);
        onExpire?.();
      }
    }, 1000);

    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIso]);

  return remaining;
}
