/**
 * Rôle : **Flow de changement de contact — Mode A (session)**.
 * Orchestre les 2 étapes côté client :
 *
 *   1. **Demande** (`stage='request'`) — affiche `<ChangeContactForm>`.
 *      L'utilisateur saisit la nouvelle valeur + `currentPassword`
 *      (si compte avec password). Sur succès du hook
 *      `useRequestContactChange()`, le flow stocke `{ newValue,
 *      expiresAt, resendAvailableAt }` + passe à l'étape 2.
 *
 *   2. **Vérification** (`stage='verify'`) — affiche
 *      `<VerifyContactChangeForm>`. L'utilisateur saisit le code
 *      6 chiffres reçu au NOUVEAU contact. Sur succès du hook
 *      `useVerifyContactChange()`, le hook **redirige automatiquement**
 *      vers `/me/security?contact_changed=<channel>` + `router.refresh()`.
 *
 * **Mode A vs Mode B** :
 *   - **Mode A** (ce flow) — session requise, le user est connecté
 *     sur son device de confiance, tape le code manuellement.
 *     Le backend **préserve la session courante** et révoque les
 *     autres.
 *   - **Mode B** (`verify-contact-change-flow.tsx`) — `@Public`,
 *     le user clique le lien `{{verifyUrl}}` du mail depuis un
 *     device potentiellement non connecté. Le backend **révoque
 *     TOUTES les sessions** (compromission suspectée).
 *
 * ⚠️ **`channel` — FIGÉ par la page** — le canal (email vs phone)
 *    est déterminé par l'URL de la page (`/me/security/email` vs
 *    `/me/security/phone`). Le flow ne permet PAS de basculer de
 *    canal entre les étapes 1 et 2 — le backend n'accepte qu'un
 *    seul canal par challenge.
 *
 * ⚠️ **`pendingBodyRef` — mémorisation du body pour resend** — à
 *    l'étape 1, l'utilisateur saisit `currentPassword`. Après succès,
 *    le form est démonté et la valeur disparaît de l'état React.
 *    Pour le bouton « Renvoyer le code » à l'étape 2, le flow doit
 *    pouvoir rejouer `request.mutate(body)` SANS redemander le
 *    password. `pendingBodyRef` stocke le body original en mémoire
 *    (PAS en localStorage — un refresh perd la valeur, ce qui est
 *    voulu : le password ne doit pas persister).
 *
 * ⚠️ **Erreur — reset au changement d'étape** — chaque `setError(null)`
 *    avant mutation évite qu'un ancien message reste affiché pendant
 *    la nouvelle tentative. Le flow n'efface PAS l'erreur en cas de
 *    succès (elle a déjà été mise à `null` au submit).
 *
 * ⚠️ **Pas de navigation dans le flow** — les 2 hooks gèrent leur
 *    propre `router.push()` sur succès. Le flow reste passif (juste
 *    state local pour l'UI).
 *
 * ⚠️ **`FormTransitionStatus` — pas utilisé ici** — les 2 stages
 *    affichent un form complet avec CTA pending. Le flow n'a pas de
 *    « transition » à montrer entre les étapes (le changement est
 *    instantané à l'écran, l'utilisateur voit le nouveau form
 *    apparaître).
 *
 * Dépend de :
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useCallback`, `useRef`, `useState`)
 *   - `@/components/auth/change-contact-form` (`ChangeContactForm`,
 *     `ChangeContactChannel`)
 *   - `@/components/auth/verify-contact-change-form`
 *     (`VerifyContactChangeForm`)
 *   - `@/components/form/form-alert` (`FormAlertValue`)
 *   - `@/features/auth/hooks/auth/use-contact-change`
 *     (`useRequestContactChange`, `useVerifyContactChange`)
 *   - `@/lib/api/errors` (`toApiError`, `getErrorMessage`,
 *     `getErrorCode`)
 *   - `@workspace/contracts` (`RequestContactChangeRequest`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/security/email/page.tsx`
 *   - `app/[locale]/(app)/me/security/phone/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges, user_sessions)
 *   - `0019_channels_security` (contact_change purpose, TTL challenge)
 */

'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

import type { RequestContactChangeRequest } from '@workspace/contracts';

import {
  ChangeContactForm,
  type ChangeContactChannel,
} from '@/components/auth/change-contact-form';
import { VerifyContactChangeForm } from '@/components/auth/verify-contact-change-form';
import type { FormAlertValue } from '@/components/form/form-alert';
import {
  useRequestContactChange,
  useVerifyContactChange,
} from '@/features/auth/hooks/auth/use-contact-change';
import { getHttpErrorMessageKey, toApiError } from '@/lib/api/errors';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Étape courante du flow.
 *
 *   - `'request'` — saisie de la nouvelle valeur + password (étape 1) ;
 *   - `'verify'` — saisie du code 6 chiffres reçu (étape 2A).
 */
