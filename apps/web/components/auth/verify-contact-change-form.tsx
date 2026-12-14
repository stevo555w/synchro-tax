/**
 * Rôle : **Formulaire de vérification du code de changement de
 * contact** (étape 2 du flow contact-change, **Mode A session**).
 * Transparent (aucun fond, aucune bordure) — le layout
 * `(app)/layout.tsx` ou `(auth)/layout.tsx` rend la card et le hero.
 *
 * **Contexte** — l'utilisateur a demandé un changement de contact
 * (étape 1, `change-contact-form`). Le backend lui a envoyé un code
 * 6 chiffres au NOUVEAU contact + une notification à l'ANCIEN email
 * (lien `cancelUrl` — 24 h). Il saisit maintenant le code pour
 * confirmer le changement.
 *
 * **Mode A vs Mode B** — ce composant est utilisé **uniquement** par
 * le Mode A (session + code). Le Mode B (clic sur `{{verifyUrl}}`
 * depuis le mail, `@Public`, pas de session) utilise un flow
 * différent (`verify-contact-change-flow`) sans formulaire — il
 * auto-soumet le token dès le mount.
 *
 * **Layout — 7 blocs verticaux** (`gap-8`) :
 *
 *   1. **StepIndicator** — 2 étapes (Demande → Vérification),
 *      `currentStep="verify"`, `orientation="horizontal"`, `size="sm"`.
 *   2. **Header LEFT-ALIGNED** — eyebrow + titre + description.
 *   3. **Illustration animée** — icône canal (mail/phone) dans un
 *      cercle `bg-primary/10` + double pulsation framer-motion +
 *      badge checkmark animé (`pathLength` 0→1).
 *   4. **Bannière erreur** — animée (motion.div wrapper).
 *   5. **Bloc « code envoyé à »** — valeur masquée (`a***@guc.cm` /
 *      `+237****78`) + libellé contextualisé.
 *   6. **Input OTP** — 6 chiffres via `InputOTP` (pattern shadcn :
 *      3+3 slots séparés par `·`).
 *   7. **Row « renvoyer »** — label muted + bouton renvoyer
 *      (désactivé pendant cooldown).
 *   8. **Actions** — CTA `Vérifier` `h-12 rounded-md` + lien
 *      « Annuler et revenir » vers `/me/security/<channel>`.
 *
 * ⚠️ **Animation de la bannière d'erreur — même pattern que
 *    `login-form`** — la bannière `<FormAlert>` est wrappée dans un
 *    `<motion.div>` qui anime `height` + `marginBottom` + `opacity`
 *    + `y`. Le `marginBottom` négatif (`-2rem`) sur l'exit compense
 *    le `gap-8` du parent flex : quand l'alerte collapse à
 *    `height: 0`, elle disparaît **sans faire sauter** le reste du
 *    formulaire. Le contenu remonte progressivement au lieu de
 *    "téléporter" à la fin du fade. Aucun layout shift perceptible.
 *
 * ⚠️ **Animation illustration — `motion` complet** :
 *    - **2 anneaux de pulsation** (`scale: [1, 1.2, 1]` + `opacity:
 *      [0.4, 0, 0.4]` en boucle, décalés de 0.5 s pour un effet
 *      d'onde continue) ;
 *    - **Fade-in initial** du cercle (`scale: 0.9 → 1`, `opacity:
 *      0 → 1` en 0.4 s) ;
 *    - **Badge checkmark** : spring (`stiffness: 260, damping: 20`)
 *      avec rotation `-45° → 0°` — effet « tampon qui s'appose » ;
 *    - **Checkmark path** : `pathLength: 0 → 1` en 0.4 s, delay 1 s
 *      (le checkmark se « dessine » après l'apparition du badge).
 *
 * ⚠️ **`newValue` — affichage MASQUÉ** — on ne montre JAMAIS la
 *    valeur en clair (faille : si l'utilisateur partage son écran
 *    via screenshare, la nouvelle adresse leak). Fonction
 *    `maskContact()` :
 *      - email : `amina@example.cm` → `am***@example.cm` ;
 *      - phone : `+237655000000` → `+237****0000`.
 *
 * ⚠️ **Resend — cooldown** — le bouton « Renvoyer le code » est
 *    désactivé si `resendAvailableAt` est dans le futur. Pas de
 *    countdown visuel (le composant parent peut en ajouter un via
 *    `useCountdown`). Le flow doit stocker `resendAvailableAt` après
 *    succès de la demande ET après chaque renvoi.
 *
 * ⚠️ **Validation du code avant soumission** — InputOTP expose une
 *    string (`value` + `onChange`). Les six chiffres sont contrôlés à
 *    la soumission ; un code vide/incomplet reçoit un message traduit,
 *    des bordures d'erreur et le focus. La mutation seule désactive le
 *    CTA.
 *
 * ⚠️ **Aucune navigation** — pas de `useRouter`, pas de `router.push`.
 *    La redirection `/me/security?contact_changed=<channel>` est
 *    faite par `useVerifyContactChange().onSuccess` (côté hook).
 *    Le form remonte `{ code }` via `onSubmit`.
 *
 * ⚠️ **`channel` — prop explicite** — pour l'icône ET les clés
 *    i18n (`sentTo.email` / `sentTo.phone`). Le form ne devine PAS
 *    via la valeur (un email contient `@`, mais un phone peut être
 *    malformé — on ne parse pas).
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion`)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/common/step-indicator` (`StepIndicator`)
 *   - `@/components/form/{form-actions,form-alert,form-field}`
 *   - `@workspace/ui/components/input-otp` (`InputOTP`,
 *     `InputOTPGroup`, `InputOTPSlot`)
 *   - `@hugeicons/core-free-icons` (`Mail01Icon`,
 *     `SmartPhone01Icon`, `CheckmarkCircle02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/change-contact-flow.tsx` (Mode A)
 *   - `app/[locale]/(app)/me/security/email/verify/page.tsx` (via flow)
 *   - `app/[locale]/(app)/me/security/phone/verify/page.tsx` (via flow)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges)
 *   - `0019_channels_security` (contact_change purpose, TTL challenge)
 */

