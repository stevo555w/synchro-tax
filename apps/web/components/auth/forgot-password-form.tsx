/**
 * Rôle : **Formulaire de demande de reset — présentation pure**.
 * Transparent (aucun fond, aucune bordure, aucun padding externe) —
 * le layout `(auth)/layout.tsx` rend la card et le hero.
 *
 * **Contexte** — l'utilisateur a oublié son mot de passe. Il saisit
 * l'email OU le téléphone associé à son compte. Le backend envoie un
 * code OTP SI le compte existe (anti-énumération stricte). Le form
 * ne sait JAMAIS si le compte existe — c'est volontaire.
 *
 * **Layout — 4 blocs verticaux** (`gap-8`) :
 *
 *   1. **StepIndicator** — 3 étapes (Demande → Vérification →
 *      Nouveau mot de passe), `currentStep="request"`.
 *   2. **Header LEFT-ALIGNED** — eyebrow uppercase + titre `text-3xl`
 *      + description (« Saisissez l'e-mail ou le numéro associé »).
 *   3. **Switch canal** (Email ⇄ Téléphone) — pill `rounded-md`
 *      `bg-muted` avec indicateur coulissant framer-motion.
 *   4. **Champ email OU téléphone** — transition `opacity + translateY`.
 *   5. **Actions** — CTA `Envoyer le code` `h-12 rounded-md` + lien
 *      « Retour à la connexion » et lien d'inscription toujours visible.
 *      Après cinq demandes en dix minutes, le formulaire affiche un
 *      compte à rebours et reste désactivé jusqu'à la fin du blocage.
 *
 * ⚠️ **Animation de la bannière d'erreur — même pattern que `login-form`** —
 *    la bannière `<FormAlert>` est wrappée dans un `<motion.div>`
 *    qui anime `height` + `marginBottom` + `opacity` + `y`. Le
 *    `marginBottom` négatif (`-2rem`) sur l'exit compense le `gap-8`
 *    du parent flex : quand l'alerte collapse à `height: 0`, elle
 *    disparaît **sans faire sauter** le reste du formulaire. Le
 *    contenu remonte progressivement au lieu de "téléporter" à la
 *    fin du fade. Aucun layout shift perceptible.
 *
 *    Sans cette compensation, à la fin de l'exit, le `<div>` du
 *    `<motion.div>` laisserait un trou de `2rem` (le `gap`) — le
 *    formulaire sauterait de 32 px vers le haut.
 *
 * ⚠️ **Switch canal — `role="tablist"`** — sémantique d'un choix A/B
 *    (pas `switch` on/off). Chaque bouton est `role="tab"` +
 *    `aria-selected`. Cohérent avec `login-form.tsx` (même pattern
 *    framer-motion `layoutId` + AnimatePresence pour le contenu).
 *
 * ⚠️ **`onDismiss` appelé au changement de canal** — quand
 *    l'utilisateur bascule email → phone (ou inverse), l'erreur
 *    précédente est effacée via `handleChannelChange`. Sinon une
 *    erreur « email invalide » collerait après le passage en phone,
 *    créant une confusion.
 *
 * ⚠️ **CTA `rounded-md`** — la décision design actuelle est
 *    `rounded-md` pour les inputs et CTA (plus de `rounded-full`).
 *    Le pill du switch reste `rounded-md` (même pattern que
 *    login-form).
 *
 * ⚠️ **Pré-remplissage initial uniquement — LAZY** — `initialEmail`
 *    et `initialPhoneE164` sont fournis par le flow depuis l'URL.
 *    Ils servent uniquement à initialiser le state via `useState(() => …)`.
 *    Un changement de prop sans remount est ignoré (protection de
 *    la saisie utilisateur).
 *
 * ⚠️ **Trim au mount** — `initialEmail.trim()` et
 *    `initialPhoneE164.trim()` suppriment les espaces superflus
 *    (copier-coller depuis un mail). Une valeur vide (`''`) est
 *    traitée comme absente.
 *
 * ⚠️ **Priorité canal** — un email initial non vide sélectionne
 *    l'onglet e-mail, sinon un téléphone sélectionne l'onglet téléphone.
 *    Si les deux existent, l'email est prioritaire.
 *
 * ⚠️ **`organization` — absent** — le reset password n'est PAS
 *    org-scoped (contrairement à login/register). Le reset de mot
 *    de passe est global à l'utilisateur (un seul mot de passe quel
 *    que soit l'org active).
 *
 * Dépend de :
 *   - `framer-motion` (`motion`, `AnimatePresence`)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/common/step-indicator` (`StepIndicator`)
 *   - `@/components/form/{email,phone}-input`
 *   - `@/components/form/{form-field,form-actions,form-alert}`
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/core-free-icons` (`Mail01Icon`, `SmartPhone01Icon`,
 *     `SentIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`PasswordResetRequest`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/forgot-password-flow.tsx`
 *   - `app/[locale]/(auth)/password/forgot/page.tsx` (via flow)
 */

