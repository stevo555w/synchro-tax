/**
 * Rôle : **Formulaire MFA challenge — présentation pure**. Transparent
 * (aucun fond, aucune bordure, aucun padding externe) — le layout
 * `(auth)/layout.tsx` rend la card et le hero.
 *
 * **Contexte** — l'utilisateur s'est connecté avec un mot de passe
 * correct (`POST /v1/auth/login`), mais son compte a la MFA activée
 * (TOTP authenticator). Le backend a retourné `401 auth.mfa_required`
 * + un `challengeToken`. Le hook `use-login` a automatiquement
 * redirigé vers `/mfa?token=<challengeToken>`. L'utilisateur doit
 * saisir son code TOTP à 6 chiffres pour créer la session.
 *
 * **Layout — 4 blocs verticaux** (`gap-8`) :
 *
 *   1. **Header LEFT-ALIGNED** (brandé si `organization`) — eyebrow
 *      uppercase + titre `text-3xl` + description.
 *   2. **Bannière erreur** — animée (motion.div wrapper).
 *   3. **Input OTP** — 6 slots, précédés d'une rangée countdown
 *      (gauche). PAS de bouton Renvoyer en MFA (le code TOTP est
 *      généré côté client, le backend ne peut pas "renvoyer" un
 *      nouveau code).
 *   4. **Actions** — CTA `Vérifier` `h-12 rounded-md` + lien
 *      « Retour à la connexion ».
 *
 * ⚠️ **Animation de la bannière d'erreur — même pattern que
 *    `login-form`** — la bannière `<FormAlert>` est wrappée dans un
 *    `<motion.div>` qui anime `height` + `marginBottom` + `opacity`
 *    + `y`. Le `marginBottom` négatif (`-2rem`) sur l'exit compense
 *    le `gap-8` du parent flex : quand l'alerte collapse à
 *    `height: 0`, elle disparaît **sans faire sauter** le reste du
 *    formulaire. Le contenu remonte progressivement au lieu de
 *    "téléporter" à la fin du fade.
 *
 * ⚠️ **Timer (gauche) — `challengeExpiresAt`** — compte à rebours
 *    `MM:SS` du challenge. Gris normal, `text-destructive` quand
 *    expiré, `text-amber-600` quand < 30s. `aria-live="polite"`
 *    (annonce aux lecteurs d'écran sans être intrusif).
 *
 * ⚠️ **PAS de bouton Renvoyer en MFA** — le code TOTP est généré par
 *    l'application authenticator côté client. Le backend ne peut PAS
 *    « renvoyer » un nouveau code (il n'en produit pas). Si le
 *    challenge expire, la seule voie de récupération est « Refaire
 *    la connexion » (CTA permanent).
 *
 * ⚠️ **État "expiré" — UI dédiée** — quand `challengeExpiresAt` est
 *    dépassé :
 *      - l'input OTP est `disabled` ;
 *      - le timer affiche `t('countdown.expired')` en `text-destructive` ;
 *      - le CTA `Vérifier` est remplacé par un **bouton pleine largeur
 *        "Refaire la connexion"** (link vers `/login` ou
 *        `/login/<slug>`). Un form disabled sans CTA alternatif
 *        serait une impasse UX.
 *
 * ⚠️ **Base UI Button — `render` prop** — le CTA "Refaire la
 *    connexion" utilise `render={<Link href={…}>{label}</Link>}` au
 *    lieu de `asChild` (non supporté par `@base-ui/react`). Le Link
 *    devient l'élément rendu, le Button lui applique son style. Un
 *    `<Button><Link></Link></Button>` produirait un `<button><a></a></button>`
 *    invalide.
 *
 * ⚠️ **Validation à la soumission** — un code complet de six chiffres
 *    est requis. Un code vide ou incomplet affiche une erreur traduite
 *    sous les cases, met leurs bordures en erreur et reçoit le focus ;
 *    l'envoi reste bloqué pendant la mutation ou après expiration.
 *
 * ⚠️ **Auto-submit à 6 chiffres — NON implémenté** — un auto-submit
 *    prématuré (mauvaise frappe) créerait un flash d'erreur avant
 *    que l'utilisateur ne puisse corriger. Validation manuelle plus
 *    fiable pour un code à 6 chiffres.
 *
 * ⚠️ **`formatTimeSeconds` — helper externe** — importé de
 *    `@/lib/format/date`. Doit être défini ainsi :
 *    `(s: number) => \`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}\``.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/form/{form-actions,form-alert}`
 *   - `@/hooks/use-countdown` (`useCountdown` — timer 1Hz)
 *   - `@/lib/format/date` (`formatTimeSeconds` — MM:SS)
 *   - `@workspace/ui/components/{button,input-otp}`
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `Timer02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/auth/organization-auth-logo` (logo distant + icône de repli)
 *
 * Utilisé par :
 *   - `features/auth/flows/mfa-challenge-flow.tsx`
 *   - `app/[locale]/(auth)/mfa/page.tsx` (via flow)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, mfa_factors, user_sessions)
 *   - `0019_channels_security` (mfa_factors, rate limiting Redis)
 */

