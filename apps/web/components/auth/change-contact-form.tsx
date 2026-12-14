/**
 * Rôle : **Formulaire de demande de changement de contact** (étape 1
 * du flow contact-change). Transparent (aucun fond, aucune bordure,
 * aucun padding externe) — le layout `(auth)/layout.tsx` rend la card
 * et le hero.
 *
 * **Contexte** — l'utilisateur souhaite changer son adresse email OU
 * son numéro de téléphone. Il saisit la nouvelle valeur + (si compte
 * avec password) son mot de passe actuel. Le backend envoie un code
 * 6 chiffres au NOUVEAU contact ET une notification à l'ANCIEN email
 * (lien `cancelUrl` — 24 h). Le changement n'est PAS encore effectif —
 * il faut passer par l'étape 2 (`verify-contact-change-form`).
 *
 * **Layout — 5 blocs verticaux** (`gap-8`) :
 *
 *   1. **StepIndicator** — 2 étapes (Demande → Vérification),
 *      `currentStep="request"`, `orientation="horizontal"`, `size="sm"`.
 *   2. **Header LEFT-ALIGNED** — eyebrow uppercase + titre `text-3xl`
 *      + description. Contextualisé au canal (`email` vs `phone`).
 *   3. **Valeur actuelle** — bloc info muted avec icône, libellé
 *      « Adresse email actuelle » / « Numéro actuel » + la valeur.
 *   4. **Champ nouvelle valeur** — `EmailInput` ou `PhoneInput` selon
 *      `channel`, avec `description` hint.
 *   5. **Mot de passe actuel** — `PasswordInput`, conditionnel via
 *      `requiresPassword`. **Masqué** sur compte OAuth-only (mode SET).
 *   6. **Actions** — CTA `Envoyer le code` `h-12 rounded-md` + lien
 *      « Retour à la sécurité ».
 *
 * ⚠️ **Animation d'alerte — même pattern que `login-form`** — la
 *    bannière d'erreur (via `<FormAlert>`) est wrappée dans un
 *    `<motion.div>` qui anime `height` + `marginBottom` + `opacity` +
 *    `y`. Le `marginBottom` négatif (`-2rem`) sur l'exit compense le
 *    `gap-8` du parent flex : quand l'alerte collapse à `height: 0`,
 *    elle disparaît **sans faire sauter** le reste du formulaire.
 *    Le contenu remonte progressivement au lieu de "téléporter" à
 *    la fin du fade. Aucun layout shift perceptible.
 *
 *    Sans cette compensation, à la fin de l'exit, le `<div>` du
 *    `<motion.div>` (retiré par `<AnimatePresence>`) laisserait un
 *    trou de `2rem` (le `gap`) — le formulaire sauterait de 32 px
 *    vers le haut.
 *
 * ⚠️ **`channel` — prop obligatoire** — le canal est FIXÉ par la page
 *    (`/me/security/email` vs `/me/security/phone`). Pas de switch —
 *    changer de canal entre 2 pages distinctes est plus clair (URL
 *    distincte = intention explicite, pas d'ambiguïté sur l'historique
 *    navigateur).
 *
 * ⚠️ **`requiresPassword` — conditionnel** — si `user.passwordHash !==
 *    null` (compte avec password) → `true` → champ visible + requis.
 *    Si compte OAuth-only → `false` → champ masqué + valeur OMISE du
 *    body (mode SET backend).
 *
 * ⚠️ **`currentValue` — affichage de l'ancienne valeur** — l'utilisateur
 *    peut vérifier ce qu'il remplace. `null` = compte sans valeur
 *    actuelle pour ce canal (email null sur compte phone-only, cas
 *    rare). Masqué si null.
 *
 * ⚠️ **Pas de `initialNew` (pré-remplissage)** — contrairement à
 *    `ForgotPasswordForm`, on ne pré-remplit PAS la nouvelle valeur
 *    (l'utilisateur tape ce qu'il veut). Le canal est fixé par la
 *    page, pas par l'URL.
 *
 * ⚠️ **Pas de `organization`** — la sécurité n'est pas org-scoped
 *    (le contact est global à l'utilisateur, indépendant de l'org
 *    active).
 *
 * ⚠️ **Pas de switch framer-motion** — le canal étant fixé, il n'y a
 *    pas de transition entre 2 onglets. Simplicité > animation
 *    inutile.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion`)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/common/step-indicator` (`StepIndicator`)
 *   - `@/components/form/{email,phone,password}-input`
 *   - `@/components/form/{form-actions,form-alert,form-field,form-help}`
 *   - `@hugeicons/core-free-icons` (`Mail01Icon`, `SmartPhone01Icon`,
 *     `SentIcon`, `Shield01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`RequestContactChangeRequest`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/change-contact-flow.tsx`
 *   - `app/[locale]/(app)/me/security/email/page.tsx` (via flow)
 *   - `app/[locale]/(app)/me/security/phone/page.tsx` (via flow)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users.email, users.phone_e164, users.password_hash)
 *   - `0019_channels_security` (verification_challenges)
 */

