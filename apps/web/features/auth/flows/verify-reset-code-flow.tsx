/**
 * Rôle : **Orchestrateur étape 2** du flow password-reset. Enveloppe
 * `<VerifyResetCodeForm>` et délègue à `usePasswordResetVerifyCode` +
 * `usePasswordResetResend`.
 *
 * **Séquence** :
 *   1. Lit le contexte local `password-reset-code`. S'il n'existe pas,
 *      un contact unique fourni en URL permet de le reconstruire.
 *      Ce contexte améliore la navigation, mais ne prouve ni l'existence
 *      d'un compte ni celle d'un challenge.
 *   2. Rend `<VerifyResetCodeForm>` avec contact, countdown
 *      (`challengeExpiresAt`), cooldown resend (`resendAvailableAt`),
 *      et `onResend` (toujours passé).
 *   3. Sur submit → `verify.mutate({ email|phone, code })`.
 *   4. Sur succès → clear `password-reset-code`, store
 *      `password-reset-token`, redirect `/password/new`.
 *   5. Sur resend → `resend.mutate({ email|phone })`, met à jour
 *      `resendAvailableAt` en session.
 *   6. Sur erreur → `err.problem.detail` affiché dans le form.
 *
 * Si le lien de reset est validé sur un autre appareil, l'écouteur reçoit
 * uniquement un événement booléen et demande un nouveau code pour ce poste.
 * Le reset token reste exclusivement sur l'appareil qui a ouvert le lien.
 *
 * **Pourquoi le fallback URL ne révèle pas l'existence du compte** :
 *
 *   - Le formulaire est identique pour tout contact; aucun état API
 *     ne confirme qu'un compte ou un challenge existe.
 *   - L'URL est modifiable, mais ne donne aucun droit : le backend
 *     valide chaque code et renvoie la même erreur pour un compte
 *     inconnu, un code faux ou un challenge absent.
 *
 * ⚠️ **Retour à l'étape 1** — uniquement si aucun contexte local et
 *    aucun contact unique ne sont disponibles.
 *
 * ⚠️ **Le resetToken N'EST PAS dans l'URL** — il transite via
 *    `sessionStorage` (kind `'password-reset-token'`). Un `router.back()`
 *    depuis `/password/new` vers `/password/reset` réaffiche le
 *    formulaire de vérification, mais le code déjà consommé sera
 *    refusé par le backend.
 *
 * ⚠️ **Clear `password-reset-code` AVANT redirect** — `onSuccess`
 *    clear la session code PUIS store la session token. Résultat :
 *    un retour arrière ne peut pas rejouer le code déjà consommé.
 *
 * ⚠️ **Pas de `redirect()` Next.js** — le flow est un Client
 *    Component (`'use client'`), utilise `useRouter().push()` /
 *    `replace()`.
 *
 * ⚠️ **Erreurs relayées au form** — le flow ne redirige PAS sur
 *    `auth.challenge_invalid` (retry possible) ni sur
 *    `auth.challenge_attempts_exceeded` (le user doit pouvoir
 *    réessayer ou cliquer sur Renvoyer → cooldown). Seul l'absence
 *    de session et de contact unique déclenche un redirect vers
 *    `/password/forgot`.
 *
 * ⚠️ **IsReady state** — au premier render, le contexte n'est pas
 *    encore lu (SSR). On affiche un loader tant que
 *    `readChallengeSession` n'a pas tourné côté client. Évite un
 *    flash de form vide (ou un flash de redirect avant que le
 *    `useEffect` ne s'exécute).
 *
 * Dépend de :
 *   - `next/navigation` (`useRouter`, `useSearchParams`)
 *   - `react` (`useCallback`, `useEffect`, `useMemo`, `useState`)
 *   - `@/lib/auth/challenge`
 *     (`readChallengeSession`, `storeChallengeSession`,
 *     `clearChallengeSession`, `PasswordResetCodeChallenge`)
 *   - `@/features/auth/hooks/auth/use-password-reset`
 *     (`usePasswordResetVerifyCode`, `usePasswordResetResend`)
 *   - `@/components/auth/verify-reset-code-form`
 *   - `@/components/common/loading` (`Spinner`)
 *   - `@/lib/api/errors` (`toApiError`, `getErrorMessage`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/password/reset/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */

