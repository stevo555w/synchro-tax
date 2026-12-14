/**
 * Rôle : **Flow MFA challenge** — orchestre `<MfaChallengeForm>` avec
 * le hook `useMfaChallenge`.
 *
 * **Contexte** — `useLogin` a détecté `401 auth.mfa_required` et a
 * redirigé vers `/mfa?token=<challengeToken>`. Le flow lit le token
 * depuis la **session storage** (V1.1) ou l'URL (fallback compat),
 * puis appelle `mfa.mutate({ challengeToken, totpCode })` sur submit.
 *
 * **Session guard — V1.1** :
 *
 *   1. **Priorité session** — `readChallengeSession('mfa-challenge')`
 *      retourne `{ challengeToken, expiresAt }` si présent ET non
 *      expiré. Utilise ces valeurs (écrase le fallback URL).
 *   2. **Fallback URL** — si session absente MAIS `?token=` présent,
 *      utilise le token d'URL sans `expiresAt`. Compat anciens flows
 *      login (qui ne stockaient pas encore en session).
 *   3. **Ni l'un ni l'autre** → `router.replace('/login')`. Sans
 *      token, impossible de valider un code → refaire le flow login.
 *
 * ⚠️ **MFA — pas de "resend code" possible** — le code TOTP est
 *    généré par l'app authenticator côté client. Le backend ne peut
 *    PAS renvoyer un nouveau code. Le flow NE PASSE PAS `onResend`
 *    au form → le bouton n'est pas rendu, seul le lien
 *    « Refaire la connexion » reste visible. C'est intentionnel.
 *
 * ⚠️ **Clear session sur succès** — `useMfaChallenge.onSuccess`
 *    clear la session storage avant d'afficher la timeline de succès.
 *    Le hook attend ensuite la fin de sa dernière étape avant de naviguer.
 *    Après un MFA réussi, un `router.back()` ne peut pas rejouer la page MFA
 *    (session absente → redirect `/login`).
 *
 * ⚠️ **`onInvalidCode` — PAS `onError`** — le hook `useMfaChallenge`
 *    expose 2 callbacks : `onInvalidCode(message)` et
 *    `onSuccess(data)`. Les erreurs définitives
 *    (`mfa_challenge_expired`, `user_locked`, `user_disabled`, etc.)
 *    redirigent vers `/login` en interne — AUCUN callback n'est
 *    déclenché. Seul `mfa_invalid` (code TOTP faux) remonte via
 *    `onInvalidCode` → on affiche la bannière.
 *
 * ⚠️ **Mapping `code` → `totpCode`** — le form expose `{ code }`
 *    (nom simple côté UI), le hook attend `{ challengeToken,
 *    totpCode }` (contrat backend). Le flow fait la traduction au
 *    moment du `mutate()`. Une future version pourrait exposer un
 *    toggle « code de secours » qui mapperait vers `recoveryCode`.
 *
 * ⚠️ **Countdown d'expiration — UI déléguée au form** — le flow
 *    passe `challengeExpiresAt` au form. Si `undefined` (fallback
 *    URL sans session), le form ne montre PAS de timer — le backend
 *    rejettera de toute façon avec `auth.mfa_challenge_expired` si
 *    trop vieux.
 *
 * ⚠️ **IsReady state** — au premier render, `propToken` peut être
 *    vide (URL directe sans token) OU la session peut être absente
 *    (SSR). On affiche un loader tant que `readChallengeSession` n'a
 *    pas tourné côté client. Évite un flash de form vide.
 *
 * Dépend de :
 *   - `next/navigation` (`useRouter`)
 *   - `react` (`useCallback`, `useEffect`, `useState`)
 *   - `@/components/auth/mfa-challenge-form`
 *     (`MfaChallengeForm`, `MfaChallengeFormValues`)
 *   - `@/components/auth/auth-split-layout`
 *     (`useAuthSplitLayoutSuccessMode`)
 *   - `@/components/auth/auth-success-timeline` (`AuthSuccessTimeline`)
 *   - `@/components/common/loading` (`Spinner`)
 *   - `@/features/auth/hooks/auth/use-mfa-challenge`
 *     (`useMfaChallenge`)
 *   - `@/lib/auth/challenge-session`
 *     (`readChallengeSession`, `clearChallengeSession`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/mfa/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0019_channels_security` (mfa_factors, rate limiting Redis)
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';

import type { PublicOrganizationLookup } from '@workspace/contracts';

import { AuthSuccessTimeline } from '@/components/auth/auth-success-timeline';
import { useAuthSplitLayoutSuccessMode } from '@/components/auth/auth-split-layout';
import type { FormAlertValue } from '@/components/form/form-alert';
import { FormTransitionStatus } from '@/components/form/form-transition-status';
import { Spinner } from '@/components/common/loading';
import {
  MfaChallengeForm,
  type MfaChallengeFormValues,
} from '@/components/auth/mfa-challenge-form';
import { useMfaChallenge } from '@/features/auth/hooks/auth/use-mfa-challenge';
import { clearChallengeSession, readChallengeSession } from '@/lib/auth/challenge';
import type { AuthSuccessStage } from '@/lib/auth/auth-success-transition';
import { useRouter } from '@/i18n/navigation';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<MfaChallengeFlow>`.
 */