type Stage = 'request' | 'verify';

/**
 * Données de la demande en attente de vérification — stockées après
 * succès de l'étape 1.
 *
 * ⚠️ **`newValue` en clair** — pas de masquage ici (le form de
 *    vérification se charge du masquage à l'affichage, via
 *    `maskContact()`).
 *
 * ⚠️ **`resendAvailableAt` — ISO 8601** — sert au cooldown du bouton
 *    « Renvoyer ». Mise à jour après chaque renvoi réussi.
 */
interface PendingChange {
  /** Nouvelle valeur en cours de vérification (email ou phone). */
  newValue: string;
  /** Date d'expiration du code (ISO 8601, TTL 15 min). */
  expiresAt: string;
  /** Date de réactivation du bouton renvoyer (ISO 8601, cooldown 60 s). */
  resendAvailableAt: string;
}

/**
 * Props du `<ChangeContactFlow>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le flow est monté
 *    dans 2 pages distinctes (email + phone) avec des props figées
 *    par le Server Component.
 */
export interface ChangeContactFlowProps {
  /**
   * Canal du changement — `'email'` ou `'phone'`.
   *
   * ⚠️ **FIGÉ par la page** — le flow ne permet PAS de changer de
   *    canal entre les 2 étapes. Une URL différente par canal est
   *    plus claire (intention explicite).
   */
  channel: ChangeContactChannel;

  /**
   * Valeur actuelle du canal (email ou téléphone du user, depuis
   * `session.user.email` / `session.user.phoneE164`).
   *
   * ⚠️ **`null` autorisé** — un compte créé uniquement par téléphone
   *    a `email = null`. Le bloc « valeur actuelle » est alors MASQUÉ
   *    par le form.
   */
  currentValue: string | null;