'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { Mail01Icon, Shield01Icon, SmartPhone01Icon, SentIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { RequestContactChangeRequest } from '@workspace/contracts';

import { StepIndicator } from '@/components/common/step-indicator';
import { EmailInput } from '@/components/form/email-input';
import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { FormField } from '@/components/form/form-field';
import { FormHelp } from '@/components/form/form-help';
import { PasswordInput } from '@/components/form/password-input';
import { PhoneInput } from '@/components/form/phone-input';
import { Link } from '@/i18n/navigation';
import { isE164Phone } from '@/lib/format/phone';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Canal du changement — fixé par la page.
 *
 *   - `'email'` — page `/me/security/email`, changement d'email ;
 *   - `'phone'` — page `/me/security/phone`, changement de téléphone.
 */
export type ChangeContactChannel = 'email' | 'phone';

/**
 * Props du `<ChangeContactForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le form est partagé
 *    entre les 2 pages (email + phone) avec des props différentes.
 */
export interface ChangeContactFormProps {
  /**
   * Canal du changement (fixé par la page — pas de switch).
   *
   * ⚠️ **Pilote le rendu** :
   *    - l'icône du bloc « valeur actuelle » (`Mail01Icon` / `SmartPhone01Icon`) ;
   *    - l'input (`EmailInput` / `PhoneInput`) ;
   *    - les clés i18n (`eyebrow.email` / `eyebrow.phone`, etc.).
   */
  channel: ChangeContactChannel;

  /**
   * Valeur actuelle du canal (email ou téléphone du user, depuis
   * `useAuth().user`). Affichée dans un bloc info pour que
   * l'utilisateur voie ce qu'il remplace.
   *
   * ⚠️ **`null` autorisé** — un compte créé uniquement par téléphone
   *    a `email = null`. Dans ce cas, le bloc « valeur actuelle » est
   *    MASQUÉ (l'utilisateur définit une première valeur, il n'en
   *    remplace pas une).
   */
  currentValue?: string | null;

  /**
   * Le compte a-t-il un mot de passe (mode CHANGE) ou non (mode SET) ?
   *
   * ⚠️ **`true`** — champ `currentPassword` visible + requis. Le
   *    backend vérifiera le password et rejettera 401
   *    `auth.invalid_credentials` si incorrect.
   *
   * ⚠️ **`false`** — champ `currentPassword` MASQUÉ + valeur OMISE
   *    du body. Cas OAuth-only : l'utilisateur n'a pas de password
   *    actuel à fournir. Le backend détecte `user.passwordHash ===
   *    null` et bascule en mode SET.
   *
   * ⚠️ **Défaut `true`** — cas le plus courant. Le flow passe
   *    `requiresPassword={session.user.passwordHash !== null}` (ou
   *    équivalent) pour les comptes OAuth-only.
   */
  requiresPassword?: boolean;

  /**
   * Callback de soumission — reçoit le body contract
   * `RequestContactChangeRequest` (discriminated union sur `channel`).
   *
   * ⚠️ **Le form fait déjà la transformation** — pas besoin de
   *    reformater côté flow. Passer directement à
   *    `useRequestContactChange().mutate(body)`.
   */
  onSubmit: (values: RequestContactChangeRequest) => void;

  /**
   * `true` pendant la mutation (`useRequestContactChange().isPending`)
   * — désactive les inputs et le CTA. Le bouton CTA affiche un spinner.
   */
  isPending?: boolean;