'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { Mail01Icon, SentIcon, SmartPhone01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { PasswordResetRequest } from '@workspace/contracts';
import type { PublicOrganizationLookup } from '@workspace/contracts';

import { OrganizationAuthLogo } from '@/components/auth/organization-auth-logo';
import { StepIndicator } from '@/components/common/step-indicator';
import { EmailInput } from '@/components/form/email-input';
import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { FormField } from '@/components/form/form-field';
import { PhoneInput } from '@/components/form/phone-input';
import { Link } from '@/i18n/navigation';
import { authPaths } from '@/lib/constants/routes';
import { isE164Phone } from '@/lib/format/phone';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Canal de contact choisi par l'utilisateur.
 *
 *   - `'email'` — saisie d'un email (`PasswordResetRequest.email` rempli) ;
 *   - `'phone'` — saisie d'un téléphone E.164
 *     (`PasswordResetRequest.phoneE164` rempli).
 */
export type ForgotPasswordChannel = 'email' | 'phone';

/**
 * Props du `<ForgotPasswordForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut**.
 */
export interface ForgotPasswordFormProps {
  /** Organisation du portail courant, pour conserver son identité visuelle. */
  organization?: PublicOrganizationLookup;

  /**
   * Callback de soumission — reçoit le body `PasswordResetRequest`
   * (XOR `{ email }` OU `{ phoneE164 }`, jamais les deux).
   *
   * ⚠️ **Type `PasswordResetRequest` du contracts** — le flow
   *    transmet directement au hook `usePasswordResetRequest()` qui
   *    accepte le même type. Zéro transformation côté flow.
   */
  onSubmit: (values: PasswordResetRequest) => void;

  /**
   * `true` pendant la mutation (`usePasswordResetRequest.isPending`)
   * — désactive input, switch et CTA. Le bouton CTA affiche un
   * spinner.
   */
  isPending?: boolean;

  /** Horodatage Unix en millisecondes après lequel le blocage expire. */
  rateLimitedUntil?: number | null;

  /**
   * Message d'erreur backend (clé i18n `auth.errors.*` OU message
   * brut). `null` = pas d'erreur, la bannière est masquée.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail de la compensation du `gap-8`.
   */
  error?: FormAlertValue;

  /** Callback qui efface l'erreur affichée. */
  onDismiss?: () => void;

  /**
   * Email pré-rempli (depuis `?email=` de l'URL). Prioritaire sur
   * `initialPhoneE164` si les deux sont fournis.
   *
   * ⚠️ Utilisé uniquement comme valeur initiale (lazy `useState`) :
   *    après le mount, le state local prend le relais et cette prop
   *    ne réécrase pas la saisie.
   *
   * ⚠️ Force `channel='email'` si la valeur trimée est non vide.
   *
   * ⚠️ **Trim automatique** — les espaces superflus sont supprimés
   *    au mount.
   */
  initialEmail?: string;

