/**
 * Rôle : **Orchestrateur du changement de mot de passe** — enveloppe
 * `<ChangePasswordForm>` et délègue à `useChangePassword`. Gère :
 *
 *   1. **État local** — `mode` (`'change'` | `'set'`), `error`, `info`,
 *      `success`. Le flow est le **seul propriétaire** de ces états —
 *      le form est présentation pure.
 *
 *   2. **Auto-détection du mode** — au 1er submit, le backend
 *      distingue SET (compte OAuth-only) et CHANGE (compte avec
 *      password) par un 400 spécifique :
 *        - `auth.password_change_invalid` → le user n'a PAS de mot
 *          de passe mais on a envoyé `currentPassword` → bascule en
 *          `mode='set'` + bannière info ;
 *        - `auth.password_change_required` → le user a un mot de
 *          passe mais on n'a PAS envoyé `currentPassword` → bascule
 *          en `mode='change'` + bannière info.
 *      **Aucun flag backend `hasPassword` n'est nécessaire** — la
 *      détection se fait sur le retour réel, une fois.
 *
 *   3. **Gestion succès** — `useChangePassword.onSuccess` reçoit
 *      `{ wasFirstPassword, sessionsRevoked }`. Le flow stocke ces
 *      données dans `success` pour que le form affiche la bannière
 *      verte avec le bon message (premier password vs modification).
 *
 *   4. **Reset des bannières** — avant chaque `mutate`, le flow
 *      remet `error`, `info` et `success` à `null`. Évite un
 *      chevauchement visuel (ex. bannière succès + nouvelle erreur).
 *
 * **Différences avec les flows auth (login, register, reset)** :
 *
 *   - **PAS de `router.push` sur succès** — l'user reste sur la page
 *     pour lire la bannière verte. Aucune redirection (contrairement
 *     au reset password qui redirige vers `/login?reset=1`).
 *   - **PAS de `router.refresh()`** — le profil user (`/v1/me`) n'est
 *     PAS modifié (le hash password n'est pas exposé dans
 *     `UserResponse`). Inutile de re-fetch le RSC.
 *   - **PAS de `setSession` / `setQueryData`** — `AuthProvider` reste
 *     inchangé (ni le user, ni les orgs, ni les permissions ne
 *     changent).
 *
 * ⚠️ **Auto-détection vs lien manuel** — deux mécanismes coexistent :
 *      - **`onSwitchMode`** — l'user clique explicitement « En définir
 *        un » / « Le modifier » ;
 *      - **auto-détection** — sur erreur spécifique, le flow bascule
 *        tout seul + affiche une bannière info.
 *    Les deux convergent vers le même `setMode(...)`. Le lien manuel
 *    est utile pour un user qui SAIT qu'il n'a pas de mot de passe
 *    (évite un round-trip + un flash d'erreur).
 *
 * ⚠️ **`mode` — closure stale dans `useChangePassword.onError`** —
 *    `useMutation` capture `options` à sa création. Si on lit `mode`
 *    dans `onError`, la valeur serait celle du 1er render. Solution :
 *    le flow ne lit PAS `mode` dans `onError` — il décide uniquement
 *    sur `code` (voir ci-dessous, la logique par code est
 *    auto-suffisante).
 *
 * ⚠️ **Pas de `useCallback` sur `handleSubmit`** — le hook
 *    `useChangePassword` est créé au render, ses callbacks
 *    (`onSuccess` / `onError`) capturent le `setState` stable. Un
 *    `useCallback` sur `handleSubmit` obligerait à dépendre du hook
 *    qui change à chaque render — pire que sans. Le composant étant
 *    déjà `'use client'`, `mutate` est stable côté React Query.
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useState`)
 *   - `@/components/auth/change-password-form`
 *     (`ChangePasswordForm`, `ChangePasswordFormValues`,
 *     `ChangePasswordFormSuccess`, `ChangePasswordMode`)
 *   - `@/features/auth/hooks/auth/use-change-password`
 *     (`useChangePassword`, `ChangePasswordResult`)
 *   - `@/lib/api/errors` (`getErrorCode`, `getErrorMessage`, `toApiError`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/security/password/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users.password_hash)
 *   - `0019_channels_security` (sessions revocation)
 */

'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';

import type { FormAlertValue } from '@/components/form/form-alert';
import {
  ChangePasswordForm,
  type ChangePasswordFormSuccess,
  type ChangePasswordFormValues,
  type ChangePasswordMode,
} from '@/components/auth/change-password-form';
import { useChangePassword } from '@/features/auth/hooks/auth/use-change-password';
import { getErrorCode, toApiError } from '@/lib/api/errors';

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow de changement de mot de passe — auto-détection du mode + gestion
 * succès/erreur.
 *
 * @example Page settings
 *   ```tsx
 *   // app/[locale]/(app)/me/security/password/page.tsx
 *   <ChangePasswordFlow />
 *   ```
 */
export function ChangePasswordFlow() {
  const t = useTranslations('auth.changePassword');

  // ── State contrôlé localement ────────────────────────────────────
  const [mode, setMode] = useState<ChangePasswordMode>('change');
  const [error, setError] = useState<FormAlertValue>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [success, setSuccess] = useState<ChangePasswordFormSuccess | null>(null);

  // ── Hook de mutation ─────────────────────────────────────────────
  const change = useChangePassword({
    onSuccess: (data) => {
      setSuccess({
        wasFirstPassword: data.wasFirstPassword,
        sessionsRevoked: data.sessionsRevoked,
      });
      setError(null);
      setInfo(null);
    },

    onError: (raw) => {
      const err = toApiError(raw);
      const code = getErrorCode(err);

      // ── Cas 1 — compte SANS password (SET détecté) ────────────────
      //
      // `auth.password_change_invalid` : l'user a envoyé un
      // `currentPassword` mais le backend n'a pas de hash en DB.
      // → bascule en mode 'set' + bannière info.
      if (code === 'auth.password_change_invalid') {
        setMode('set');
        setError(null);
        setInfo(t('modeSwitch.autoDetectedSet'));
        setSuccess(null);
        return;
      }

      // ── Cas 2 — compte AVEC password (CHANGE détecté) ─────────────
      //
      // `auth.password_change_required` : l'user a omis
      // `currentPassword` mais le backend exige un hash existant.
      // → bascule en mode 'change' + bannière info.
      if (code === 'auth.password_change_required') {
        setMode('change');
        setError(null);
        setInfo(t('modeSwitch.autoDetectedChange'));
        setSuccess(null);
        return;
      }

      // ── Cas 3 — autre erreur (invalid_credentials, password_weak…) ─
      setError(err);
      setInfo(null);
      setSuccess(null);
    },
  });

  // ── Soumission ────────────────────────────────────────────────────
  const handleSubmit = (values: ChangePasswordFormValues) => {
    setError(null);
    setInfo(null);
    setSuccess(null);
    change.mutate(values);
  };

  // ── Bascule manuelle de mode (lien) ───────────────────────────────
  const handleSwitchMode = () => {
    setMode((m) => (m === 'change' ? 'set' : 'change'));
    setError(null);
    setInfo(null);
    setSuccess(null);
  };

  // ── Rendu ─────────────────────────────────────────────────────────
  return (
    <ChangePasswordForm
      mode={mode}
      onSubmit={handleSubmit}
      isPending={change.isPending}
      error={error}
      onDismiss={() => setError(null)}
      info={info}
      success={success}
      onSwitchMode={handleSwitchMode}
    />
  );
}

ChangePasswordFlow.displayName = 'ChangePasswordFlow';