'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import type { FormAlertValue } from '@/components/form/form-alert';
import { FormTransitionStatus } from '@/components/form/form-transition-status';
import { VerifyResetCodeForm } from '@/components/auth/verify-reset-code-form';
import { Spinner } from '@/components/common/loading';
import {
  usePasswordResetResend,
  usePasswordResetVerifyCode,
} from '@/features/auth/hooks/auth/use-password-reset';
import { useVerificationLinkWatch } from '@/features/auth/hooks/auth/use-verification-link-watch';
import {
  createPasswordResetCodeChallenge,
  clearChallengeSession,
  readChallengeSession,
  storeChallengeSession,
  type PasswordResetCodeChallenge,
} from '@/lib/auth/challenge';
import { ErrorCode, toApiError } from '@/lib/api/errors';
import { useRouter } from '@/i18n/navigation';
import type { PublicOrganizationLookup } from '@workspace/contracts';

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

export interface VerifyResetCodeFlowProps {
  /** Branding du portail conservé pendant la vérification du code. */
  organization?: PublicOrganizationLookup;
}

/**
 * Flow étape 2 — contexte de contact local, countdown, resend.
 *
 * @example Cas nominal (session présente)
 *   ```tsx
 *   // La session `password-reset-code` a été créée par l'étape 1
 *   <VerifyResetCodeFlow />
 *   ```
 *
 * @example URL directe sans session (redirect automatique)
 *   ```tsx
 *   // /password/reset?email=amina@example.cm
 *   // → redirect /password/forgot?email=amina@example.cm (pré-rempli)
 *   ```
 */
