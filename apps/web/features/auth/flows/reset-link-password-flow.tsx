/**
 * Rôle : **Flow étape 2 par lien email** du password-reset — consomme
 * le `?token=…` cliqué depuis le mail `password-reset-link`, stocke
 * le `resetToken` retourné en session, redirige vers
 * `/password/new?from=link` (étape 3).
 *
 * **Cas d'usage** — l'utilisateur reçoit le mail
 * « Réinitialiser mon mot de passe » → clique → atterrit sur
 * `/{locale}/password/reset/verify?token=…`. Ce flow :
 *   1. Lit `?token=` via `useSearchParams()`.
 *   2. Token absent → message d'erreur local (`missingToken`).
 *   3. Consomme AU MONTAGE (`useEffect` + `mutate`) — pas de form,
 *      pas de saisie.
 *   4. **Pending** — spinner « Vérification en cours… ».
 *   5. **Success** — store `resetToken` + `expiresAt` en session
 *      (kind `'password-reset-token'`) + `router.replace('/password/new?from=link')`
 *      (instantané, pas de message intermédiaire).
 *   6. **Error** — bannière + CTA « Refaire une demande »
 *      (`/password/forgot`).
 *
 * **Différence avec `VerifyResetCodeFlow`** :
 *   - `VerifyResetCodeFlow` — form OTP 6 chiffres, POST
 *     `password-reset/verify-code` avec `{ email|phone, code }`.
 *     Le user TAPE.
 *   - `PasswordResetLinkFlow` (ce flow) — PAS de form, token dans
 *     l'URL, POST `password-reset/verify-link` avec `{ token }`.
 *     Le user CLIQUE.
 *
 *   Les 2 flows produisent le **même résultat** (store `resetToken`
 *   en session + redirect `/password/new`), donc l'étape 3 fonctionne
 *   indifféremment.
 *
 * **Différence avec `VerifyLinkFlow` (signup)** :
 *   - `VerifyLinkFlow` — signup, active le compte, redirect
 *     `/login?verified=1`.
 *   - `PasswordResetLinkFlow` (ce flow) — password reset, émet un
 *     `resetToken`, redirect `/password/new?from=link`.
 *
 * ⚠️ **Animation de la bannière d'erreur — même pattern que
 *    `login-form`** — la bannière `<FormAlert>` est wrappée dans un
 *    `<motion.div>` qui anime `height` + `marginBottom` + `opacity`
 *    + `y`. Le `marginBottom` négatif (`-1.5rem`) sur l'exit compense
 *    le `gap-6` du parent flex : quand l'alerte collapse à
 *    `height: 0`, elle disparaît **sans faire sauter** le reste du
 *    contenu. Le contenu remonte progressivement au lieu de
 *    "téléporter" à la fin du fade. Aucun layout shift perceptible.
 *
 *    **Note — flow à état terminal** — la bannière n'apparaît que
 *    dans l'état `error`. Le composant ne peut pas revenir à `pending`
 *    (pas de bouton retry), donc l'EXIT animation est rarement
 *    déclenchée en pratique. L'ENTRY animation (0 → auto height)
 *    reste utile : la bannière "grandit" en apparaissant, attirant
 *    l'attention sur le message.
 *
 * ⚠️ **PAS de session guard strict comme `VerifyResetCodeFlow`** —
 *    le flow password-reset link n'a AUCUNE session à vérifier — le
 *    token dans l'URL est la preuve d'identité. Contrairement à
 *    `VerifyResetCodeFlow` qui exige une session `password-reset-code`
 *    (créée à l'étape 1 par `/password/forgot`), ce flow est
 *    autonome.
 *
 * ⚠️ **`sessionStorage` kind `'password-reset-token'` — clé
 *    partagée avec `VerifyResetCodeFlow.onSuccess`** — l'étape 3
 *    (`ResetPasswordFlow` → `/password/new`) est INDIFfÉRENTE au
 *    mode utilisé (code ou link). Un seul mécanisme de stockage :
 *    `{ kind: 'password-reset-token', resetToken, contact?, expiresAt }`.
 *
 * ⚠️ **Flag `?from=link` (NOUVEAU)** — ajouté à la redirection
 *    `/password/new`. L'étape 3 peut (optionnellement) le lire via
 *    `useSearchParams()` pour :
 *      - **Analytics** — `track('password_reset_flow', { source:
 *        'email_link' })` vs `'otp_code'` ;
 *      - **UX différenciée** — bannière « Vous avez cliqué un lien
 *        sécurisé » vs « Vous avez saisi un code de vérification » ;
 *      - **Diagnostic** — distinguer les 2 chemins dans les logs
 *        côté backend si le user remonte un problème.
 *
 *    **Compat backward** — si `ResetPasswordFlow` ignore `?from=link`,
 *    aucun crash : le flow continue de lire `resetToken` en session
 *    storage comme avant. Le flag est **purely additif**.
 *
 * ⚠️ **Redirect INSTANTANÉ sur succès** — pas de
 *    `FormTransitionStatus` succès. L'utilisateur a déjà cliqué sur
 *    le lien, il veut saisir son mot de passe. Un délai d'1.5 s
 *    (comme `VerifyLinkFlow`) serait frustrant.
 *
 * ⚠️ **`router.replace`, pas `push`** — après consommation du
 *    token, un `back()` vers `/password/reset/verify?token=…`
 *    échouerait en boucle (token consommé). `replace` garantit que
 *    l'entrée d'historique est remplacée.
 *
 * ⚠️ **`retry: 0` déjà configuré dans le hook** —
 *    `usePasswordResetVerifyLink` a `retry: 0` (token single-use).
 *
 * ⚠️ **`hasSubmittedRef` — anti double-POST** — `React.StrictMode`
 *    (dev) monte 2× le composant. Sans ref, 2 POST → le 2ᵉ
 *    échouerait `challenge_invalid` (token consommé au 1er).
 *
 * ⚠️ **Clear `password-reset-code` AVANT store token** —
 *    `onSuccess` nettoie la session `password-reset-code` (si un
 *    ancien flow code était en cours) PUIS stocke
 *    `password-reset-token`. Évite un état incohérent si le user
 *    a fait les 2 flows en parallèle (cas rare mais réel — double
 *    onglet).
 *
 * ⚠️ **Base UI Button — `render` prop** — les CTA utilisent
 *    `render={<Link href={…} />}` avec children SUR `<Button>`
 *    (PAS dans le render prop). Base UI fusionne les props et
 *    passe les children du `<Button>` au `<Link>`, qui devient
 *    l'élément rendu (anchor au lieu de button).
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next/navigation` (`useRouter`, `useSearchParams`)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useEffect`, `useRef`, `useState`)
 *   - `@/features/auth/hooks/auth/use-password-reset`
 *     (`usePasswordResetVerifyLink`)
 *   - `@/components/common/loading` (`Loading`)
 *   - `@/components/form/form-alert` (`FormAlert`, `FormAlertValue`)
 *   - `@/lib/auth/challenge` (`clearChallengeSession`,
 *     `storeChallengeSession`)
 *   - `@/lib/api/errors` (`toApiError`, `ApiError`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@workspace/ui/components/button` (`Button`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/password/reset/verify/page.tsx` — Server
 *     Component qui rend ce flow dans `<AuthSplitLayout variant="reset">`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0019_channels_security` (password_reset purpose, TTL challenge)
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AnimatePresence, motion } from 'framer-motion';

import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { Loading } from '@/components/common/loading';
import { usePasswordResetVerifyLink } from '@/features/auth/hooks/auth/use-password-reset';
import { Link } from '@/i18n/navigation';
import { clearChallengeSession, storeChallengeSession } from '@/lib/auth/challenge';
import { toApiError, type ApiError } from '@/lib/api/errors';
import { Button } from '@workspace/ui/components/button';
import { useRouter } from '@/i18n/navigation';
import type { PublicOrganizationLookup } from '@workspace/contracts';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<PasswordResetLinkFlow>`.
 *
 * ⚠️ **Aucune prop obligatoire** — le token est lu depuis
 *    `useSearchParams()` (composant client autonome). Pas de prop
 *    `token` à passer depuis la page.
 *
 * ⚠️ **`className` optionnel** — utile pour ajuster le spacing si le
 *    flow est rendu hors `AuthSplitLayout` (ex. modal inline). Rare,
 *    la page standard utilise `AuthSplitLayout`.
 */