  /**
   * Téléphone E.164 pré-rempli (depuis `?phone=` de l'URL). Utilisé
   * uniquement si `initialEmail` est absent ou vide.
   *
   * ⚠️ Force `channel='phone'` si la valeur trimée est non vide.
   *
   * ⚠️ **Trim automatique** — idem `initialEmail`.
   */
  initialPhoneE164?: string;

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
 * Options du switch canal — ordre stable `[email, phone]`.
 *
 * ⚠️ **Ordre fixe** — la mémoire musculaire de l'utilisateur
 *    s'attend à voir « E-mail | Téléphone ». Un tri dynamique
 *    casserait l'UX et rendrait les tests E2E flaky.
 */
const CHANNEL_OPTIONS: Array<{
  value: ForgotPasswordChannel;
  icon: typeof Mail01Icon;
}> = [
  { value: 'email', icon: Mail01Icon },
  { value: 'phone', icon: SmartPhone01Icon },
];

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire de demande de reset — switch canal + champ unique.
 *
 * @example Utilisation basique
 *   ```tsx
 *   <ForgotPasswordForm
 *     onSubmit={(values) => request.mutate(values)}
 *     isPending={request.isPending}
 *     error={error}
 *   />
 *   ```
 *
 * @example Avec pré-remplissage depuis URL
 *   ```tsx
 *   // URL: /password/forgot?email=amina@example.cm
 *   <ForgotPasswordForm
 *     initialEmail="amina@example.cm"
 *     onSubmit={(values) => request.mutate(values)}
 *     isPending={request.isPending}
 *     error={error}
 *   />
 *   // → canal email sélectionné, champ pré-rempli
 *   ```
 */
export function ForgotPasswordForm({
  organization,
  onSubmit,
  isPending = false,
  rateLimitedUntil = null,
  error,
  onDismiss,
  initialEmail,
  initialPhoneE164,
  className,
}: ForgotPasswordFormProps) {
  const t = useTranslations('auth.forgotPassword');
  const errorsT = useTranslations('auth.errors');

  // ── State contrôlé localement — LAZY init avec trim ───────────────
  //
  // ⚠️ **Lazy initializers** — les valeurs `initialEmail` /
  //    `initialPhoneE164` ne sont lues qu'AU MOUNT. Un re-render
  //    avec des props changées est IGNORÉ (protection de la saisie
  //    utilisateur). En pratique, chaque navigation remonte le
  //    `ForgotPasswordFlow` donc le mount se fait bien à chaque
  //    changement d'URL.
  //
  // ⚠️ **Priorité `initialEmail` > `initialPhoneE164`** — si les
  //    deux sont fournis non vides, le canal email gagne (design :
  //    email est le canal par défaut).
  //
  // ⚠️ **Trim au mount** — `initialEmail.trim()` supprime les
  //    espaces superflus. Une valeur vide (`''`) est traitée comme
  //    absente.
  const [channel, setChannel] = useState<ForgotPasswordChannel>(() => {
    if (initialEmail?.trim()) return 'email';
    if (initialPhoneE164?.trim()) return 'phone';
    return 'email';
  });
  const [email, setEmail] = useState(() => initialEmail?.trim() ?? '');
  const [phone, setPhone] = useState(() => initialPhoneE164?.trim() ?? '');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; phone?: string }>({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (rateLimitedUntil === null) return;

    const updateTime = () => setNow(Date.now());
    updateTime();
    const interval = window.setInterval(() => {
      updateTime();
      if (Date.now() >= rateLimitedUntil) window.clearInterval(interval);
    }, 1000);

    return () => window.clearInterval(interval);
  }, [rateLimitedUntil]);

  const secondsRemaining =
    rateLimitedUntil === null ? 0 : Math.max(0, Math.ceil((rateLimitedUntil - now) / 1000));
  const isRateLimited = secondsRemaining > 0;
  const countdownLabel = t('rateLimitedCountdown', {
    minutes: Math.floor(secondsRemaining / 60),
    seconds: String(secondsRemaining % 60).padStart(2, '0'),
  });