'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { CheckmarkCircle02Icon, Mail01Icon, SmartPhone01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { StepIndicator } from '@/components/common/step-indicator';
import { FormActions } from '@/components/form/form-actions';
import { Spinner } from '@/components/common/loading';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { FormField } from '@/components/form/form-field';
import { Link } from '@/i18n/navigation';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@workspace/ui/components/input-otp';
import { cn } from '@workspace/ui/lib/utils';

import type { ChangeContactChannel } from './change-contact-form';
import { isInFuture, maskContact } from '@/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<VerifyContactChangeForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le form est partagé
 *    entre les 2 pages (email + phone).
 */
export interface VerifyContactChangeFormProps {
  /**
   * Canal du changement en cours (fixé par la page).
   *
   * ⚠️ **Pilote le rendu** :
   *    - l'icône de l'illustration (`Mail01Icon` / `SmartPhone01Icon`) ;
   *    - les clés i18n (`sentTo.email` / `sentTo.phone`) ;
   *    - le lien « Annuler et revenir » vers `/me/security/<channel>`.
   */
  channel: ChangeContactChannel;

  /**
   * Nouvelle valeur en cours de vérification (email ou téléphone).
   * Affichée **masquée** (`a***@guc.cm` / `+237****78`) — pas de
   * leak sur partage d'écran.
   *
   * ⚠️ **Vient du flow** — la réponse de l'étape 1
   *    (`RequestContactChangeResponse`) ne retourne PAS la valeur en
   *    clair. Le flow doit conserver la valeur saisie par l'utilisateur
   *    (dans son propre state) et la passer ici. Sinon, afficher la
   *    valeur `newEmail` / `newPhoneE164` du state du flow.
   */
  newValue: string;

  /**
   * Date ISO 8601 à partir de laquelle le bouton « Renvoyer » est
   * réactivé. Avant cette date, le bouton est désactivé (cooldown
   * backend 60 s).
   *
   * ⚠️ **Vient de `RequestContactChangeResponse.resendAvailableAt`**
   *    (initial) et doit être MIS À JOUR après chaque renvoi réussi.
   *    Le flow doit stocker cette valeur et la propager.
   *
   * ⚠️ **`undefined` = pas de cooldown** — le bouton renvoyer est
   *    toujours actif (rare — utilisé si le backend n'impose pas de
   *    cooldown ou si le composant est utilisé hors flow standard).
   */
  resendAvailableAt?: string;

  /**
   * Callback de soumission — reçoit `{ code }`. Le flow transmet
   * directement à `useVerifyContactChange().mutate({ code })`.
   */
  onSubmit: (values: { code: string }) => void;

  /**
   * Callback de renvoi — déclenche `useRequestContactChange().mutate()`
   * une 2ᵉ fois (re-crée le challenge, renvoie le code). Optionnel —
   * si absent, le bouton « Renvoyer » n'est PAS rendu.
   */
  onResend?: () => void;

  /**
   * `true` pendant la mutation de vérification — désactive le CTA
   * et l'OTP input.
   */
  isPending?: boolean;

  /**
   * `true` pendant la mutation de renvoi — désactive le bouton
   * « Renvoyer » et affiche un état pending (`renvoi…`).
   */
  isResendPending?: boolean;