  /**
   * Message d'erreur backend (clé i18n `auth.errors.*` OU message
   * brut). `null` = pas d'erreur, la bannière est masquée.
   *
   * ⚠️ **Animée** — la bannière est wrappée dans un `<motion.div>`
   *    qui anime `height` + `marginBottom` + `opacity` + `y`. Le
   *    reste du form remonte progressivement quand l'erreur
   *    disparaît (voir JSDoc en-tête).
   *
   * ⚠️ **Cas typiques relayés par le flow** :
   *    - `auth.password_required` → mot de passe requis mais absent ;
   *    - `auth.password_unexpected` → mot de passe fourni sur compte OAuth-only ;
   *    - `auth.contact_unchanged` → nouvelle valeur = actuelle ;
   *    - `auth.invalid_credentials` (401) → mot de passe actuel incorrect ;
   *    - `auth.email_taken` / `auth.phone_taken` (409) → valeur prise par un autre compte.
   */
  error?: FormAlertValue;

  /** Callback qui efface l'erreur affichée. */
  onDismiss?: () => void;

  /** Classe CSS additionnelle sur le `<form>`. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire de demande de changement de contact — étape 1.
 *
 * @example Page email (compte avec password)
 *   ```tsx
 *   <ChangeContactForm
 *     channel="email"
 *     currentValue={session.user.email}
 *     requiresPassword
 *     onSubmit={(values) => request.mutate(values)}
 *     isPending={request.isPending}
 *     error={error}
 *   />
 *   ```
 *
 * @example Page phone (compte OAuth-only)
 *   ```tsx
 *   <ChangeContactForm
 *     channel="phone"
 *     currentValue={session.user.phoneE164}
 *     requiresPassword={false}
 *     onSubmit={(values) => request.mutate(values)}
 *     isPending={request.isPending}
 *   />
 *   ```
 */
export function ChangeContactForm({
  channel,
  currentValue,
  requiresPassword = true,
  onSubmit,
  isPending = false,
  error,
  onDismiss,
  className,
}: ChangeContactFormProps) {
  const t = useTranslations('auth.changeContact.request');
  const errorsT = useTranslations('auth.errors');

  // ── Résolution du message d'erreur ────────────────────────────────
  const errorMessage =
    typeof error === 'string' && errorsT.has(error as Parameters<typeof errorsT>[0])
      ? errorsT(error as Parameters<typeof errorsT>[0])
      : error;

  // ── Objet `activeAlert` unifié — pilote l'AnimatePresence ────────
  //
  // ⚠️ **Pattern identique à `login-form.tsx`** — un seul objet
  //    `{ key, alert, variant, onDismiss }` alimente la bannière
  //    animée. Évite les duplications conditionnelles, garantit une
  //    clé `key` stable pour l'AnimatePresence (`error` vs `notice`).
  const activeAlert = errorMessage
    ? { key: 'error' as const, alert: errorMessage, variant: 'error' as const, onDismiss }
    : null;

  // ── State contrôlé localement ──────────────────────────────────────
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'contact' | 'currentPassword', string>>
  >({});

  const newValue = channel === 'email' ? newEmail.trim() : newPhone;

  // ── Handlers ───────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending) return;
    const form = e.currentTarget;
    const errors: typeof fieldErrors = {};
    if (!newValue) {
      errors.contact = errorsT('requiredField');
    } else if (channel === 'email') {
      const emailInput = form.querySelector<HTMLInputElement>('#change-email-new');
      if (emailInput?.validity.typeMismatch) errors.contact = errorsT('invalidEmail');
    } else if (!isE164Phone(newPhone)) {
      errors.contact = errorsT('invalidPhone');
    }
    if (requiresPassword && !currentPassword) errors.currentPassword = errorsT('requiredField');
    setFieldErrors(errors);
    if (errors.contact || errors.currentPassword) {
      form
        .querySelector<HTMLInputElement>(
          errors.contact ? `#change-${channel}-new` : '#change-current-password',
        )
        ?.focus();
      return;
    }

    const body: RequestContactChangeRequest =
      channel === 'email'
        ? {
            channel: 'email',
            newEmail: newEmail.trim(),
            ...(requiresPassword ? { currentPassword } : {}),
          }
        : {
            channel: 'phone',
            newPhoneE164: newPhone,
            ...(requiresPassword ? { currentPassword } : {}),
          };

    onSubmit(body);
  };