'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { CheckmarkCircle02Icon, Timer02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { PublicOrganizationLookup } from '@workspace/contracts';

import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { useCountdown } from '@/hooks/use-countdown';
import { Link } from '@/i18n/navigation';
import { OrganizationAuthLogo } from '@/components/auth/organization-auth-logo';
import { formatTimeSeconds } from '@/lib/format/date';
import { Button } from '@workspace/ui/components/button';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@workspace/ui/components/input-otp';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Valeurs remontées par `onSubmit` au flow.
 *
 * ⚠️ **PAS de `channel`** — la MFA est mono-canal (TOTP uniquement).
 *    Le flow mappe `code` → `totpCode` (contrat backend) au moment
 *    du `mutate()`.
 */
export interface MfaChallengeFormValues {
  /**
   * Code TOTP à 6 chiffres — généré par l'application authenticator
   * de l'utilisateur (Google Authenticator, 1Password, Authy…).
   */
  code: string;
}

/**
 * Props du `<MfaChallengeForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le composant est
 *    monté par le flow MFA qui a la responsabilité des données de
 *    session. Chaque prop doit être auto-documentée.
 */
export interface MfaChallengeFormProps {
  /**
   * Organisation cible — `PublicOrganizationLookup` chargée par la
   * page Server Component si `?org=` présent.
   *
   * Effets :
   *   - logo + displayName dans le header brandé ;
   *   - lien retour pointe vers `/login/<slug>` (au lieu de `/login`).
   */
  organization?: PublicOrganizationLookup;

  /**
   * Callback de soumission — reçoit `{ code }`. Le flow mappe vers
   * `{ challengeToken, totpCode }` et appelle `mfa.mutate`.
   */
  onSubmit: (values: MfaChallengeFormValues) => void;

  /**
   * `true` pendant la mutation `useMfaChallenge.mutate` — désactive
   * l'OTP et le CTA. Le CTA affiche un spinner.
   */
  isPending?: boolean;

  /**
   * ISO 8601 — date d'expiration du challenge.
   *
   * Effets :
   *   - `undefined` → pas de timer affiché, pas de disabled sur
   *     expiration ;
   *   - fournie + dépassée → OTP disabled, timer en `text-destructive`,
   *     CTA remplacé par « Refaire la connexion ».
   */
  challengeExpiresAt?: string;

  /**
   * Message d'erreur backend (déjà résolu par `onInvalidCode` du
   * hook — c'est un message clair, pas un code d'erreur).
   * `null` / `undefined` → pas d'erreur, la bannière est masquée.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail de la compensation du `gap-8`.
   */
  error?: FormAlertValue;

  /** Callback qui efface l'erreur affichée. */
  onDismiss?: () => void;

