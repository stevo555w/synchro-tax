/**
 * Rôle : **Flow d'annulation d'un changement de contact** — l'utilisateur
 * légitime reçoit une notification à son ANCIEN email
 * (`email-change-notify` / `phone-change-notify`) quand un changement
 * est en cours. S'il n'est PAS à l'origine de la demande, il clique
 * « Annuler le changement » pour bloquer l'attaque. Le `cancelToken`
 * est dans l'URL (`/contact-change/cancel?token=…`), TTL 24 h.
 *
 * **Cycle de vie** :
 *
 *   1. **`idle`** — page chargée avec le token valide. Affiche un
 *      écran de confirmation (« Êtes-vous sûr ? ») avec un bouton
 *      « Annuler le changement ».
 *
 *   2. **Clic** → `cancel.mutate({ cancelToken: token })`. Bouton
 *      passe en pending (spinner).
 *
 *   3. **Succès `cancelled: true`** — un challenge actif a été annulé.
 *      Affiche « Changement annulé » (badge vert) + « Votre compte
 *      est sécurisé » + CTA `/login`.
 *
 *   4. **Succès `cancelled: false`** — cas idempotent : aucun challenge
 *      n'était en attente (déjà annulé, déjà confirmé, ou expiré).
 *      Affiche « Aucun changement en attente » (badge info) + CTA
 *      `/login`. **Ce n'est PAS une erreur** — c'est le comportement
 *      attendu d'un rejeu ou d'un clic tardif.
 *
 *   5. **Erreur `auth.cancel_token_invalid` (400)** — token
 *      corrompu/expiré/purpose incorrect. Affiche « Lien invalide
 *      ou expiré » + « Contactez le support si vous pensez qu'un
 *      changement a été tenté » + CTA `/login`.
 *
 * ⚠️ **Animation de la bannière d'erreur — même pattern que
 *    `login-form`** — la bannière `<FormAlert>` est wrappée dans un
 *    `<motion.div>` qui anime `height` + `marginBottom` + `opacity`
 *    + `y`. Le `marginBottom` négatif (`-1.5rem`) sur l'exit compense
 *    le `gap-6` du parent flex : quand l'alerte collapse à
 *    `height: 0`, elle disparaît **sans faire sauter** le reste du
 *    contenu. Le contenu remonte progressivement au lieu de
 *    "téléporter" à la fin du fade.
 *
 *    **Cas particulier — état terminal** — la bannière n'apparaît
 *    que dans l'état `error` (full page replacement). Le parent
 *    remonte sur chaque transition de state (idle → error, etc.),
 *    donc la `AnimatePresence` exit ne se déclenche que si le state
 *    revient à `idle` — rare en pratique (pas de bouton "retry"
 *    dans l'état error). L'animation ENTRY (`initial → animate`)
 *    reste utile : la bannière "grandit" en apparaissant, ce qui
 *    attire l'attention sur le message d'erreur.
 *
 * ⚠️ **Confirmation AVANT submit** — pas d'auto-submit. Raison :
 *    les prefetchers email (Gmail, Outlook) peuvent fetch le lien
 *    d'annulation en arrière-plan. Si le flow auto-submit, un
 *    prefetch Gmail annulerait le changement involontairement
 *    (attaque ou accident). Le bouton explicite évite ce risque.
 *
 * ⚠️ **Pas de redirect automatique sur succès** — l'utilisateur
 *    doit voir l'état final (« Changement annulé ») avant de
 *    naviguer. Un redirect immédiat ne lui laisserait pas le temps
 *    de lire. Le CTA est manuel.
 *
 * ⚠️ **Aucun state global à propager** — l'utilisateur n'est pas
 *    authentifié (page `@Public`). Rien à invalider côté TanStack
 *    Query. Le changement est serveur-side (challenge consommé) —
 *    côté client, seul l'affichage de la page change.
 *
 * ⚠️ **Base UI Button — `render` prop** — les CTA « Retour à la
 *    connexion » utilisent `render={<Link href={…}>{label}</Link>}`
 *    au lieu de `<Button><Link></Link></Button>` (HTML invalide :
 *    anchor dans button). Base UI n'a pas `asChild` (c'est Radix/
 *    shadcn). Avec `render`, le `<Link>` devient l'élément rendu et
 *    le `Button` lui applique son style + comportement.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `react` (`useState`)
 *   - `@/components/form/form-alert` (`FormAlert`)
 *   - `@/components/form/form-transition-status` (`FormTransitionStatus`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/features/auth/hooks/auth/use-contact-change`
 *     (`useCancelContactChange`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `Alert02Icon`, `Shield01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *
 * Utilisé par :
 *   - `app/[locale]/(auth)/contact-change/cancel/page.tsx`
 *
 * Migrations d'origine :
 *   - `0019_channels_security` (contact_change purpose, cancel token)
 */