export interface MfaChallengeFlowProps {
  /**
   * Token de challenge MFA — fallback URL.
   *
   * ⚠️ **Peut être vide** — si la session storage contient déjà le
   *    token (V1.1+), ce prop est ignoré. Il existe UNIQUEMENT pour
   *    la compat backward (anciens flows login qui poussaient le
   *    token en URL sans session storage).
   *
   * ⚠️ **Opaque** — JWT signé backend, ne PAS le décoder côté client.
   */
  challengeToken: string;

  /**
   * Organisation cible — branding (logo + displayName dans le
   * header du form) et lien retour `/login/<slug>`.
   */
  organization?: PublicOrganizationLookup;

  /** Slug conservé depuis `?org=`, même si le lookup public échoue. */
  organizationSlug?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow MFA challenge complet.
 *
 * @example Cas nominal (session présente)
 *   ```tsx
 *   // Le flow login a stocké { challengeToken, expiresAt } en session
 *   <MfaChallengeFlow challengeToken="" organization={org} />
 *   ```
 *
 * @example Fallback URL (compat backward)
 *   ```tsx
 *   // /mfa?token=<challengeToken> (ancien flow)
 *   <MfaChallengeFlow challengeToken={token} />
 *   ```
 *
 * @example Ni session ni URL
 *   ```tsx
 *   <MfaChallengeFlow challengeToken="" />
 *   // → redirect /login
 *   ```
 */
export function MfaChallengeFlow({
  challengeToken: propToken,
  organization,
  organizationSlug,
}: MfaChallengeFlowProps) {
  const router = useRouter();
  const setAuthSuccessMode = useAuthSplitLayoutSuccessMode();
  const transitionsT = useTranslations('common.authTransitions');
  const commonT = useTranslations('common');

  // ── State ────────────────────────────────────────────────────────
  //
  // ⚠️ **`isReady` initialisé à `Boolean(propToken)`** — si l'URL
  //    fournit déjà un token (fallback), on peut rendre le form
  //    immédiatement (pas de flash). Sinon, on attend le `useEffect`
  //    qui lit la session (SSR-safe).
  const [isReady, setIsReady] = useState<boolean>(Boolean(propToken));
  const [error, setError] = useState<FormAlertValue>(null);
  const [challengeToken, setChallengeToken] = useState<string>(propToken);
  const [challengeExpiresAt, setChallengeExpiresAt] = useState<string | undefined>('');
  const [transitionMessage, setTransitionMessage] = useState<string | null>(null);
  const [successStage, setSuccessStage] = useState<AuthSuccessStage | null>(null);

  // ── Session guard (mount) ────────────────────────────────────────
  //
  // ⚠️ **Ordre de priorité** :
  //    1. Session storage (`readChallengeSession` valide TTL + kind).
  //    2. Fallback URL (`propToken` non vide).
  //    3. Redirect `/login` (aucune source).
  //
  // ⚠️ **Session valide remplace le fallback** — si session ET URL
  //    sont présentes, la session gagne (source de vérité la plus
  //    récente et la plus fiable).
  useEffect(() => {
    const session = readChallengeSession('mfa-challenge');
    if (session) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setChallengeToken(session.challengeToken);
      setChallengeExpiresAt(session.expiresAt);
      setIsReady(true);
      return;
    }
    if (propToken) {
      // Fallback URL — déjà ready (state initial), mais on re-set
      // `isReady` au cas où un re-render aurait changé l'initial.
      setIsReady(true);
      return;
    }
    // Ni session ni URL → impossible → retour login
    router.replace(organizationSlug ? `/login/${encodeURIComponent(organizationSlug)}` : '/login');
  }, [organizationSlug, propToken, router]);

