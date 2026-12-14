/**
 * Rôle : **Inscription à la newsletter** — carte (ou inline) avec
 * icône, titre, description, input email (style `EmailInput`), bouton
 * d'action, et trust badges. Composant autonome, contrôlé par le
 * parent via `onSubmit` + `isPending` + `error`, gérant son propre
 * état de succès post-soumission.
 *
 * **2 variants** :
 *
 *   1. **`variant="default"`** (défaut) — carte gradient `from-primary/5
 *      via-secondary/40 to-background` avec bordure, padding généreux
 *      `p-6 md:p-8`, layout vertical responsive (titre au-dessus, form
 *      en dessous). Usage : footer `default`, page landing, sidebar
 *      marketing.
 *
 *   2. **`variant="inline"`** — layout horizontal `flex items-center
 *      gap-3`, sans carte, sans trust badges. Usage : header dense,
 *      footer `compact`.
 *
 * ⚠️ **Auto-suffisant** — gère son propre état `submitted` (affiche
 *    un panneau de succès vert après soumission). Le parent contrôle
 *    `isPending` + `error` + `onSubmit`. Le state `email` est interne
 *    (uncontrolled sauf si le parent a besoin de le lire).
 *
 * ⚠️ **Fallback sans backend** — si `onSubmit` n'est pas fourni, le
 *    bouton est désactivé avec un libellé traduit indiquant que la
 *    fonctionnalité n'est pas encore disponible.
 *
 * ⚠️ **Trust badges** — liste optionnelle de strings (ex.
 *    `['Pas de spam', 'Désabonnement en 1 clic', 'Conforme RGPD']`).
 *    Rendus inline avec `CheckmarkCircle02Icon` en `text-primary`.
 *    Évite les claims marketing non-vérifiables (pas de « +10 000
 *    abonnés »).
 *
 * ⚠️ **Email validation** — aucune regex JS côté client. Le backend
 *    valide via `z.string().email()` (422 `validation-failed`).
 *    `type="email"` + `required` sur l'input suffit côté browser.
 *    Aligné sur `<EmailInput>` (règle projet).
 *
 * ⚠️ **Succès — reset du form** — après `onSubmit` résolu, `setSubmitted(true)`
 *    + `setEmail('')`. Le panneau de succès reste affiché jusqu'au
 *    démontage (pas de timeout — l'utilisateur voit la confirmation
 *    aussi longtemps qu'il reste sur la page).
 *
 * ⚠️ **Pas de `'use server'` / pas de Server Action** — la soumission
 *    passe par `onSubmit` callback (le parent wire vers
 *    `useMutation` + endpoint `/v1/newsletter/subscribe` quand
 *    disponible). Découplage total : le composant ne connaît PAS
 *    l'endpoint.
 *
 * Dépend de :
 *   - `react` (`useState`, `FormEvent`)
 *   - `next-intl` (`useTranslations`)
 *   - `@/components/form/email-input` (`EmailInput`)
 *   - `components/form/form-submit-button` (`FormSubmitButton`)
 *   - `@hugeicons/core-free-icons` (`Mail01Icon`,
 *     `CheckmarkCircle02Icon`, `Notification03Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/layout/app-footer.tsx` — `<NewsletterSignup />`
 *     (variant `default`, footer `default`)
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';

import { CheckmarkCircle02Icon, Mail01Icon, Notification03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { FormSubmitButton } from '@/components/form/form-submit-button';

import { EmailInput } from '@/components/form/email-input';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle de la newsletter.
 *
 *   - `'default'` — carte gradient complète (icône + titre + form +
 *     trust badges), layout vertical responsive ;
 *   - `'inline'` — layout horizontal compact, sans carte, sans badges.
 */
export type NewsletterSignupVariant = 'default' | 'inline';

/**
 * Props du `<NewsletterSignup>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — composant partagé
 *    entre footer, landing, et futurs points d'entrée marketing.
 */
export interface NewsletterSignupProps {
  /**
   * Variante visuelle (défaut `'default'`).
   */
  variant?: NewsletterSignupVariant;

  /**
   * Titre de la carte. Par défaut, la traduction
   * `common.newsletter.title` de la langue active.
   */
  title?: string;