export function VerifyResetCodeFlow({ organization }: VerifyResetCodeFlowProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const transitionsT = useTranslations('common.authTransitions');
  const commonT = useTranslations('common');
  const t = useTranslations('auth.verifyResetCode');

  // ── URL params (pré-remplissage redirect, PAS fallback form) ──────
  //
  // Utilisés pour reconstruire le contexte d'affichage si la session
  // locale a été perdue. Ils ne constituent pas une preuve d'identité.
  const urlEmail = searchParams.get('email') ?? undefined;
  const urlPhone = searchParams.get('phone') ?? undefined;
  const organizationSlug = organization?.slug ?? searchParams.get('org') ?? undefined;

  // ── State ─────────────────────────────────────────────────────────
  const [error, setError] = useState<FormAlertValue>(null);
  const [challenge, setChallenge] = useState<PasswordResetCodeChallenge | null>(null);
  const [isBooting, setIsBooting] = useState(true);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [linkValidated, setLinkValidated] = useState(false);

  // ══════════════════════════════════════════════════════════════════════════
  // SESSION GUARD STRICT
  // ══════════════════════════════════════════════════════════════════════════
  //
  // La session locale préremplit le formulaire quand disponible. Une URL
  // avec un seul contact peut aussi afficher le formulaire; le backend
  // reste l'unique autorité qui valide le code et son challenge.
  //
  // La session sert de contexte prioritaire. Si elle a été perdue,
  // un contact unique dans l'URL permet de reconstruire ce contexte.
  useEffect(() => {
    const session = readChallengeSession('password-reset-code');
    if (session) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setChallenge(session);
      setIsBooting(false);
      return;
    }

    // ── Session locale absente → continuer depuis le contact URL ───
    //
    // Ce contexte local ne révèle pas si un compte existe. Pour un
    // contact inconnu, la vérification backend renverra la même erreur
    // générique qu'un code incorrect.
    if (urlEmail && !urlPhone) {
      const next = createPasswordResetCodeChallenge({
        kind: 'email',
        value: urlEmail,
      });
      storeChallengeSession(next);
      setChallenge(next);
      setIsBooting(false);
      return;
    }
    if (urlPhone && !urlEmail) {
      const next = createPasswordResetCodeChallenge({
        kind: 'phone',
        value: urlPhone,
      });
      storeChallengeSession(next);
      setChallenge(next);
      setIsBooting(false);
      return;
    }

    // Aucun contact non ambigu → retour à l'étape 1.
    const params = new URLSearchParams();
    if (urlEmail) params.set('email', urlEmail);
    if (urlPhone) params.set('phone', urlPhone);
    if (organizationSlug) params.set('org', organizationSlug);
    const qs = params.toString();
    router.replace(qs ? `/password/forgot?${qs}` : '/password/forgot');
  }, [organizationSlug, urlEmail, urlPhone, router]);

  // ══════════════════════════════════════════════════════════════════════════
  // RESEND HREF — pré-remplit le canal à l'étape 1 (utilisé si expiré)
  // ══════════════════════════════════════════════════════════════════════════
  const resendHref = useMemo(() => {
    if (!challenge) return '/password/forgot';
    const params = new URLSearchParams();
    if (challenge.contact.kind === 'email') {
      params.set('email', challenge.contact.value);
    } else {
      params.set('phone', challenge.contact.value);
    }
    if (organizationSlug) params.set('org', organizationSlug);
    return `/password/forgot?${params.toString()}`;
  }, [challenge, organizationSlug]);

  // ══════════════════════════════════════════════════════════════════════════
  // HOOK — usePasswordResetVerifyCode (mutation + redirect étape 3)
  // ══════════════════════════════════════════════════════════════════════════
  const verify = usePasswordResetVerifyCode({
    onSuccess: (data) => {
      setIsRedirecting(true);
      // ── Clear le challenge-code AVANT de stocker le token ────────
      //
      // ⚠️ **Ordre important** — si on stockait d'abord le token puis
      //    qu'on clear `password-reset-code`, un `router.back()`
      //    rapide pourrait exploiter une race. Clear d'abord, store
      //    ensuite = atomique côté session.
      clearChallengeSession('password-reset-code');

      // ── Stocke la session token (kind `'password-reset-token'`) ──
      storeChallengeSession({
        kind: 'password-reset-token',
        resetToken: data.resetToken,
        ...(challenge ? { contact: challenge.contact } : {}),
        expiresAt: data.expiresAt,
      });

      // ── Redirect étape 3 ─────────────────────────────────────────
      //
      // ⚠️ **PAS de `router.refresh()`** — la page étape 3 est un
      //    NOUVEAU render, rien à invalider côté RSC.
      const nextParams = new URLSearchParams();
      if (organizationSlug) nextParams.set('org', organizationSlug);
      const nextQuery = nextParams.toString();
      router.push(nextQuery ? `/password/new?${nextQuery}` : '/password/new');
    },
    onError: (raw) => {
      const err = toApiError(raw);
      if (err.problem.code === ErrorCode.AUTH_CHALLENGE_INVALID) {
        setError(t('invalidCode'));
      } else if (err.problem.code === ErrorCode.AUTH_CHALLENGE_ATTEMPTS_EXCEEDED) {
        setError(t('tooManyAttempts'));
      } else {
        setError(err);
      }
    },
  });

  // ══════════════════════════════════════════════════════════════════════════
  // HOOK — usePasswordResetResend (cooldown + renvoi de code)
  // ══════════════════════════════════════════════════════════════════════════
  const resend = usePasswordResetResend({
    onSuccess: (data) => {
      // ── Met à jour le cooldown en session ────────────────────────
      if (challenge) {
        const updated: PasswordResetCodeChallenge = {
          ...challenge,
          expiresAt: data.challengeExpiresAt,
          resendAvailableAt: data.resendAvailableAt,
        };
        setChallenge(updated);
        storeChallengeSession(updated);
      }
      // ── Clear l'erreur précédente (le renvoi a réussi) ───────────
      setError(null);
    },
    onError: (raw) => {
      const err = toApiError(raw);
      setError(err);
    },
  });

  // ══════════════════════════════════════════════════════════════════════════
  // HANDLERS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Soumission — reset erreur, envoie `{ email|phone, code }` au hook.
   *
   * ⚠️ **`setError(null)` avant mutate** — efface un éventuel message
   *    précédent (`challenge_invalid` après un 1er essai raté).
   */
  const handleSubmit = useCallback(
    ({ code }: { code: string }) => {
      if (!challenge) return;
      setError(null);
      if (challenge.contact.kind === 'email') {
        verify.mutate({ email: challenge.contact.value, code });
      } else {
        verify.mutate({ phoneE164: challenge.contact.value, code });
      }
    },
    [verify, challenge],
  );

  /**
   * Renvoyer — reset erreur, envoie `{ email|phone }` au hook resend.
   * Sur succès, `resendAvailableAt` est mis à jour en session et
   * repoussé de 60 s.
   */
  const handleResend = useCallback(() => {
    if (!challenge) return;
    setError(null);
    if (challenge.contact.kind === 'email') {
      resend.mutate({ email: challenge.contact.value });
    } else {
      resend.mutate({ phoneE164: challenge.contact.value });
    }
  }, [resend, challenge]);

  const handleLinkValidated = useCallback(() => {
    if (!challenge) return;
    setLinkValidated(true);
    setError(null);
    if (challenge.contact.kind === 'email') {
      resend.mutate({ email: challenge.contact.value });
    } else {
      resend.mutate({ phoneE164: challenge.contact.value });
    }
  }, [challenge, resend]);

  useVerificationLinkWatch({
    watchId: challenge?.linkWatchId,
    expiresAt: challenge?.expiresAt,
    enabled: !isBooting && !isRedirecting,
    onVerified: handleLinkValidated,
  });

  // ══════════════════════════════════════════════════════════════════════════
  // RENDU
  // ══════════════════════════════════════════════════════════════════════════

  // ── Loader (premier render OU pendant redirect) ───────────────────
  //
  // ⚠️ **`!challenge` après `isBooting=false`** — situation brève
  //    pendant que `router.replace` s'exécute. Afficher le loader
  //    évite un flash de form vide avant le démontage.
  if (isBooting || !challenge) {
    return (
      <div aria-busy="true" aria-live="polite" className="flex items-center justify-center py-12">
        <Spinner size="lg" ariaLabel={commonT('states.loading')} />
      </div>
    );
  }

  if (isRedirecting) {
    return <FormTransitionStatus label={transitionsT('resetCodeVerified')} />;
  }

  // ── Form ─────────────────────────────────────────────────────────
  return (
    <>
      {linkValidated && (
        <p className="text-muted-foreground mb-4 text-sm" role="status">
          {t('linkValidated')}
        </p>
      )}
      <VerifyResetCodeForm
        key={challenge.resendAvailableAt}
        organization={organization}
        contact={challenge.contact.value}
        contactIsEmail={challenge.contact.kind === 'email'}
        onSubmit={handleSubmit}
        onResend={handleResend}
        isPending={verify.isPending}
        isResending={resend.isPending}
        challengeExpiresAt={challenge.expiresAt}
        resendAvailableAt={challenge.resendAvailableAt}
        error={error}
        onDismiss={() => setError(null)}
        resendHref={resendHref}
        loginHref={organizationSlug ? `/login/${encodeURIComponent(organizationSlug)}` : '/login'}
      />
    </>
  );
}

VerifyResetCodeFlow.displayName = 'VerifyResetCodeFlow';