  // ── Handler changement de canal — clear erreur ───────────────────
  //
  // ⚠️ **`onDismiss` appelé au changement** — sinon une erreur
  //    « email invalide » resterait affichée après le passage en
  //    mode phone. Confusion UX évitée.
  const handleChannelChange = (next: ForgotPasswordChannel) => {
    if (next === channel) return;
    onDismiss?.();
    setChannel(next);
    setFieldErrors({});
  };

  // ── Objet `activeAlert` unifié — pilote l'AnimatePresence ────────
  //
  // ⚠️ **Pattern identique à `login-form.tsx`** — un seul objet
  //    `{ key, alert, variant, onDismiss }` alimente la bannière
  //    animée. Évite les duplications conditionnelles, garantit une
  //    clé `key` stable pour l'AnimatePresence. Prêt à accueillir
  //    d'autres variantes (info, warning) si le flow en ajoute.
  const activeAlert = error
    ? { key: 'error' as const, alert: error, variant: 'error' as const, onDismiss }
    : null;

  // ── Validation locale ────────────────────────────────────────────
  // La soumission affiche les erreurs traduites et focalise le champ
  // invalide ; le CTA n'est désactivé que pendant la mutation.
  // ── Handlers ─────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending || isRateLimited) return;
    const form = e.currentTarget;
    const errors: typeof fieldErrors = {};
    if (channel === 'email') {
      const emailInput = form.querySelector<HTMLInputElement>('#forgot-email');
      if (!email.trim()) errors.email = errorsT('requiredField');
      else if (emailInput?.validity.typeMismatch) errors.email = errorsT('invalidEmail');
    } else if (!phone.trim()) {
      errors.phone = errorsT('requiredField');
    } else if (!isE164Phone(phone)) {
      errors.phone = errorsT('invalidPhone');
    }
    setFieldErrors(errors);
    if (errors.email || errors.phone) {
      form
        .querySelector<HTMLInputElement>(channel === 'email' ? '#forgot-email' : '#forgot-phone')
        ?.focus();
      return;
    }
    onSubmit(channel === 'email' ? { email: email.trim() } : { phoneE164: phone });
  };

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-8', className)} noValidate>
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

      {/* ════════════════════════════════════════════════════════════════
       *  STEP INDICATOR — 3 étapes, on est sur "request"
       * ════════════════════════════════════════════════════════════════ */}
      <StepIndicator
        steps={[
          { id: 'request', label: t('steps.request') },
          { id: 'verify', label: t('steps.verify') },
          { id: 'newPassword', label: t('steps.newPassword') },
        ]}
        currentStep="request"
        orientation="horizontal"
        size="sm"
      />

      {/* ════════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED
       * ════════════════════════════════════════════════════════════════ */}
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
       *  SWITCH CANAL — pill rounded-md animé (framer-motion)
       * ════════════════════════════════════════════════════════════════ */}
      <ChannelSwitch
        value={channel}
        onChange={handleChannelChange}
        disabled={isPending || isRateLimited}
      />

      {/* ════════════════════════════════════════════════════════════════
       *  CHAMP EMAIL OU PHONE — transition opacity + translateY
       * ════════════════════════════════════════════════════════════════ */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={channel}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
        >
          {channel === 'email' ? (
            <FormField
              id="forgot-email"
              label={t('email.label')}
              required
              variant="underline"
              error={fieldErrors.email}
            >
              <EmailInput
                id="forgot-email"
                value={email}
                onChange={(value) => {
                  setEmail(value);
                  setFieldErrors((current) => ({ ...current, email: undefined }));
                }}
                placeholder={t('email.placeholder')}
                autoComplete="email"
                disabled={isPending || isRateLimited}
                required
                error={fieldErrors.email}
              />
            </FormField>
          ) : (
            <FormField
              id="forgot-phone"
              label={t('phone.label')}
              required
              variant="underline"
              error={fieldErrors.phone}
            >
              <PhoneInput
                id="forgot-phone"
                value={phone}
                onChange={(value) => {
                  setPhone(value);
                  setFieldErrors((current) => ({ ...current, phone: undefined }));
                }}
                placeholder={t('phone.placeholder')}
                disabled={isPending || isRateLimited}
                required
                error={fieldErrors.phone}
              />
            </FormField>
          )}
        </motion.div>
      </AnimatePresence>

      {/* ════════════════════════════════════════════════════════════════
       *  ACTIONS — CTA rounded-md + lien retour
       * ════════════════════════════════════════════════════════════════ */}
      <FormActions
        submitLabel={isRateLimited ? countdownLabel : t('submit')}
        pendingLabel={t('submitting')}
        isPending={isPending}
        disabled={isPending || isRateLimited}
        fullWidth
        submitIcon={SentIcon}
        submitClassName="h-12 rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
      >
        <p className="text-muted-foreground text-center text-sm">
          {t('backToLoginPrompt')}{' '}
          <Link
            href={organization ? authPaths.loginByOrg(organization.slug) : authPaths.login}
            className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t('backToLogin')}
          </Link>
        </p>
        <p className="text-muted-foreground text-center text-sm">
          {t('registerPrompt')}{' '}
          <Link
            href={organization ? authPaths.registerByOrg(organization.slug) : authPaths.register}
            className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t('registerLink')}
          </Link>
        </p>
      </FormActions>

      {/* ════════════════════════════════════════════════════════════════
       *  FOOTNOTE SÉCURITÉ — rappel utilisateur
       * ════════════════════════════════════════════════════════════════ */}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