  /**
   * Message d'erreur backend. Cas typiques :
   *    - `auth.challenge_invalid` (400) → « Code invalide ou expiré. » ;
   *    - `auth.challenge_attempts_exceeded` (400) → « Trop de
   *      tentatives, refaites une demande. » ;
   *    - `auth.resend_too_early` (429, sur `onResend`) → « Patientez
   *      avant de renvoyer. » (normalement impossible car bouton
   *      disabled pendant cooldown — bug de calcul d'expiry).
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail de la compensation du `gap-8`.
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
 * Formulaire de vérification du code — étape 2 (Mode A session).
 *
 * @example Page email verify
 *   ```tsx
 *   <VerifyContactChangeForm
 *     channel="email"
 *     newValue={pendingChange.newEmail}
 *     resendAvailableAt={challenge.resendAvailableAt}
 *     onSubmit={({ code }) => verify.mutate({ code })}
 *     onResend={() => request.mutate({ channel: 'email', newEmail, currentPassword })}
 *     isPending={verify.isPending}
 *     isResendPending={request.isPending}
 *     error={error}
 *   />
 *   ```
 */
export function VerifyContactChangeForm({
  channel,
  newValue,
  resendAvailableAt,
  onSubmit,
  onResend,
  isPending = false,
  isResendPending = false,
  error,
  onDismiss,
  className,
}: VerifyContactChangeFormProps) {
  const t = useTranslations('auth.changeContact.verify');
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
  //    animée. Prêt à accueillir d'autres variantes (info, success)
  //    si le flow en ajoute (ex. « trop de tentatives » serait une
  //    variante warning légitime).
  const activeAlert = errorMessage
    ? { key: 'error' as const, alert: errorMessage, variant: 'error' as const, onDismiss }
    : null;

  // ── State OTP ──────────────────────────────────────────────────────
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const isResendCooldown = isInFuture(resendAvailableAt);

  // ── Handlers ───────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending) return;
    if (code.length !== 6) {
      setCodeError(
        code.length === 0
          ? errorsT('verificationCodeRequired')
          : errorsT('invalidVerificationCode'),
      );
      e.currentTarget.querySelector<HTMLInputElement>('#verify-contact-code')?.focus();
      return;
    }
    setCodeError(null);
    onSubmit({ code });
  };

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-8', className)} noValidate>
      {/* ════════════════════════════════════════════════════════════════
       *  STEP INDICATOR — 2 étapes, on est sur "verify"
       * ════════════════════════════════════════════════════════════════ */}
      <StepIndicator
        steps={[
          { id: 'request', label: t('steps.request') },
          { id: 'verify', label: t('steps.verify') },
        ]}
        currentStep="verify"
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
       *  ILLUSTRATION ANIMÉE — icône canal + pulse + checkmark badge
       * ════════════════════════════════════════════════════════════════ */}
      <VerificationIllustration channel={channel} />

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
       *  CODE ENVOYÉ À — valeur masquée
       * ════════════════════════════════════════════════════════════════ */}
      <div className="bg-muted/40 flex items-center gap-3 rounded-lg border p-4">
        <div className="bg-background shadow-xs flex size-9 shrink-0 items-center justify-center rounded-full">
          <HugeiconsIcon
            icon={channel === 'email' ? Mail01Icon : SmartPhone01Icon}
            className="text-muted-foreground size-4"
            aria-hidden="true"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-wider">
            {t(`sentTo.${channel}`)}
          </p>
          <p className="mt-0.5 truncate text-sm font-medium">{maskContact(newValue, channel)}</p>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════
       *  INPUT OTP — 6 chiffres (3+3)
       * ════════════════════════════════════════════════════════════════ */}
      <FormField
        id="verify-contact-code"
        label={t('code.label')}
        required
        error={codeError ?? undefined}
      >
        <InputOTP
          id="verify-contact-code"
          maxLength={6}
          inputMode="numeric"
          pattern="^[0-9]*$"
          value={code}
          onChange={(value) => {
            setCode(value.replace(/[^0-9]/g, '').slice(0, 6));
            setCodeError(null);
          }}
          disabled={isPending}
          aria-invalid={!!codeError}
          containerClassName="justify-center"
        >
          <InputOTPGroup>
            <InputOTPSlot index={0} className={codeError ? 'border-destructive' : undefined} />
            <InputOTPSlot index={1} className={codeError ? 'border-destructive' : undefined} />
            <InputOTPSlot index={2} className={codeError ? 'border-destructive' : undefined} />
          </InputOTPGroup>
          <span className="text-muted-foreground mx-2 select-none" aria-hidden="true">
            ·
          </span>
          <InputOTPGroup>
            <InputOTPSlot index={3} className={codeError ? 'border-destructive' : undefined} />
            <InputOTPSlot index={4} className={codeError ? 'border-destructive' : undefined} />
            <InputOTPSlot index={5} className={codeError ? 'border-destructive' : undefined} />
          </InputOTPGroup>
        </InputOTP>
      </FormField>

      {/* ════════════════════════════════════════════════════════════════
       *  ROW RENVOYER — cooldown visuel sur le bouton
       * ════════════════════════════════════════════════════════════════ */}
      {onResend && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">{t('didntReceive')}</span>
          <button
            type="button"
            onClick={onResend}
            disabled={isResendPending || isResendCooldown || isPending}
            aria-busy={isResendPending || undefined}
            className="text-primary inline-flex items-center gap-1.5 font-medium underline-offset-4 transition-colors hover:underline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:no-underline"
          >
            {isResendPending && <Spinner size="sm" ariaLabel={t('resending')} />}
            {isResendPending ? t('resending') : t('resend')}
          </button>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
       *  ACTIONS — CTA + lien annuler
       * ════════════════════════════════════════════════════════════════ */}
      <FormActions
        submitLabel={t('submit')}
        pendingLabel={t('submitting')}
        isPending={isPending}
        disabled={isPending}
        fullWidth
        submitIcon={CheckmarkCircle02Icon}
        submitClassName="h-12 rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
      >
        <p className="text-muted-foreground text-center text-sm">
          <Link
            href={`/me/security/${channel}`}
            className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t('changeContact')}
          </Link>
        </p>
      </FormActions>

      {/* ════════════════════════════════════════════════════════════════
       *  FOOTNOTE SÉCURITÉ
       * ════════════════════════════════════════════════════════════════ */}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