  /**
   * Classe CSS additionnelle sur le `<form>` — utile pour ajuster
   * le spacing ou override le `gap-8` par défaut.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Nombre de chiffres du code TOTP — 6 (standard RFC 6238).
 */
const OTP_LENGTH = 6;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire MFA challenge — OTP 6 chiffres + countdown d'expiration.
 *
 * @example Standard (MFA — sans resend, avec countdown)
 *   ```tsx
 *   <MfaChallengeForm
 *     challengeExpiresAt="2026-11-04T15:50:00Z"
 *     onSubmit={({ code }) => mfa.mutate({ challengeToken: token, totpCode: code })}
 *     isPending={mfa.isPending}
 *     error={error}
 *   />
 *   ```
 *
 * @example Org-scoped (branding + lien retour login/<slug>)
 *   ```tsx
 *   <MfaChallengeForm
 *     organization={orgLookup}
 *     challengeExpiresAt={expiresAt}
 *     onSubmit={handleSubmit}
 *     isPending={mfa.isPending}
 *     error={error}
 *   />
 *   ```
 */
export function MfaChallengeForm({
  organization,
  onSubmit,
  isPending = false,
  challengeExpiresAt,
  error,
  onDismiss,
  className,
}: MfaChallengeFormProps) {
  const t = useTranslations('auth.mfa');
  const errorsT = useTranslations('auth.errors');

  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  // ── Timer d'expiration du challenge (1 tick/s) ────────────────────
  //
  // ⚠️ **`useCountdown` s'arrête à 0** — pas de re-render après
  //    expiration. Le hook est SSR-safe (calcul initial déterministe).
  const remainingSeconds = useCountdown({ targetIso: challengeExpiresAt });
  const isExpired = Boolean(challengeExpiresAt) && remainingSeconds === 0;
  const isUrgent = !isExpired && remainingSeconds > 0 && remainingSeconds <= 30;

  // ── Objet `activeAlert` unifié — pilote l'AnimatePresence ────────
  //
  // ⚠️ **Pattern identique à `login-form.tsx`** — un seul objet
  //    `{ key, alert, variant, onDismiss }` alimente la bannière
  //    animée. Prêt à accueillir d'autres variantes (info, warning)
  //    si le flow en ajoute.
  const activeAlert = error
    ? { key: 'error' as const, alert: error, variant: 'error' as const, onDismiss }
    : null;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending || isExpired) return;
    if (code.length !== OTP_LENGTH) {
      setCodeError(
        code.length === 0
          ? errorsT('verificationCodeRequired')
          : errorsT('invalidVerificationCode'),
      );
      e.currentTarget.querySelector<HTMLInputElement>('#mfa-code')?.focus();
      return;
    }
    setCodeError(null);
    onSubmit({ code });
  };

  const loginHref = organization ? (`/login/${organization.slug}` as const) : ('/login' as const);

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-8', className)} noValidate>
      {/* ════════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED (brandé ou générique)
       * ════════════════════════════════════════════════════════════════ */}

      {/* Logo + colonne (nom / sous-titre) */}
      {organization ? (
        <div className="flex flex-row items-center gap-3 text-left">
          <OrganizationAuthLogo src={organization.logoUrl} />
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="truncate text-3xl font-semibold tracking-tight">
              {organization.displayName}
            </h1>
            {organization.loginHeroText ? (
              <p className="text-muted-foreground max-w-sm text-sm">{organization.loginHeroText}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      <header className="space-y-3 text-left">
        <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
          {t('eyebrow')}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground max-w-sm text-sm">{t('description')}</p>
      </header>

      {/* ════════════════════════════════════════════════════════════════
       *  BANNIÈRE ERREUR ANIMÉE — même pattern que login-form
       *
       *  ⚠️ `height: 0 → 'auto'` + `marginBottom: 0 → -2rem` (exit) —
       *     le `-2rem` compense le `gap-8` du parent flex. Sans ça,
       *     le form sauterait de 32 px vers le haut à la fin du fade.
       * ════════════════════════════════════════════════════════════════ */}
      <AnimatePresence initial={false}>
        {activeAlert && (
          <motion.div
            key={activeAlert.key}
            initial={{ height: 0, opacity: 0, y: -6 }}
            animate={{ height: 'auto', opacity: 1, y: 0, marginBottom: 0 }}
            exit={{ height: 0, opacity: 0, y: -6, marginBottom: '-2rem' }}
            transition={{
              height: { duration: 0.24, ease: 'easeInOut' },
              marginBottom: { duration: 0.24, ease: 'easeInOut' },
              opacity: { duration: 0.16, ease: 'easeOut' },
              y: { duration: 0.2, ease: 'easeOut' },
            }}
            className="overflow-hidden"
          >
            <FormAlert
              alert={activeAlert.alert}
              variant={activeAlert.variant}
              onDismiss={activeAlert.onDismiss}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ════════════════════════════════════════════════════════════════
       *  INPUT OTP + COUNTDOWN
       * ════════════════════════════════════════════════════════════════ */}
      <div className="space-y-3">
        {/* ── Row : timer (gauche) — PAS de bouton Renvoyer en MFA ──── */}
        <div className="flex items-center justify-between gap-3">
          {challengeExpiresAt ? (
            <div
              className={cn(
                'text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium',
                isExpired && 'text-destructive',
                isUrgent && 'text-amber-600 dark:text-amber-400',
              )}
              aria-live="polite"
            >
              <HugeiconsIcon icon={Timer02Icon} className="size-3.5 shrink-0" aria-hidden="true" />
              {isExpired ? (
                <span>{t('countdown.expired')}</span>
              ) : (
                <span>
                  {t('countdown.remaining', {
                    time: formatTimeSeconds(remainingSeconds),
                  })}
                </span>
              )}
            </div>
          ) : (
            <span aria-hidden="true" />
          )}
        </div>

        {/* ── Label ─────────────────────────────────────────────────── */}
        <label htmlFor="mfa-code" className="block text-sm font-medium">
          {t('codeLabel')}
        </label>

        {/* ── Input OTP — 6 slots `rounded-md`, disabled si expiré ──── */}
        <InputOTP
          id="mfa-code"
          maxLength={OTP_LENGTH}
          inputMode="numeric"
          pattern="^[0-9]*$"
          value={code}
          onChange={(value) => {
            setCode(value.replace(/[^0-9]/g, '').slice(0, OTP_LENGTH));
            setCodeError(null);
          }}
          disabled={isPending || isExpired}
          aria-label={t('codeLabel')}
          aria-invalid={!!codeError}
        >
          <InputOTPGroup className="relative flex w-full gap-2 rounded-md p-1">
            {Array.from({ length: OTP_LENGTH }, (_, i) => (
              <InputOTPSlot
                key={i}
                index={i}
                className={cn(
                  'border-border bg-background focus:border-ring focus:ring-ring/20 size-20 rounded-md border text-lg font-semibold transition-shadow focus:ring-2',
                  codeError && 'border-destructive',
                )}
              />
            ))}
          </InputOTPGroup>
        </InputOTP>
        {codeError && (
          <p className="text-destructive text-sm" role="alert">
            {codeError}
          </p>
        )}
      </div>

      {/* ════════════════════════════════════════════════════════════════
       *  ACTIONS — 2 cas :
       *
       *    - **expiré**  → bouton pleine largeur "Refaire la connexion"
       *      (form disabled, un CTA submit serait une impasse UX) ;
       *    - **normal**  → CTA Vérifier + lien "Retour à la connexion".
       *
       *  ⚠️ **Base UI Button — `render` prop** — `render={<Link />}`
       *     au lieu de `asChild` (non supporté par base-ui). Le Link
       *     devient l'élément rendu, le Button lui applique son style.
       * ════════════════════════════════════════════════════════════════ */}
      {isExpired ? (
        <Button
          render={<Link href={loginHref}>{t('backToLogin')}</Link>}
          className="h-12 w-full rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
        />
      ) : (
        <FormActions
          submitLabel={t('submit')}
          pendingLabel={t('submitting')}
          isPending={isPending}
          disabled={isPending || isExpired}
          fullWidth
          submitIcon={CheckmarkCircle02Icon}
          submitClassName="h-12 rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
        >
          <p className="text-muted-foreground text-center text-sm">
            {t('lostAccess')}{' '}
            <Link
              href={loginHref}
              className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
            >
              {t('backToLogin')}
            </Link>
          </p>
        </FormActions>
      )}

      {/* ════════════════════════════════════════════════════════════════
       *  FOOTNOTE SÉCURITÉ — rappel utilisateur
       * ════════════════════════════════════════════════════════════════ */}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

MfaChallengeForm.displayName = 'MfaChallengeForm';