ForgotPasswordForm.displayName = 'ForgotPasswordForm';

// ════════════════════════════════════════════════════════════════════════════
// ChannelSwitch — pill rounded-md animé (framer-motion)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props internes de `<ChannelSwitch>`.
 */
interface ChannelSwitchProps {
  /** Canal actuellement sélectionné. */
  value: ForgotPasswordChannel;
  /** Callback de changement — reçoit le nouveau canal. */
  onChange: (next: ForgotPasswordChannel) => void;
  /** `true` = switch désactivé (mutation en cours). */
  disabled?: boolean;
}

/**
 * Switch à 2 positions (Email ⇄ Téléphone) — indicateur coulissant.
 *
 * ⚠️ **`role="tablist"` + `role="tab"` + `aria-selected`** — sémantique
 *    d'un choix A/B (pas `switch` on/off).
 *
 * ⚠️ **Pill `rounded-md`** — le conteneur `bg-muted` et l'indicateur
 *    partagent `rounded-md`. Cohérent avec les inputs et le CTA du
 *    form (pattern login-form).
 *
 * ⚠️ **`layoutId` framer-motion** — spring rapide (`stiffness: 400,
 *    damping: 30`). L'indicateur coulisse entre les 2 positions.
 *
 * ⚠️ **Icônes toujours visibles** — `Mail01Icon` / `SmartPhone01Icon`
 *    à gauche du label, colorées selon l'état actif (`text-foreground`
 *    actif, `text-muted-foreground` inactif). Le z-index (`relative
 *    z-10`) garantit que l'icône et le label sont AU-DESSUS de
 *    l'indicateur coulissant (`absolute inset-0`).
 */
function ChannelSwitch({ value, onChange, disabled }: ChannelSwitchProps) {
  const t = useTranslations('auth.forgotPassword');

  return (
    <div
      role="tablist"
      aria-label={t('channels.label')}
      className="bg-muted relative flex w-full rounded-md p-1"
    >
      {CHANNEL_OPTIONS.map((opt) => {
        const isActive = value === opt.value;
        const Icon = opt.icon;

        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.value)}
            disabled={disabled}
            className="relative z-10 flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed"
          >
            {isActive && (
              <motion.span
                layoutId="forgot-password-channel-indicator"
                className="bg-background dark:bg-primary absolute inset-0 rounded-md shadow-sm"
                transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                aria-hidden="true"
              />
            )}
            <HugeiconsIcon
              icon={Icon}
              className={cn(
                'relative z-10 size-4 transition-colors',
                isActive ? 'text-foreground' : 'text-muted-foreground',
              )}
              aria-hidden="true"
            />
            <span
              className={cn(
                'relative z-10 transition-colors',
                isActive ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {t(`channels.${opt.value}`)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