  /**
   * Description sous le titre. Par défaut, la traduction
   * `common.newsletter.description` de la langue active.
   */
  description?: string;

  /**
   * Placeholder de l'input email. Par défaut, la valeur traduite.
   */
  placeholder?: string;

  /**
   * Libellé du bouton d'action. Par défaut, la valeur traduite.
   */
  ctaLabel?: string;

  /**
   * Trust badges affichés sous le form (variant `default` uniquement).
   * Par défaut, les valeurs traduites de `common.newsletter.trust`.
   */
  trustBadges?: string[];

  /**
   * Callback de soumission — reçoit l'email validé (non vide, non
   *    trimmé). Optionnel : si absent, le bouton est désactivé. Le parent wire vers
   * `useMutation` + `/v1/newsletter/subscribe` (endpoint à venir).
   *
   * ⚠️ **Peut être async** — si retourne une Promise, l'attente
   *    affiche un état d'envoi et un rejet est rendu sous forme d'erreur
   *    traduite (ou via la prop `error` du parent).
   */
  onSubmit?: (email: string) => void | Promise<void>;

  /**
   * `true` pendant la mutation (contrôlé par le parent). Désactive
   * le bouton + spinner. Si non fourni, géré en interne (Promise de
   * `onSubmit`).
   */
  isPending?: boolean;

  /**
   * Message d'erreur backend (contrôlé par le parent). Affiché sous
   * l'input. `null` = pas d'erreur.
   */
  error?: string | null;

  /**
   * Classe CSS additionnelle sur le conteneur racine.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Newsletter — inscription email avec carte gradient.
 *
 * @example Footer standard
 *   ```tsx
 *   <NewsletterSignup
 *     onSubmit={(email) => newsletter.mutate(email)}
 *     isPending={newsletter.isPending}
 *     error={newsletter.error?.message}
 *   />
 *   ```
 *
 * @example Preview (sans backend — bouton disabled)
 *   ```tsx
 *   <NewsletterSignup />
 *   // → bouton désactivé avec un message « Bientôt disponible »
 *   ```
 *
 * @example Inline (header dense)
 *   ```tsx
 *   <NewsletterSignup variant="inline" onSubmit={handleSubmit} />
 *   ```
 */
export function NewsletterSignup({
  variant = 'default',
  title,
  description,
  placeholder,
  ctaLabel,
  trustBadges,
  onSubmit,
  isPending,
  error,
  className,
}: NewsletterSignupProps) {
  const t = useTranslations('common.newsletter');
  const errorsT = useTranslations('auth.errors');

  // ── State local ────────────────────────────────────────────────────
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [internalPending, setInternalPending] = useState(false);
  const [internalError, setInternalError] = useState<string | null>(null);

  const pending = isPending ?? internalPending;
  const hasBackend = Boolean(onSubmit);
  const resolvedPlaceholder = placeholder ?? t('emailPlaceholder');
  const resolvedCtaLabel = ctaLabel ?? t('subscribe');
  const resolvedTrustBadges = trustBadges ?? [
    t('trust.noSpam'),
    t('trust.unsubscribe'),
    t('trust.compliance'),
  ];

  const resolvedTitle = title ?? t('title');
  const resolvedDescription = description ?? t('description');

  const handleEmailChange = (value: string) => {
    setEmail(value);
    setInternalError(null);
  };

  // ── Submit handler ─────────────────────────────────────────────────
  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!hasBackend || pending) return;

    const emailInput = e.currentTarget.querySelector<HTMLInputElement>('input[type="email"]');
    if (!email.trim()) {
      setInternalError(errorsT('requiredField'));
      emailInput?.focus();
      return;
    }
    if (emailInput?.validity.typeMismatch) {
      setInternalError(errorsT('invalidEmail'));
      emailInput.focus();
      return;
    }

    setInternalError(null);

    // Si pas de `isPending` externe → state interne
    const useInternalPending = isPending === undefined;
    if (useInternalPending) setInternalPending(true);

