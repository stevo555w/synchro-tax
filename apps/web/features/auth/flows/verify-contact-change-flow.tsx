/**
 * Rôle : **Flow de vérification par token — Mode B (public)**.
 * Consomme le `changeToken` cliqué depuis le mail de vérification
 * reçu au NOUVEAU contact, applique EFFECTIVEMENT le changement, et
 * révoque **TOUTES** les sessions (le device qui clique n'est pas
 * authentifié → sessions suspectes). Redirect `/login?contact_changed=<channel>`
 * sur succès — re-login requis partout.
 *
 * **Pas de formulaire** — la validation du token EST la preuve
 * d'identité (HMAC signé, TTL 15 min). Le flow auto-soumet le token
 * dès le mount, affiche un état « Vérification en cours… », puis
 * l'erreur éventuelle ou le redirect succès (géré par le hook).
 *
 * **Cas d'usage** — l'utilisateur reçoit un mail sur sa NOUVELLE
 * adresse (`email-change-verify`) contenant un lien
 * `{{verifyUrl}}` qui pointe ici (`/{locale}/contact-change/verify?token=…`).
 * Il clique le lien depuis un mobile, un ordinateur partagé, ou
 * n'importe quel device — **il n'a pas besoin d'être connecté**.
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
 *    animation reste utile : la bannière "grandit" en apparaissant.
 *
 * ⚠️ **Token extrait de l'URL par la page** — le flow reçoit `token`
 *    en prop (Server Component lit `searchParams.token`). Si le
 *    token est absent/vide, le flow affiche un état d'erreur
 *    immédiat sans appeler le backend.
 *
 * ⚠️ **Auto-submit via `useEffect` + `hasSubmittedRef`** — l'appel
 *    `mutate()` se déclenche UNE SEULE fois au mount. Le ref empêche
 *    une double-exécution si React StrictMode remonte le composant
 *    en dev (double useEffect → double mutation → 2ᵉ call échoue
 *    `auth.challenge_invalid` sur le challenge déjà consommé).
 *
 * ⚠️ **Pas d'invalidation de cache TanStack** — l'utilisateur est
 *    déconnecté (toutes les sessions tuées), le cache local n'a
 *    aucune importance. `router.push('/login')` (géré par le hook)
 *    déclenche un fresh RSC render qui réinitialise l'AuthProvider.
 *
 * ⚠️ **`auth.change_token_invalid` — pas de retry** — ce code
 *    signifie que le token HMAC est corrompu / expiré / purpose
 *    incorrect. Un rejeu du même token échouera de la même façon.
 *    Le flow affiche un message + lien « Recommencer » (→ `/login`).
 *
 * ⚠️ **Layout — pas de `StepIndicator`** — le Mode B ne montre pas
 *    d'étapes (pas d'étape 1 « demande » à voir — le user a déjà
 *    cliqué depuis le mail). Design minimaliste focalisé sur
 *    l'action unique.
 *
 * ⚠️ **Base UI Button — `render` prop** — le CTA « Retour à la
 *    connexion » utilise `render={<Link href={…} />}` avec children
 *    SUR `<Button>` (PAS dans le render prop). Base UI fusionne les
 *    props et passe les children du `<Button>` au `<Link>`, qui
 *    devient l'élément rendu (anchor au lieu de button).
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useEffect`, `useRef`, `useState`)
 *   - `@/components/form/form-alert` (`FormAlert`)
 *   - `@/components/form/form-transition-status` (`FormTransitionStatus`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/features/auth/hooks/auth/use-contact-change`
 *     (`useVerifyContactChangeByToken`)
 *   - `@/lib/api/errors` (`getErrorCode`, `getErrorMessage`,
 *     `toApiError`)
 *   - `@workspace/ui/components/button` (`Button`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/contact-change/verify/page.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0019_channels_security` (contact_change purpose)
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import { FormAlert } from '@/components/form/form-alert';
import { FormTransitionStatus } from '@/components/form/form-transition-status';
import { Link } from '@/i18n/navigation';
import { useVerifyContactChangeByToken } from '@/features/auth/hooks/auth/use-contact-change';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { Button } from '@workspace/ui/components/button';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<VerifyContactChangeFlow>`.
 */
export interface VerifyContactChangeFlowProps {
  /**
   * Token HMAC signé (TTL 15 min) — extrait de `?token=` de l'URL
   * par le Server Component parent.
   *
   * ⚠️ **Peut être vide** — si l'URL a été tronquée ou si l'utilisateur
   *    a retiré le paramètre, la page doit normalement rediriger
   *    AVANT de monter le flow (`redirect('/login?error=Lien+invalide')`).
   *    Le flow protège quand même contre `token === ''` en affichant
   *    un état d'erreur immédiat.
   */
  token: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow de vérification par token — Mode B (public, clic mail).
 *
 * @example Page `/contact-change/verify?token=…`
 *   ```tsx
 *   // app/[locale]/(auth)/contact-change/verify/page.tsx
 *   export default async function Page({ searchParams }) {
 *     const { token } = await searchParams;
 *     return <VerifyContactChangeFlow token={token ?? ''} />;
 *   }
 *   ```
 */
export function VerifyContactChangeFlow({ token }: VerifyContactChangeFlowProps) {
  const t = useTranslations('auth.changeContact.verifyToken');

  // ── State ──────────────────────────────────────────────────────────
  const [error, setError] = useState<string | null>(null);

  /**
   * Garde contre le double-submit (React StrictMode dev remonte le
   * composant → `useEffect` re-fire → 2ᵉ `mutate()` sur un challenge
   * déjà consommé → `auth.challenge_invalid`). Le ref persiste
   * entre les re-renders mais pas entre les remounts.
   */
  const hasSubmittedRef = useRef(false);

  // ── Hook ───────────────────────────────────────────────────────────
  //
  // ⚠️ **`onSuccess` — pas d'action** — le hook fait `router.push`
  //    vers `/login?contact_changed=<channel>` automatiquement. Le
  //    composant va être démonté par la navigation.
  const verify = useVerifyContactChangeByToken({
    onError: (raw) => {
      const apiErr = toApiError(raw);
      setError(getErrorMessage(apiErr));
    },
  });

  // ── Auto-submit au mount ──────────────────────────────────────────
  useEffect(() => {
    // Token absent — état d'erreur immédiat sans requête réseau.
    if (!token || token.trim().length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(t('missingToken'));
      return;
    }

    // Garde double-submit (StrictMode).
    if (hasSubmittedRef.current) return;
    hasSubmittedRef.current = true;

    verify.mutate({ changeToken: token });
    // ⚠️ `verify.mutate` est stable — pas besoin de la mettre en
    //    dépendance. Dépendre uniquement de `token`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  // ══════════════════════════════════════════════════════════════════
  // RENDU — erreur
  // ══════════════════════════════════════════════════════════════════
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
              <FormAlert alert={error} />
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex flex-col items-stretch gap-2">
          <Button
            render={<Link href="/login" />}
            className="h-12 rounded-md text-base font-medium shadow-sm"
          >
            {t('backToLogin')}
          </Button>
          <p className="text-muted-foreground/70 text-center text-xs">{t('contactSupport')}</p>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════
  // RENDU — pending (vérification en cours)
  // ══════════════════════════════════════════════════════════════════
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

VerifyContactChangeFlow.displayName = 'VerifyContactChangeFlow';