  // ── Hook de mutation ─────────────────────────────────────────────
  //
  // ⚠️ **`onSuccess` — clear la session AVANT navigation** — le hook
  //    appelle `options.onSuccess` PUIS fait `setSession` + `router.
  //    push('/')`. Notre callback s'exécute donc avant le push.
  //    Après redirect, un `router.back()` ne peut pas rejouer le MFA
  //    (session absente → redirect `/login` au mount).
  //
  // ⚠️ **`onInvalidCode` — seule voie d'erreur UI** — les erreurs
  //    définitives redirigent en interne (sans callback). Voir
  //    JSDoc du hook `useMfaChallenge` pour la liste exacte.
  const mfa = useMfaChallenge({
    organizationSlug: organizationSlug ?? organization?.slug,
    onSuccess: () => {
      clearChallengeSession('mfa-challenge');
      setAuthSuccessMode(true);
      setSuccessStage('redirecting');
      setTransitionMessage(transitionsT('loginSuccess'));
    },
    onRedirecting: () => {
      setAuthSuccessMode(false);
      setSuccessStage(null);
      setTransitionMessage(transitionsT('redirectingToSignIn'));
    },
    onInvalidCode: (apiError) => {
      setAuthSuccessMode(false);
      setSuccessStage(null);
      setError(apiError);
    },
  });

  // ── Soumission ───────────────────────────────────────────────────
  //
  // ⚠️ **Mapping `code` → `totpCode`** — le form expose `code`
  //    (nom court UI), le hook attend `totpCode` (contrat backend).
  //    Ce mapping vit UNIQUEMENT ici.
  //
  // ⚠️ **`setError(null)` avant mutate** — efface un éventuel
  //    message d'erreur précédent (ex. `mfa_invalid` après un 1er
  //    essai raté) pour ne pas laisser une bannière périmée pendant
  //    la 2ᵉ tentative.
  const handleSubmit = useCallback(
    ({ code }: MfaChallengeFormValues) => {
      setError(null);
      setAuthSuccessMode(false);
      setSuccessStage(null);
      mfa.mutate({ challengeToken, totpCode: code });
    },
    [mfa, challengeToken, setAuthSuccessMode, setSuccessStage],
  );

  // ══════════════════════════════════════════════════════════════════════════
  // RENDU
  // ══════════════════════════════════════════════════════════════════════════

  // ── Loader (premier render, session pas encore lue) ──────────────
  if (!isReady) {
    return (
      <div aria-busy="true" aria-live="polite" className="flex items-center justify-center py-12">
        <Spinner size="lg" ariaLabel={commonT('states.loading')} />
      </div>
    );
  }

  if (successStage) {
    return <AuthSuccessTimeline stage={successStage} />;
  }

  if (transitionMessage) {
    return <FormTransitionStatus label={transitionMessage} />;
  }

  // ── Form ─────────────────────────────────────────────────────────
  return (
    <MfaChallengeForm
      organization={organization}
      onSubmit={handleSubmit}
      isPending={mfa.isPending}
      challengeExpiresAt={challengeExpiresAt}
      error={error}
      onDismiss={() => setError(null)}
    />
  );
}

MfaChallengeFlow.displayName = 'MfaChallengeFlow';
