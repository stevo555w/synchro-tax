/**
 * Rôle : **Flow de vérification signup par lien email** — consomme le
 * `?token=…` reçu en prop (extrait du `searchParams` par la page
 * `verify/page.tsx`), affiche pending ou error. Le **redirect sur
 * succès est géré par le hook** : vers le login après signup, ou vers
 * la reprise du mot de passe oublié si le lien porte ce contexte.
 *
 * **Séquence** :
 *   1. Le token est reçu en prop (page `verify/page.tsx` a déjà fait
 *      `if (token) → <VerifyLinkFlow token={token} />`).
 *   2. **Consomme le token AU MONTAGE** (`useEffect` +
 *      `verify.mutate({ token })`) — pas de formulaire, aucune saisie.
 *   3. **Pending** — spinner + « Vérification en cours… ».
 *   4. **Success** — le hook redirige vers le login ou reprend le reset
 *      → composant démonté instantanément (aucun état succès à rendre).
 *   5. **Error** — bannière `<FormAlert variant="error">` + CTA de
 *      retour adaptée au parcours.
 *
 * **Différence avec `VerifyFlow` (code OTP)** :
 *   - `VerifyFlow` — form OTP, `useVerify`, redirect
 *     `/login?email=…&org=…` (le user saisit son mot de passe).
 *   - `VerifyLinkFlow` (ce flow) — PAS de form, token dans l'URL,
 *     redirect adapté à la destination portée par le lien.
 *
 * **Différence avec `PasswordResetLinkFlow`** :
 *   - `VerifyLinkFlow` — signup, active le compte puis reprend le
 *     parcours mot de passe oublié si le lien en porte l'intention.
 *   - `PasswordResetLinkFlow` — password reset, émet un `resetToken`,
 *     `/password/new?from=link`.
 *
 * Le hook `useVerifyLink` valide le token et choisit la destination
 * selon que le lien vient de signup ou du parcours mot de passe oublié.
 *
 * ⚠️ **Animation de la bannière d'erreur — même pattern que
 *    `login-form`** — la bannière `<FormAlert>` est wrappée dans un
 *    `<motion.div>` qui anime `height` + `marginBottom` + `opacity`
 *    + `y`. Le `marginBottom` négatif (`-1.5rem`) sur l'exit compense
 *    le `gap-6` du parent flex : quand l'alerte collapse à
 *    `height: 0`, elle disparaît **sans faire sauter** le reste du
 *    contenu. Aucun layout shift perceptible.
 *
 *    **Note — état terminal** — la bannière n'apparaît que dans
 *    l'état `error`. Pas de retry (le token est single-use), donc
 *    l'EXIT animation ne se déclenche jamais en pratique. L'ENTRY
 *    animation reste utile : la bannière "grandit" en apparaissant,
 *    attirant l'attention sur le message.
 *
 * ⚠️ **PAS de redirect dans le flow** — le hook gère la destination
 *    sur succès. Le flow reste passif : il affiche pending/error.
 *
 *    Contre-pattern évité : une redirection en double côté flow + hook
 *    causerait 2 navigations concurrentes
 *    (`push` puis `replace`) → état de navigation incohérent.
 *
 * ⚠️ **PAS d'état « succès »** — le hook redirige instantanément,
 *    le composant est démonté avant de pouvoir rendre un état succès.
 *    Seuls `pending` (retour par défaut) et `error` sont rendus.
 *
 * ⚠️ **`hasSubmittedRef` — anti double-POST** — `React.StrictMode`
 *    (dev) monte 2× le composant. Sans ref, 2 POST → le 2ᵉ
 *    échouerait `challenge_invalid` (token consommé au 1er).
 *
 * ⚠️ **Token vide → error UI locale** — si la prop `token` est vide
 *    (lien tronqué, page appelée sans `?token=`), on affiche
 *    `t('missingToken')` + CTA `/login`. Pas de redirect silencieux.
 *
 * ⚠️ **`error` typé `FormAlertValue`** — l'ancienne version utilisait
 *    `string | null`, ce qui limitait la richesse du message (pas
 *    d'affichage des `fieldErrors` d'un éventuel 400 structuré). Le
 *    hook passe un `ApiError` complet → on le cast en
 *    `FormAlertValue` pour `<FormAlert>` qui peut afficher la
 *    description + liste d'erreurs.
 *
 * ⚠️ **Base UI Button — `render` prop** — les CTA utilisent
 *    `render={<Link href={…} />}` avec children SUR `<Button>`
 *    (PAS dans le render prop). Base UI fusionne les props et
 *    passe les children du `<Button>` au `<Link>`, qui devient
 *    l'élément rendu (anchor au lieu de button).
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useEffect`, `useRef`, `useState`)
 *   - `@/components/form/form-alert` (`FormAlert`, `FormAlertValue`)
 *   - `@/components/form/form-transition-status`
 *     (`FormTransitionStatus`)
 *   - `@/features/auth/hooks/auth/use-verify` (`useVerifyLink`)
 *   - `@/i18n/navigation` (`Link` — locale-aware)
 *   - `@/lib/api/errors` (`ApiError`)
 *   - `@workspace/ui/components/button` (`Button`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/verify/page.tsx` — branche `if (token)`
 *     (`<VerifyLinkFlow token={linkToken} />`)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0024_organization_marketplace` (lien envoyé par register)
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { AnimatePresence, motion } from 'framer-motion';

import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { FormTransitionStatus } from '@/components/form/form-transition-status';
import { useVerifyLink } from '@/features/auth/hooks/auth/use-verify';
import { Link } from '@/i18n/navigation';
import type { ApiError } from '@/lib/api/errors';
import { Button } from '@workspace/ui/components/button';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<VerifyLinkFlow>`.
 *
 * ⚠️ **`token` en prop (pas en `useSearchParams`)** — la page
 *    `verify/page.tsx` fait le branchement (`if (token) → flow link`,
 *    sinon `flow OTP`) et passe le token en prop. Ce flow n'a pas à
 *    dupliquer la lecture de `searchParams` — un seul endroit fait
 *    l'extraction (`page.tsx`), testable en isolation (`<VerifyLinkFlow
 *    token="abc" />`).
 */