export interface PasswordResetLinkFlowProps {
  /** Branding du portail à conserver pendant la validation du lien. */
  organization?: PublicOrganizationLookup;

  /**
   * Classe CSS additionnelle sur le wrapper racine. Passée au
   * `<div>` de l'état error ET à celui de l'état pending. Utile
   * pour adapter le padding / spacing dans un contexte
   * d'utilisation non-standard.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow password-reset étape 2 par lien — consomme `?token=…` au
 * montage, stocke le `resetToken` en session, redirige vers
 * `/password/new?from=link`.
 *
 * @example Cas nominal (page dédiée)
 *   ```tsx
 *   // app/[locale]/(auth)/password/reset/verify/page.tsx
 *   export default async function ResetVerifyPage() {
 *     return (
 *       <AuthSplitLayout variant="reset" backHref="/password/forgot">
 *         <PasswordResetLinkFlow />
 *       </AuthSplitLayout>
 *     );
 *   }
 *   ```
 *
 * @example Token tronqué
 *   ```tsx
 *   // /password/reset/verify (sans ?token=)
 *   <PasswordResetLinkFlow />
 *   // → affiche FormAlert « Lien invalide »
 *   // → CTA « Refaire une demande » → /password/forgot
 *   ```
 */
export function PasswordResetLinkFlow({
  organization,
  className,
}: PasswordResetLinkFlowProps = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations('auth.passwordResetLink');

  const token = searchParams.get('token') ?? '';
  const email = searchParams.get('email')?.trim();
  const organizationSlug = organization?.slug ?? searchParams.get('org') ?? undefined;
  const forgotHref = organizationSlug
    ? `/password/forgot?org=${encodeURIComponent(organizationSlug)}`
    : '/password/forgot';
  const loginHref = organizationSlug ? `/login/${encodeURIComponent(organizationSlug)}` : '/login';

  // ── État local ────────────────────────────────────────────────────
  const [error, setError] = useState<FormAlertValue>(null);

  /**
   * Anti double-POST — `React.StrictMode` (dev) monte 2× le
   * composant. Sans ref, 2 POST → le 2ᵉ échouerait
   * `challenge_invalid` (token consommé au 1er).
   */
  const hasSubmittedRef = useRef(false);

  // ── Hook : usePasswordResetVerifyLink ──────────────────────────────
  const verify = usePasswordResetVerifyLink({
    onSuccess: (data) => {
      // ── 1. Clear la session code AVANT de stocker le token ────────
      //
      // ⚠️ **Ordre critique** — si un ancien challenge-code traînait
      //    en session (le user a fait un reset code avant de cliquer
      //    sur le lien), on le nettoie. Empêche `router.back()` depuis
      //    `/password/new` de rejouer `/password/reset` avec un
      //    challenge code déjà consommé (état incohérent).
      clearChallengeSession('password-reset-code');

      // ── 2. Store le resetToken pour l'étape 3 ─────────────────────
      //
      // ⚠️ **Même clé que `VerifyResetCodeFlow.onSuccess`** — l'étape
      //    3 (`/password/new`) est INDIFfÉRENTE au mode utilisé pour
      //    arriver (code ou link). Un seul mécanisme de storage.
      storeChallengeSession({
        kind: 'password-reset-token',
        resetToken: data.resetToken,
        ...(email ? { contact: { kind: 'email' as const, value: email } } : {}),
        expiresAt: data.expiresAt,
      });

      // ── 3. Redirect INSTANTANÉ vers étape 3 AVEC flag `from=link` ─
      //
      // ⚠️ **Flag `?from=link` (NOUVEAU)** — permet à l'étape 3
      //    (`ResetPasswordFlow`) de distinguer les 2 chemins :
      //      - arrivée par code (`VerifyResetCodeFlow` →
      //        `/password/new` sans flag) ;
      //      - arrivée par lien (`PasswordResetLinkFlow` (ce flow) →
      //        `/password/new?from=link`).
      //
      // ⚠️ **`router.replace`, pas `push`** — l'user ne doit PAS
      //    pouvoir revenir en arrière vers
      //    `/password/reset/verify?token=…` (le token est consommé,
      //    `back()` échouerait en boucle).
      const nextParams = new URLSearchParams({ from: 'link' });
      if (organizationSlug) nextParams.set('org', organizationSlug);
      router.replace(`/password/new?${nextParams.toString()}`);
    },
    onError: (raw) => {
      setError(toApiError(raw) as ApiError);
    },
  });

  // ── Consomme le token au montage ───────────────────────────────────
  useEffect(() => {
    if (!token.trim()) {
      // Token absent → message d'erreur local (pas de redirect — le
      // user doit voir pourquoi ça échoue).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(t('missingToken'));
      return;
    }

    if (hasSubmittedRef.current) return;
    hasSubmittedRef.current = true;
    verify.mutate({ token });

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // ══════════════════════════════════════════════════════════════════════
  // RENDER — ERROR
  // ══════════════════════════════════════════════════════════════════════
  if (error) {
    return (
      <div className={className}>
        <div className="flex flex-col gap-6">
          <header className="space-y-3 text-left">
            <p className="text-destructive text-[11px] font-bold uppercase tracking-[0.12em]">
              {t('errorEyebrow')}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight">{t('errorTitle')}</h1>
            <p className="text-muted-foreground max-w-sm text-sm">{t('errorDescription')}</p>
          </header>

          {/* ════════════════════════════════════════════════════════════════
           *  BANNIÈRE ERREUR ANIMÉE — même pattern que login-form
           *
           *  ⚠️ `height: 0 → 'auto'` + `marginBottom: 0 → -1.5rem` (exit) —
           *     le `-1.5rem` compense le `gap-6` du parent flex. Sans ça,
           *     le contenu sauterait de 24 px vers le haut à la fin du fade.
           *
           *  ⚠️ **État terminal** — pas de bouton retry, donc l'EXIT
           *     animation est rarement déclenchée. L'ENTRY animation
           *     (0 → auto) reste utile pour attirer l'attention.
           * ════════════════════════════════════════════════════════════════ */}
          <AnimatePresence initial={false}>
            {error && (
              <motion.div
                key="error"
                initial={{ height: 0, opacity: 0, y: -6 }}
                animate={{ height: 'auto', opacity: 1, y: 0, marginBottom: 0 }}
                exit={{ height: 0, opacity: 0, y: -6, marginBottom: '-1.5rem' }}
                transition={{
                  height: { duration: 0.24, ease: 'easeInOut' },
                  marginBottom: { duration: 0.24, ease: 'easeInOut' },
                  opacity: { duration: 0.16, ease: 'easeOut' },
                  y: { duration: 0.2, ease: 'easeOut' },
                }}
                className="overflow-hidden"
              >
                <FormAlert alert={error} variant="error" onDismiss={() => setError(null)} />
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex flex-col items-stretch gap-2">
            <Button
              render={<Link href={forgotHref} />}
              className="h-12 rounded-md text-base font-medium shadow-sm"
            >
              {t('backToForgot')}
            </Button>
            <Button
              render={<Link href={loginHref} />}
              variant="ghost"
              className="h-11 rounded-md text-sm"
            >
              {t('backToLogin')}
            </Button>
            <p className="text-muted-foreground/70 text-center text-xs">{t('contactSupport')}</p>
          </div>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════
  // RENDER — PENDING (état initial + pendant mutation)
  // ══════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **Pas d'état succès** — le redirect sur succès démonte le
  //    composant. Seuls pending et error sont rendus.
  return (
    <div className={className}>
      <div className="flex flex-col gap-6">
        <header className="space-y-3 text-left">
          <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
            {t('eyebrow')}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
          <p className="text-muted-foreground max-w-sm text-sm">{t('description')}</p>
        </header>

        <div className="flex flex-col items-center justify-center gap-4 py-12">
          <Loading variant="spinner" size="lg" />
          <p className="text-muted-foreground text-sm">{t('verifying')}</p>
        </div>
      </div>
    </div>
  );
}

PasswordResetLinkFlow.displayName = 'PasswordResetLinkFlow';