    try {
      await onSubmit?.(email.trim());
      setSubmitted(true);
      setEmail('');
    } catch {
      setInternalError(t('submitError'));
    } finally {
      if (useInternalPending) setInternalPending(false);
    }
  };

  // ── État succès ────────────────────────────────────────────────────
  if (submitted) {
    return (
      <div
        className={cn(
          'rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/40',
          className,
        )}
        role="status"
        aria-live="polite"
      >
        <div className="flex items-start gap-3">
          <HugeiconsIcon
            icon={CheckmarkCircle02Icon}
            className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden
          />
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
              {t('successTitle')}
            </p>
            <p className="text-xs text-emerald-700 dark:text-emerald-300">
              {t('successDescription')}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ════════════════════════════════════════════════════════════════════
  // VARIANT — INLINE (compact horizontal)
  // ════════════════════════════════════════════════════════════════════
  if (variant === 'inline') {
    return (
      <form onSubmit={handleSubmit} className={cn('flex items-center gap-2', className)} noValidate>
        <div className="min-w-0 flex-1">
          <EmailInput
            id="newsletter-email-inline"
            value={email}
            onChange={handleEmailChange}
            placeholder={resolvedPlaceholder}
            autoComplete="email"
            disabled={pending || !hasBackend}
            required
            error={error ?? internalError ?? undefined}
          />
          {(internalError || error) && (
            <p className="text-destructive mt-1 text-xs" role="alert">
              {internalError ?? error}
            </p>
          )}
        </div>
        <FormSubmitButton
          type="submit"
          isPending={pending}
          pendingLabel={t('sending')}
          disabled={pending || !hasBackend}
          title={!hasBackend ? t('comingSoon') : undefined}
          className="h-12 shrink-0 rounded-md"
        >
          {resolvedCtaLabel}
        </FormSubmitButton>
      </form>
    );
  }

  // ════════════════════════════════════════════════════════════════════
  // VARIANT — DEFAULT (carte gradient complète)
  // ════════════════════════════════════════════════════════════════════
  return (
    <div
      className={cn(
        'from-primary/5 via-secondary/40 to-background border-border/60 bg-linear-to-br rounded-2xl border p-6 md:p-8',
        className,
      )}
    >
      <div className="flex flex-col items-start gap-6 md:flex-row md:items-center">
        {/* ── Bloc texte ───────────────────────────────────────────── */}
        <div className="flex-1 space-y-3">
          <div className="flex items-center gap-3">
            <div
              className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-xl"
              aria-hidden
            >
              <HugeiconsIcon icon={Mail01Icon} className="size-6" />
            </div>
            <div>
              <h3 className="text-foreground text-xl font-bold tracking-tight">{resolvedTitle}</h3>
              <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                <HugeiconsIcon
                  icon={Notification03Icon}
                  className="text-primary size-3.5"
                  aria-hidden
                />
                <span>{t('frequency')}</span>
              </p>
            </div>
          </div>
          <p className="text-muted-foreground max-w-xl text-sm leading-6">{resolvedDescription}</p>
        </div>

        {/* ── Form ─────────────────────────────────────────────────── */}
        <form onSubmit={handleSubmit} className="md:min-w-90 w-full space-y-2 md:w-auto" noValidate>
          <EmailInput
            id="newsletter-email"
            value={email}
            onChange={handleEmailChange}
            placeholder={resolvedPlaceholder}
            autoComplete="email"
            disabled={pending || !hasBackend}
            required
            error={error ?? internalError ?? undefined}
          />
          {(internalError || error) && (
            <p className="text-destructive text-xs" role="alert">
              {internalError ?? error}
            </p>
          )}
          <FormSubmitButton
            type="submit"
            isPending={pending}
            pendingLabel={t('sending')}
            disabled={pending || !hasBackend}
            title={!hasBackend ? t('comingSoon') : undefined}
            className="h-12 w-full rounded-md text-sm font-semibold"
          >
            {resolvedCtaLabel}
          </FormSubmitButton>
        </form>
      </div>

      {/* ── Trust badges ───────────────────────────────────────────── */}
      {resolvedTrustBadges.length > 0 && (
        <div className="text-muted-foreground mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          {resolvedTrustBadges.map((badge, i) => (
            <span key={`${badge}-${i}`} className="inline-flex items-center gap-1.5">
              <HugeiconsIcon
                icon={CheckmarkCircle02Icon}
                className="text-primary size-3.5 shrink-0"
                aria-hidden
              />
              <span>{badge}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

NewsletterSignup.displayName = 'NewsletterSignup';