  const ChannelIcon = channel === 'email' ? Mail01Icon : SmartPhone01Icon;

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-8', className)} noValidate>
      {/* ════════════════════════════════════════════════════════════════
       *  STEP INDICATOR — 2 étapes, on est sur "request"
       * ════════════════════════════════════════════════════════════════ */}
      <StepIndicator
        steps={[
          { id: 'request', label: t('steps.request') },
          { id: 'verify', label: t('steps.verify') },
        ]}
        currentStep="request"
        orientation="horizontal"
        size="sm"
      />

      {/* ════════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED (contextualisé canal)
       * ════════════════════════════════════════════════════════════════ */}
      <header className="space-y-3 text-left">
        <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
          {t(`eyebrow.${channel}`)}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{t(`title.${channel}`)}</h1>
        <p className="text-muted-foreground max-w-sm text-sm">{t(`description.${channel}`)}</p>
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
       *  VALEUR ACTUELLE — bloc info (masqué si null)
       * ════════════════════════════════════════════════════════════════ */}
      {currentValue && (
        <div className="bg-muted/40 flex items-start gap-3 rounded-lg border p-4">
          <div className="bg-background shadow-xs flex size-9 shrink-0 items-center justify-center rounded-full">
            <HugeiconsIcon
              icon={ChannelIcon}
              className="text-muted-foreground size-4"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">
              {t(`currentLabel.${channel}`)}
            </p>
            <p className="mt-0.5 truncate text-sm font-medium">{currentValue}</p>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
       *  NOUVELLE VALEUR — EmailInput ou PhoneInput selon canal
       * ════════════════════════════════════════════════════════════════ */}
      <FormField
        id={`change-${channel}-new`}
        label={t(`new.${channel}.label`)}
        description={t(`new.${channel}.hint`)}
        required
        variant="underline"
        error={fieldErrors.contact}
      >
        {channel === 'email' ? (
          <EmailInput
            id={`change-${channel}-new`}
            value={newEmail}
            onChange={(value) => {
              setNewEmail(value);
              setFieldErrors((current) => ({ ...current, contact: undefined }));
            }}
            placeholder={t('new.email.placeholder')}
            autoComplete="email"
            disabled={isPending}
            required
            error={fieldErrors.contact}
          />
        ) : (
          <PhoneInput
            id={`change-${channel}-new`}
            value={newPhone}
            onChange={(value) => {
              setNewPhone(value);
              setFieldErrors((current) => ({ ...current, contact: undefined }));
            }}
            placeholder={t('new.phone.placeholder')}
            disabled={isPending}
            required
            error={fieldErrors.contact}
          />
        )}
      </FormField>

      {/* ════════════════════════════════════════════════════════════════
       *  MOT DE PASSE ACTUEL — conditionnel (masqué si OAuth-only)
       * ════════════════════════════════════════════════════════════════ */}
      {requiresPassword && (
        <FormField
          id="change-current-password"
          label={t('currentPassword.label')}
          description={t('currentPassword.hint')}
          required
          variant="underline"
        >
          <PasswordInput
            id="change-current-password"
            value={currentPassword}
            onChange={(value) => {
              setCurrentPassword(value);
              setFieldErrors((current) => ({ ...current, currentPassword: undefined }));
            }}
            autoComplete="current-password"
            placeholder={t('currentPassword.placeholder')}
            disabled={isPending}
            required
            error={fieldErrors.currentPassword}
          />
        </FormField>
      )}

      {/* ── Notice OAuth-only (bandeau info discret) ─────────────── */}
      {!requiresPassword && <FormHelp>{t(`noPasswordNote.${channel}`)}</FormHelp>}

      {/* ════════════════════════════════════════════════════════════════
       *  ACTIONS — CTA + lien retour sécurité
       * ════════════════════════════════════════════════════════════════ */}
      <FormActions
        submitLabel={t('submit')}
        pendingLabel={t('submitting')}
        isPending={isPending}
        disabled={isPending}
        fullWidth
        submitIcon={SentIcon}
        submitClassName="h-12 rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
      >
        <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-center text-sm">
          <HugeiconsIcon icon={Shield01Icon} className="size-3.5" aria-hidden="true" />
          <Link
            href="/me/security"
            className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t('backToSecurity')}
          </Link>
        </p>
      </FormActions>

      {/* ── Footnote sécurité ──────────────────────────────────────── */}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

ChangeContactForm.displayName = 'ChangeContactForm';