export interface VerifyLinkFlowProps {
  /**
   * Jeton HMAC signup, extrait de `?token=…` par la page parente.
   *
   * ⚠️ **Peut être vide** — si la page a détecté `?token=` mais que
   *    la valeur est tronquée (mail altéré, copier-coller partiel),
   *    le flow affiche un message d'erreur local (`missingToken`)
   *    plutôt que d'appeler le backend (qui renverrait
   *    `auth.challenge_invalid` de toute façon — mais avec un
   *    aller-retour réseau inutile).
   *
   * ⚠️ **Jamais `null`/`undefined`** — la page doit coerce
   *    (`typeof token === 'string' ? token : ''`) avant de passer la
   *    prop. Le flow ne fait pas cette validation (typé `string`).
   */
  token: string;

  /**
   * `true` si le lien provient du parcours mot de passe oublié
   * (`/password/forgot`). Adapte la destination du CTA « Retour »
   * en cas d'erreur.
   */
  returnToPasswordReset?: boolean;
  /** Slug du portail de départ à conserver après validation. */
  organizationSlug?: string;

  /**
   * Email du user (contextuel) — utilisé pour pré-remplir
   * `/password/forgot?email=…` en cas d'erreur + `returnToPasswordReset`.
   */
  email?: string;

  /**
   * Téléphone E.164 du user (contextuel) — utilisé pour pré-remplir
   * `/password/forgot?phone=…` en cas d'erreur + `returnToPasswordReset`.
   */
  phoneE164?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow de vérification par lien signup — auto-submit + redirect hook.
 *
 * @example Cas nominal (token valide)
 *   ```tsx
 *   // /verify?token=eyJ1c2VySWQiOiIuLi4ifQ.abc123
 *   <VerifyLinkFlow token="eyJ1c2VySWQiOiIuLi4ifQ.abc123" />
 *   // → POST /v1/auth/verify/link { token }
 *   // → 200 → redirection par le hook vers la suite du parcours
 *   ```
 *
 * @example Token tronqué
 *   ```tsx
 *   <VerifyLinkFlow token="" />
 *   // → affiche <FormAlert alert="Lien invalide" variant="error" />
 *   // → CTA « Retour au login »
 *   ```
 */
export function VerifyLinkFlow({
  token,
  returnToPasswordReset = false,
  organizationSlug,
  email,
  phoneE164,
}: VerifyLinkFlowProps) {
  const t = useTranslations('auth.verifyLink');

  // ── État local ────────────────────────────────────────────────────
  //
  // ⚠️ **`error` typé `FormAlertValue`** — pas `string | null`. Le
  //    hook passe un `ApiError` complet (description + fieldErrors
  //    éventuels). On cast pour `FormAlert` qui sait l'afficher.
  const [error, setError] = useState<FormAlertValue>(null);

  /**
   * Anti double-POST — `React.StrictMode` (dev) monte 2× le composant.
   * Sans ref, on aurait 2 POST → le 2ᵉ échouerait `challenge_invalid`
   * (le challenge a été consommé au 1er).
   */
  const hasSubmittedRef = useRef(false);

  // ── Hook : validation du lien + retour selon son contexte ────────
  const verify = useVerifyLink({
    returnToPasswordReset,
    organizationSlug,
    contact: { email, phoneE164 },
    // ⚠️ **`onSuccess` NON défini** — le hook gère lui-même le
    //    redirect. Ajouter un `onSuccess` ici causerait une double
    //    navigation.
    onError: (err) => {
      // Le hook passe `err` déjà transformé en `ApiError` par
      // `toApiError`. On cast pour `FormAlertValue` (dont `ApiError`
      // est membre).
      setError(err as ApiError);
    },
  });

  // ── Consomme le token au montage (1 seul appel) ───────────────────
  useEffect(() => {
    if (!token.trim()) {
      // Token absent → message d'erreur local (pas de redirect — le
      // user doit comprendre pourquoi ça échoue).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(t('missingToken'));
      return;
    }

    if (hasSubmittedRef.current) return;
    hasSubmittedRef.current = true;
    verify.mutate({ token });

    // ⚠️ `verify.mutate` est stable (TanStack Query) — token est la
    //    seule input changeante. Pas besoin de dépendre de `verify`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // ══════════════════════════════════════════════════════════════════════
  // RENDER — ERROR (token invalide/expiré, réseau, 5xx)
  // ══════════════════════════════════════════════════════════════════════
  if (error) {
    return (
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
         *  ⚠️ **État terminal** — pas de retry, l'EXIT animation est
         *     rarement déclenchée. L'ENTRY animation reste utile.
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
          {/* ⚠️ Base-ui pattern : `render={<Link />}` + children sur
              `<Button>`. Les children de `<Button>` sont passés au
              `<Link>` (qui devient l'élément rendu). */}
          <Button
            render={
              <Link
                href={
                  returnToPasswordReset
                    ? email
                      ? `/password/forgot?${new URLSearchParams({ email }).toString()}`
                      : phoneE164
                        ? `/password/forgot?${new URLSearchParams({ phone: phoneE164 }).toString()}`
                        : '/password/forgot'
                    : '/login'
                }
              />
            }
            className="h-12 rounded-md text-base font-medium shadow-sm"
          >
            {t(returnToPasswordReset ? 'backToForgot' : 'backToLogin')}
          </Button>
          <p className="text-muted-foreground/70 text-center text-xs">{t('contactSupport')}</p>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════
  // RENDER — PENDING (état initial + pendant mutation)
  // ══════════════════════════════════════════════════════════════════════
  //
  // ⚠️ **Aucun état « succès »** — le hook redirige instantanément
  //    sur succès → composant démonté avant de pouvoir rendre un
  //    état succès. Seul pending ici + error ci-dessus.
  return (
    <div className="flex flex-col gap-6">
      <header className="space-y-3 text-left">
        <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
          {t('eyebrow')}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground max-w-sm text-sm">{t('description')}</p>
      </header>
      <FormTransitionStatus label={t('verifying')} />
    </div>
  );
}

VerifyLinkFlow.displayName = 'VerifyLinkFlow';