'use client';

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { Alert02Icon, CheckmarkCircle02Icon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { FormAlert } from '@/components/form/form-alert';
import { FormTransitionStatus } from '@/components/form/form-transition-status';
import { Link } from '@/i18n/navigation';
import { useCancelContactChange } from '@/features/auth/hooks/auth/use-contact-change';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { Button } from '@workspace/ui/components/button';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * État de l'écran — dérivé de la mutation + du choix utilisateur.
 *
 *   - `'idle'` — avant le clic « Annuler le changement » ;
 *   - `'cancelled'` — succès, un challenge a été annulé ;
 *   - `'noop'` — succès, aucun challenge en attente (idempotent) ;
 *   - `'error'` — `auth.cancel_token_invalid` (token corrompu/expiré).
 */
type CancelOutcome = 'idle' | 'cancelled' | 'noop' | 'error';

/**
 * Props du `<CancelContactChangeFlow>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut**.
 */
export interface CancelContactChangeFlowProps {
  /**
   * Token HMAC signé (TTL 24 h) — extrait de `?token=` de l'URL par
   * le Server Component parent.
   *
   * ⚠️ **Peut être vide** — si l'URL a été tronquée, le flow affiche
   *    un état d'erreur immédiat (token invalide) sans requête
   *    réseau.
   */
  token: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Flow d'annulation — confirmation + exécution + états terminaux.
 *
 * @example Page `/contact-change/cancel?token=…`
 *   ```tsx
 *   // app/[locale]/(auth)/contact-change/cancel/page.tsx
 *   export default async function Page({ searchParams }) {
 *     const { token } = await searchParams;
 *     return <CancelContactChangeFlow token={token ?? ''} />;
 *   }
 *   ```
 */
export function CancelContactChangeFlow({ token }: CancelContactChangeFlowProps) {
  const t = useTranslations('auth.changeContact.cancel');

  // ── State ──────────────────────────────────────────────────────────
  const [outcome, setOutcome] = useState<CancelOutcome>(
    // Token absent → état d'erreur immédiat, pas d'appel réseau.
    token.trim().length === 0 ? 'error' : 'idle',
  );
  const [error, setError] = useState<string | null>(
    token.trim().length === 0 ? t('missingToken') : null,
  );

  // ── Hook ───────────────────────────────────────────────────────────
  //
  // ⚠️ **`onSuccess` — set outcome explicite** — `cancelled: true` vs
  //    `false` sont 2 cas UX distincts (succès vs idempotent).
  //    Le hook NE redirige PAS — le flow gère l'affichage final.
  const cancel = useCancelContactChange({
    onSuccess: (data) => {
      setOutcome(data.cancelled ? 'cancelled' : 'noop');
    },
    onError: (raw) => {
      const apiErr = toApiError(raw);
      setError(getErrorMessage(apiErr));
      setOutcome('error');
    },
  });

  // ── Handler ────────────────────────────────────────────────────────
  const handleCancel = () => {
    setError(null);
    cancel.mutate({ cancelToken: token });
  };

  // ══════════════════════════════════════════════════════════════════
  // RENDU — succès (cancelled: true)
  // ══════════════════════════════════════════════════════════════════
  if (outcome === 'cancelled') {
    return (
      <div className="flex flex-col gap-6 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/40">
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            className="size-8 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
        </div>

        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{t('cancelled.title')}</h1>
          <p className="text-muted-foreground mx-auto max-w-sm text-sm">
            {t('cancelled.description')}
          </p>
        </header>

        <div className="mt-2 flex flex-col items-stretch gap-2">
          <Button render={<Link href="/login">{t('backToLogin')}</Link>} />
        </div>

        <p className="text-muted-foreground/70 text-xs">{t('cancelled.securityNote')}</p>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════
  // RENDU — idempotent (cancelled: false)
  // ══════════════════════════════════════════════════════════════════
  if (outcome === 'noop') {
    return (
      <div className="flex flex-col gap-6 text-center">
        <div className="bg-muted mx-auto flex size-16 items-center justify-center rounded-full">
          <HugeiconsIcon
            icon={Shield01Icon}
            className="text-muted-foreground size-8"
            aria-hidden="true"
          />
        </div>

        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{t('noop.title')}</h1>
          <p className="text-muted-foreground mx-auto max-w-sm text-sm">{t('noop.description')}</p>
        </header>

        <div className="mt-2 flex flex-col items-stretch gap-2">
          <Button render={<Link href="/login">{t('backToLogin')}</Link>} />
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════
  // RENDU — erreur (token invalide / expiré)
  // ══════════════════════════════════════════════════════════════════
  if (outcome === 'error') {
    return (
      <div className="flex flex-col gap-6 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-950/40">
          <HugeiconsIcon
            icon={Alert02Icon}
            className="size-8 text-red-600 dark:text-red-400"
            aria-hidden="true"
          />
        </div>

        <header className="space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{t('error.title')}</h1>
          <p className="text-muted-foreground mx-auto max-w-sm text-sm">{t('error.description')}</p>
        </header>

        {/* ════════════════════════════════════════════════════════════════
         *  BANNIÈRE ERREUR ANIMÉE — même pattern que login-form
         *
         *  ⚠️ `height: 0 → 'auto'` + `marginBottom: 0 → -1.5rem` (exit) —
         *     le `-1.5rem` compense le `gap-6` du parent flex. Sans ça,
         *     le contenu sauterait de 24 px vers le haut à la fin du fade.
         *
         *  ⚠️ **Note — état terminal** — le parent remonte sur chaque
         *     transition de state, donc l'ENTRY animation est la plus
         *     utile. L'EXIT ne se déclencherait que si l'utilisateur
         *     pouvait revenir à `idle` (pas de bouton retry actuellement).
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

        <div className="mt-2 flex flex-col items-stretch gap-2">
          <Button render={<Link href="/login">{t('backToLogin')}</Link>} />
        </div>

        <p className="text-muted-foreground/70 text-xs">{t('error.supportNote')}</p>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════
  // RENDU — pending (annulation en cours)
  // ══════════════════════════════════════════════════════════════════
  if (cancel.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <header className="space-y-3 text-left">
          <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
            {t('eyebrow')}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
        </header>
        <FormTransitionStatus label={t('cancelling')} subtitle={t('cancellingHint')} />
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════
  // RENDU — idle (confirmation)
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

      <div className="bg-muted/40 flex items-start gap-3 rounded-lg border p-4">
        <div className="bg-background shadow-xs flex size-9 shrink-0 items-center justify-center rounded-full">
          <HugeiconsIcon
            icon={Shield01Icon}
            className="text-muted-foreground size-4"
            aria-hidden="true"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{t('callout.title')}</p>
          <p className="text-muted-foreground mt-1 text-xs leading-relaxed">{t('callout.body')}</p>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Button
          onClick={handleCancel}
          disabled={cancel.isPending}
          className="h-12 rounded-md text-base"
        >
          {t('cancelButton')}
        </Button>
        <Button
          variant="ghost"
          className="text-muted-foreground"
          render={<Link href="/login">{t('ignoreButton')}</Link>}
        />
      </div>

      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </div>
  );
}

CancelContactChangeFlow.displayName = 'CancelContactChangeFlow';