  /**
   * Le compte a-t-il un mot de passe (mode CHANGE) ou non (mode SET) ?
   *
   * ⚠️ **`session.user.passwordHash !== null`** — le flow doit être
   *    précis : `true` affiche `currentPassword`, `false` le masque.
   *    Un compte OAuth-only définit une première valeur (mode SET).
   */
  requiresPassword: boolean;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow de changement de contact — Mode A (session + code).
 *
 * @example Page `/me/security/email`
 *   ```tsx
 *   // app/[locale]/(app)/me/security/email/page.tsx
 *   export default async function EmailPage() {
 *     const session = await requireSession(locale);
 *     return (
 *       <ChangeContactFlow
 *         channel="email"
 *         currentValue={session.user.email}
 *         requiresPassword={session.user.passwordHash !== null}
 *       />
 *     );
 *   }
 *   ```
 *
 * @example Page `/me/security/phone`
 *   ```tsx
 *   <ChangeContactFlow
 *     channel="phone"
 *     currentValue={session.user.phoneE164}
 *     requiresPassword={session.user.passwordHash !== null}
 *   />
 *   ```
 */
export function ChangeContactFlow({
  channel,
  currentValue,
  requiresPassword,
}: ChangeContactFlowProps) {
  const apiErrorsT = useTranslations('apiErrors');

  // ── State du flow ──────────────────────────────────────────────────
  const [stage, setStage] = useState<Stage>('request');
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [error, setError] = useState<FormAlertValue>(null);

  /**
   * Body original de l'étape 1 — conservé en mémoire pour le bouton
   * « Renvoyer le code ».
   *
   * ⚠️ **Ref (pas state)** — le ref survit aux re-renders sans
   *    déclencher de nouvelle render (pas de dépendance circulaire
   *    avec `onSuccess` du hook).
   *
   * ⚠️ **Ne PAS persister** — un refresh de page doit forcer le
   *    user à ressaisir `currentPassword` (pas de leak sur
   *    localStorage).
   */
  const pendingBodyRef = useRef<RequestContactChangeRequest | null>(null);

  // ══════════════════════════════════════════════════════════════════════
  // HOOK 1 — Demande (étape 1)
  // ══════════════════════════════════════════════════════════════════════

  const request = useRequestContactChange({
    onSuccess: (data) => {
      const body = pendingBodyRef.current;
      if (!body) return;

      const newValue = body.channel === 'email' ? body.newEmail : body.newPhoneE164;
      if (!newValue) {
        setError(apiErrorsT('requestNotProcessed'));
        return;
      }

      setPending({
        newValue,
        expiresAt: data.expiresAt,
        resendAvailableAt: data.resendAvailableAt,
      });
      setStage('verify');
    },
    onError: (raw) => {
      const apiErr = toApiError(raw);

      // 5xx — message générique traduit côté frontend.
      if (apiErr.status >= 500) {
        const messageKey = getHttpErrorMessageKey(apiErr);
        setError(
          apiErrorsT(
            messageKey === 'databaseUnavailable'
              ? 'databaseUnavailable'
              : messageKey === 'serviceUnavailable'
                ? 'serviceUnavailable'
                : 'unexpectedError',
          ),
        );
        return;
      }

      // 400 avec erreurs par champ — passer l'ApiError complet
      // pour que le form affiche les `errors[]` (path + message).
      if (apiErr.status === 400 && apiErr.problem.errors?.length) {
        setError(apiErr);
        return;
      }

      // 400/401/409 sans erreurs par champ — passer l'ApiError.
      // Le form (`<FormError>`) affiche `problem.detail`.
      setError(apiErr);
    },
  });

  // ══════════════════════════════════════════════════════════════════════
  // HOOK 2 — Vérification (étape 2A, session)
  // ══════════════════════════════════════════════════════════════════════

  const verify = useVerifyContactChange({
    // ⚠️ Le hook fait `router.push` + `router.refresh` sur succès.
    // Aucune action à faire côté flow (le composant va être démonté).

    onError: (raw) => {
      const apiErr = toApiError(raw);

      if (apiErr.status >= 500) {
        const messageKey = getHttpErrorMessageKey(apiErr);
        setError(
          apiErrorsT(
            messageKey === 'databaseUnavailable'
              ? 'databaseUnavailable'
              : messageKey === 'serviceUnavailable'
                ? 'serviceUnavailable'
                : 'unexpectedError',
          ),
        );
        return;
      }

      // Toutes les autres erreurs (challenge_invalid, attempts_exceeded)
      // sont passées brutes — le form traduit ou affiche le detail.
      setError(apiErr);
    },
  });

  // ══════════════════════════════════════════════════════════════════════
  // HANDLERS
  // ══════════════════════════════════════════════════════════════════════

  /**
   * Soumission étape 1 — stocke le body + déclenche la mutation.
   *
   * ⚠️ **Reset erreur** avant mutation — évite qu'un ancien message
   *    reste visible pendant la nouvelle requête.
   *
   * ⚠️ **`pendingBodyRef` mis à jour AVANT `mutate`** — le hook
   *    `onSuccess` (asynchrone) le lira pour construire `pending`.
   */
  const handleRequestSubmit = useCallback(
    (body: RequestContactChangeRequest) => {
      setError(null);
      pendingBodyRef.current = body;
      request.mutate(body);
    },
    [request],
  );

  /**
   * Soumission étape 2A — envoie le code à vérifier.
   *
   * ⚠️ **Le hook gère le redirect + refresh** — pas d'action
   *    supplémentaire côté flow.
   */
  const handleVerifySubmit = useCallback(
    ({ code }: { code: string }) => {
      setError(null);
      verify.mutate({ code });
    },
    [verify],
  );

  /**
   * Renvoi du code — rejoue l'étape 1 avec le MÊME body.
   *
   * ⚠️ **`pendingBodyRef`** — conserve `currentPassword` du premier
   *    submit pour ne pas redemander le password à l'utilisateur.
   *
   * ⚠️ **Si `pendingBodyRef` est null** — cas anormal (le flow est en
   *    `stage='verify'` mais le body n'a pas été mémorisé — ne devrait
   *    pas arriver). On reste en `verify` sans rien faire.
   */
  const handleResend = useCallback(() => {
    const body = pendingBodyRef.current;
    if (!body) return;

    setError(null);
    request.mutate(body);
  }, [request]);

  /**
   * Fermeture manuelle de l'erreur (X de la bannière).
   */
  const handleDismiss = useCallback(() => {
    setError(null);
  }, []);

  // ══════════════════════════════════════════════════════════════════════
  // RENDU
  // ══════════════════════════════════════════════════════════════════════

  // ── Étape 1 — demande ────────────────────────────────────────────────
  if (stage === 'request') {
    return (
      <ChangeContactForm
        channel={channel}
        currentValue={currentValue}
        requiresPassword={requiresPassword}
        onSubmit={handleRequestSubmit}
        isPending={request.isPending}
        error={error}
        onDismiss={handleDismiss}
      />
    );
  }

  // ── Étape 2A — vérification ─────────────────────────────────────────
  //
  // ⚠️ **`pending` null impossible ici** — `setStage('verify')` est
  //    toujours couplé à `setPending(...)` dans `onSuccess`. Si React
  //    a un désync transitoire (batching), on garde le form en
  //    pending jusqu'au prochain render. Le fallback ci-dessous
  //    protège contre un bug hypothétique.
  if (!pending) {
    // Fallback défensif — ne devrait jamais s'exécuter.
    return null;
  }

  return (
    <VerifyContactChangeForm
      channel={channel}
      newValue={pending.newValue}
      resendAvailableAt={pending.resendAvailableAt}
      onSubmit={handleVerifySubmit}
      onResend={handleResend}
      isPending={verify.isPending}
      isResendPending={request.isPending}
      error={error}
      onDismiss={handleDismiss}
    />
  );
}

ChangeContactFlow.displayName = 'ChangeContactFlow';