VerifyContactChangeForm.displayName = 'VerifyContactChangeForm';

// ════════════════════════════════════════════════════════════════════════════
// VerificationIllustration — SVG animé (motion)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Illustration animée du processus de vérification — icône canal dans
 * un cercle + double pulsation + badge checkmark animé.
 *
 * **Séquence (framer-motion)** :
 *   1. Fade-in initial du conteneur (`scale 0.9→1`, `opacity 0→1`,
 *      durée 0.4 s) ;
 *   2. Anneau 1 : pulse `scale 1→1.2→1` en boucle (2.4 s, ease
 *      `easeInOut`) ;
 *   3. Anneau 2 : pulse `scale 1→1.35→1` avec delay 0.5 s (effet
 *      d'onde continue) ;
 *   4. Badge checkmark : spring `scale 0→1` + `rotate -45°→0°`
 *      (delay 0.6 s, stiffness 260, damping 20) ;
 *   5. Checkmark path : `pathLength 0→1` (delay 1 s, durée 0.4 s,
 *      ease `easeOut`) — le coche « se dessine ».
 *
 * ⚠️ **`aria-hidden="true"` sur tout** — c'est purement décoratif.
 *    Le message accessible est porté par le titre + le label du champ.
 *
 * @internal
 */
function VerificationIllustration({ channel }: { channel: ChangeContactChannel }) {
  const ChannelIcon = channel === 'email' ? Mail01Icon : SmartPhone01Icon;

  return (
    <div className="flex justify-center py-3" aria-hidden="true">
      <motion.div
        className="relative"
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.4, ease: 'easeOut' }}
      >
        {/* Anneau de pulsation 1 */}
        <motion.div
          className="bg-primary/10 absolute inset-0 rounded-full"
          animate={{ scale: [1, 1.2, 1], opacity: [0.4, 0, 0.4] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
        />
        {/* Anneau de pulsation 2 (décalé) */}
        <motion.div
          className="bg-primary/10 absolute inset-0 rounded-full"
          animate={{ scale: [1, 1.35, 1], opacity: [0.3, 0, 0.3] }}
          transition={{
            duration: 2.4,
            repeat: Infinity,
            ease: 'easeInOut',
            delay: 0.5,
          }}
        />

        {/* Cercle principal avec icône canal */}
        <div className="bg-primary/10 relative flex size-20 items-center justify-center rounded-full">
          <HugeiconsIcon icon={ChannelIcon} className="text-primary size-9" strokeWidth={1.75} />

          {/* Badge checkmark animé */}
          <motion.div
            className="ring-background absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full bg-emerald-500 ring-4"
            initial={{ scale: 0, rotate: -45 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ delay: 0.6, type: 'spring', stiffness: 260, damping: 20 }}
          >
            <svg
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              stroke="white"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <motion.path
                d="M4 12 L9 17 L20 6"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ delay: 1, duration: 0.4, ease: 'easeOut' }}
              />
            </svg>
          </motion.div>
        </div>
      </motion.div>
    </div>
  );
}
