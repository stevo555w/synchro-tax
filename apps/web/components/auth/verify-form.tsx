/**
 * Rôle : **Formulaire de vérification de contact — présentation pure**.
 * Transparent (aucun fond, aucune bordure, aucun padding externe) — le
 * layout `(auth)/layout.tsx` rend la card et le hero.
 *
 * **Contexte** — l'utilisateur vient de s'inscrire
 * (`useRegister` → `/verify?email=...&phone=...&org=...`) et
 * doit saisir le code OTP à 6 chiffres pour activer son compte. Le
 * backend a créé **un `verification_challenge` par contact
 * disponible** (un sur l'email, un sur le téléphone) — l'utilisateur
 * peut utiliser N'IMPORTE LEQUEL pour activer son compte.
 *
 * **Détection dual-channel — switch dynamique** :
 *
 *   - **Email + Téléphone fournis** (`email && phoneE164`) → switch
 *     `role="tablist"` visible avec 2 options « E-mail » / « Téléphone ».
 *     L'utilisateur choisit quel code il utilise (celui reçu par email
 *     OU celui reçu par SMS).
 *   - **Email uniquement** → pas de switch, contact fixe sur l'email.
 *   - **Téléphone uniquement** → pas de switch, contact fixe sur le
 *     téléphone.
 *   - **Aucun des deux** → le flow affiche un `<EmptyState title="Lien
 *     invalide">` AVANT de rendre ce form (voir `verify-flow.tsx`).
 *
 * **Layout — 7 blocs verticaux** (`gap-8` entre eux) :
 *
 *   1. **Header LEFT-ALIGNED** (brandé si `organization`) — eyebrow
 *      uppercase + titre `text-3xl` + description dynamique
 *      (« Un code a été envoyé à {contact} »).
 *   2. **Bannière erreur** — animée (motion.div wrapper).
 *   3. **Switch canal** (si 2 contacts présents) — pill `rounded-md`
 *      `bg-muted` avec indicateur coulissant framer-motion.
 *   4. **Row timer + renvoyer** — countdown `MM:SS` de
 *      `challengeExpiresAt` (gauche), bouton « Renvoyer » à droite
 *      (cooldown 60s piloté par `resendAvailableAt`).
 *   5. **Input OTP** — 6 slots `h-12 w-12 rounded-md` (décision
 *      design `rounded-md` uniformisé), gap-2.
 *   6. **Aide code non reçu** — `<details>` repliable avec
 *      vérifications du contact, dossiers email ou réception SMS,
 *      délai de renvoi, confidentialité et liens pour modifier le
 *      contact ou joindre l'assistance.
 *   7. **Actions** — CTA `Vérifier` `h-12 rounded-md` + lien
 *      « Retour à l'inscription ». **Si expiré** → bouton pleine
 *      largeur « Recommencer l'inscription » (link vers
 *      `/register/<slug>` ou `/register`).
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
 *    Sans cette compensation, à la fin de l'exit, le `<div>` du
 *    `<motion.div>` laisserait un trou de `2rem` (le `gap`) — le
 *    formulaire sauterait de 32 px vers le haut.
 *
 * ⚠️ **Countdown + Renvoyer — V1.1** :
 *
 *   - **Timer (gauche)** — compte à rebours `MM:SS` de
 *     `challengeExpiresAt`. Gris normal, `text-destructive` quand
 *     expiré, `text-amber-600` quand < 30s. `aria-live="polite"`.
 *   - **Bouton Renvoyer (droite)** — visible SEULEMENT si la prop
 *     `onResend` est fournie (le flow PASSE TOUJOURS ce callback).
 *     Cooldown 60s piloté par `resendAvailableAt`. Spinner pendant
 *     `isResending`. Le backend crée un NOUVEAU `verification_challenge`
 *     et renvoie un code frais par email/SMS.
 *   - **État "expiré" — UI dédiée** — quand `challengeExpiresAt` est
 *     dépassé : switch canal disabled, input OTP disabled, timer en
 *     `text-destructive`, CTA `Vérifier` remplacé par un **bouton
 *     pleine largeur "Recommencer l'inscription"** (link vers
 *     `registerHref` = `/register/<slug>` ou `/register`). Un form
 *     disabled sans CTA alternatif serait une impasse UX.
 *
 * ⚠️ **Base UI Button — `render` prop** — le CTA « Recommencer
 *    l'inscription » utilise `render={<Link href={…}>{label}</Link>}`
 *    au lieu de `<Button><Link></Link></Button>` (HTML invalide :
 *    anchor dans button). Base UI n'a pas `asChild` (c'est Radix/
 *    shadcn). Avec `render`, le `<Link>` devient l'élément rendu et
 *    le `Button` lui applique son style + comportement.
 *
 * ⚠️ **Design — `rounded-md` uniformisé** — décision design : TOUS
 *    les éléments interactifs (OTP slots, CTA, bouton Renvoyer,
 *    bouton Recommencer) sont `rounded-md` (8px). Plus de
 *    `rounded-full` ni `rounded-xl` sur ces contrôles. Cohérent avec
 *    `mfa-challenge-form.tsx` et `verify-reset-code-form.tsx`.
 *
 *    ⚠️ **Le switch pill** reste `rounded-md` — cohérent avec la
 *       décision globale de ce module (plus de `rounded-full` sur
 *       les onglets).
 *
 * ⚠️ **Détection automatique du canal** — `bothChannels = Boolean(email
 *    && phoneE164)`. Le switch n'apparaît QUE si les 2 props sont
 *    fournies. Pas de state `bothChannels` à gérer — dérivé des props.
 *
 * ⚠️ **`organization` — `PublicOrganizationLookup`** — si fourni :
 *      - logo + displayName dans le header brandé ;
 *      - liens « Retour à l'inscription » et « Recommencer
 *        l'inscription » pointent vers `/register/<slug>` (contexte
 *        org préservé).
 *
 * ⚠️ **`formatTimeSeconds` — helper externe** — importé de
 *    `@/lib/format/date`. Retourne `MM:SS` (padding 2 chiffres).
 *    Voir `mfa-challenge-form.tsx` pour l'implémentation de référence.
 *
 * ⚠️ **InputOTP accessible** — chaque slot est focusable
 *    individuellement, la navigation entre slots se fait via Tab.
 *    Le groupe `InputOTPGroup` porte `aria-label="Code de vérification"`.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/form/{form-actions,form-alert}`
 *   - `@/hooks/use-countdown` (`useCountdown` — timer 1Hz)
 *   - `@/lib/auth/challenge` (`clearChallengeSession`)
 *   - `@/lib/format/date` (`formatTimeSeconds` — MM:SS)
 *   - `@workspace/ui/components/{button,input-otp}`
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `Mail01Icon`, `SmartPhone01Icon`, `Timer02Icon`,
 *     `RefreshIcon`, `Loading03Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/auth/organization-auth-logo` (logo distant + icône de repli)
 *
 * Utilisé par :
 *   - `features/auth/flows/verify-flow.tsx`
 *   - `app/[locale]/(auth)/verify/page.tsx` (via flow)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, verification_challenges, contact_channel)
 *   - `0024_organization_marketplace` (org context via `orgSlug`)
 */

'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import {
  CheckmarkCircle02Icon,
  Loading03Icon,
  Mail01Icon,
  RefreshIcon,
  SmartPhone01Icon,
  Timer02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { PublicOrganizationLookup } from '@workspace/contracts';

import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { useCountdown } from '@/hooks/use-countdown';
import { Link } from '@/i18n/navigation';
import { OrganizationAuthLogo } from '@/components/auth/organization-auth-logo';
import { clearChallengeSession } from '@/lib/auth/challenge';
import { formatTimeSeconds } from '@/lib/format/date';
import { Button } from '@workspace/ui/components/button';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@workspace/ui/components/input-otp';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Canal de vérification choisi par l'utilisateur.
 *
 *   - `'email'` — l'utilisateur utilise le code reçu par email (le
 *     backend a créé un `verification_challenge` sur l'email) ;
 *   - `'phone'` — l'utilisateur utilise le code reçu par SMS (le
 *     backend a créé un `verification_challenge` sur le téléphone).
 *
 * ⚠️ **Choice UX, pas contrainte** — les deux challenges sont
 *    indépendants et valides. L'utilisateur choisit celui qui l'a
 *    reçu le plus rapidement (SMS = instantané, email = variable).
 */
export type VerifyChannel = 'email' | 'phone';

/**
 * Valeurs remontées par `onSubmit` au flow.
 *
 * ⚠️ **`channel` — contexte pour le flow** — le flow traduit vers
 *    le body `VerifyRequest` (XOR `email` OU `phoneE164`,
 *    jamais les deux — Zod backend `refine`).
 */
export interface VerifyFormValues {
  /**
   * Canal choisi par l'utilisateur — `'email'` → code reçu par email,
   * `'phone'` → code reçu par SMS.
   */
  channel: VerifyChannel;

  /**
   * Code OTP à 6 chiffres saisi par l'utilisateur. Aligné backend
   * `VerifySchema.code` (`z.string().length(6)`).
   */
  code: string;
}

/**
 * Props du `<VerifyForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le composant est
 *    monté par le flow à partir de valeurs de session storage ou
 *    d'URL. Chaque prop doit être auto-documentée.
 */
export interface VerifyFormProps {
  /**
   * Email du compte — depuis la session storage ou l'URL.
   * Si absent → canal email non disponible (pas dans le switch,
   * fallback sur `'phone'` si fourni).
   */
  email?: string;

  /**
   * Téléphone E.164 du compte — depuis la session storage ou l'URL.
   * Si absent → canal phone non disponible (pas dans le switch).
   *
   * ⚠️ **Format E.164 complet** — `+237655000000`. Le backend rejette
   *    400 si invalide (Zod `AUTH_PHONE_E164_REGEX`).
   */
  phoneE164?: string;

  /**
   * Organisation cible — `PublicOrganizationLookup` chargée par la
   * page Server Component si `?org=` présent.
   *
   * Effets :
   *   - logo + displayName dans le header brandé ;
   *   - liens « Retour à l'inscription » et « Recommencer
   *     l'inscription » pointent vers `/register/<slug>`.
   */
  organization?: PublicOrganizationLookup;

  /**
   * Callback de soumission — reçoit `{ channel, code }`. Le flow
   * traduit en body XOR pour le backend (`VerifyRequest`).
   */
  onSubmit: (values: VerifyFormValues) => void;

  /**
   * Callback "Renvoyer" — déclenche
   * `useVerifyResend.mutate()`. Le flow PASSE TOUJOURS ce
   * callback (endpoint `POST /v1/auth/verify/resend`).
   */
  onResend?: () => void;

  /**
   * `true` pendant la mutation de vérification
   * (`useVerify.isPending`) — désactive switch, OTP et CTA.
   * Le CTA affiche un spinner.
   */
  isPending?: boolean;

  /**
   * `true` pendant la mutation de renvoi
   * (`useVerifyResend.isPending`) — affiche un spinner inline
   * dans le bouton Renvoyer.
   */
  isResending?: boolean;

  /**
   * ISO 8601 — date d'expiration du `verification_challenge`.
   *
   * Effets :
   *   - `undefined` → pas de timer affiché, pas de disabled sur
   *     expiration (fallback URL legacy) ;
   *   - fournie + dépassée → switch disabled, OTP disabled, timer
   *     en `text-destructive`, CTA remplacé par « Recommencer
   *     l'inscription ».
   */
  challengeExpiresAt?: string;

  /**
   * ISO 8601 — timestamp avant lequel un renvoi est refusé
   * (cooldown 60s). `undefined` → bouton Renvoyer immédiatement
   * actif si `onResend` fourni.
   */
  resendAvailableAt?: string;

  /**
   * Message d'erreur backend (clé i18n `auth.errors.*` OU message
   * brut). `null` / `undefined` → pas d'erreur, la bannière est
   * masquée.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail de la compensation du `gap-8`.
   */
  error?: FormAlertValue;

  /** Callback qui efface l'erreur affichée. */
  onDismiss?: () => void;

  /**
   * `true` si l'utilisateur arrive depuis `/login` (cas
   * `pending_verification`). Adapte le header :
   *   - `eyebrow` : `'Activation requise'` (au lieu de `'Vérification'`) ;
   *   - `title` : `'Activez votre compte'` (au lieu de `'Vérifiez votre compte'`).
   *
   * ⚠️ **Aucun impact sur la logique** — seule la présentation
   *    change. Le formulaire, la validation, le submit et les
   *    erreurs restent identiques.
   *
   * ⚠️ **Défaut `false`** — la majorité des cas (post-register)
   *    utilise le ton neutre « Vérifiez votre compte ».
   */
  fromLogin?: boolean;

  /** `true` si le code vient d'être mis en file et n'a pas encore été envoyé. */
  deliveryQueued?: boolean;
  /** `true` si la livraison a échoué et qu'un nouvel envoi est nécessaire. */
  deliveryFailed?: boolean;

  /**
   * `true` lorsque la vérification de contact fait partie d'une demande
   * de réinitialisation de mot de passe. Le lien d'aide « Modifier le
   * contact » renvoie alors vers `/password/forgot` plutôt que vers
   * l'inscription.
   */
  returnToPasswordReset?: boolean;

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
 * ⚠️ **Ordre fixe** — l'utilisateur voit « E-mail | Téléphone » dans
 *    cet ordre à chaque rendu. Un tri dynamique casserait la mémoire
 *    musculaire.
 */
const CHANNEL_OPTIONS: Array<{
  value: VerifyChannel;
  icon: typeof Mail01Icon;
}> = [
  { value: 'email', icon: Mail01Icon },
  { value: 'phone', icon: SmartPhone01Icon },
];

/**
 * Nombre de chiffres du code OTP — 6 (aligné `VerifySchema.code`
 * backend, `z.string().length(6)`).
 */
const OTP_LENGTH = 6;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire de vérification OTP — switch canal conditionnel (si 2
 * contacts présents) + countdown + renvoyer + état expiré.
 *
 * @example Standard (un seul contact)
 *   ```tsx
 *   <VerifyForm
 *     email="amina@example.cm"
 *     onSubmit={({ code }) => verify.mutate({ email, code })}
 *     onResend={() => resend.mutate({ email })}
 *     isPending={verify.isPending}
 *     isResending={resend.isPending}
 *     challengeExpiresAt={expiresAt}
 *     resendAvailableAt={resendAvailableAt}
 *     error={error}
 *   />
 *   ```
 *
 * @example Dual-channel (switch visible)
 *   ```tsx
 *   <VerifyForm
 *     email="amina@example.cm"
 *     phoneE164="+237655000000"
 *     onSubmit={({ channel, code }) => verify.mutate(
 *       channel === 'email'
 *         ? { email, code }
 *         : { phoneE164, code }
 *     )}
 *     onResend={handleResend}
 *     isPending={verify.isPending}
 *     isResending={resend.isPending}
 *     challengeExpiresAt={expiresAt}
 *     resendAvailableAt={resendAvailableAt}
 *     error={error}
 *   />
 *   ```
 */
export function VerifyForm({
  email,
  phoneE164,
  organization,
  onSubmit,
  onResend,
  isPending = false,
  isResending = false,
  challengeExpiresAt,
  resendAvailableAt,
  error,
  onDismiss,
  fromLogin = false,
  deliveryQueued = false,
  deliveryFailed = false,
  returnToPasswordReset = false,
  className,
}: VerifyFormProps) {
  const t = useTranslations('auth.verify');
  const errorsT = useTranslations('auth.errors');

  /**
   * Eyebrow + title contextuels — adaptés si l'utilisateur vient
   * de `/login` (compte existant non activé) vs `/register` (nouveau
   * compte à vérifier).
   *
   * ⚠️ **Fallback via `t.has()`** — si les clés `eyebrowFromLogin` /
   *    `titleFromLogin` sont absentes du catalogue (i18n non migré),
   *    on retombe sur `eyebrow` / `title`. Défense en profondeur.
   */
  const headerEyebrow = fromLogin
    ? t.has('eyebrowFromLogin')
      ? t('eyebrowFromLogin')
      : t('eyebrow')
    : t('eyebrow');

  const headerTitle = fromLogin
    ? t.has('titleFromLogin')
      ? t('titleFromLogin')
      : t('title')
    : t('title');

  // ── Canal initial — email si présent, sinon phone, sinon email ────
  const initialChannel: VerifyChannel = email ? 'email' : phoneE164 ? 'phone' : 'email';

  const [channel, setChannel] = useState<VerifyChannel>(initialChannel);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  // ── Résolution du message d'erreur (clé i18n ou message brut) ─────
  const errorMessage =
    typeof error === 'string' && errorsT.has(error as Parameters<typeof errorsT>[0])
      ? errorsT(error as Parameters<typeof errorsT>[0])
      : error;

  // ── Objet `activeAlert` unifié — pilote l'AnimatePresence ────────
  //
  // ⚠️ **Pattern identique à `login-form.tsx`** — un seul objet
  //    `{ key, alert, variant, onDismiss }` alimente la bannière
  //    animée. Prêt à accueillir d'autres variantes (info, warning)
  //    si le flow en ajoute (ex. « trop de tentatives » → warning).
  const activeAlert = errorMessage
    ? { key: 'error' as const, alert: errorMessage, variant: 'error' as const, onDismiss }
    : null;

  // ── Détection dual-channel ────────────────────────────────────────
  const bothChannels = Boolean(email && phoneE164);

  // ── Timer d'expiration du challenge (1 tick/s) ────────────────────
  //
  // ⚠️ **`useCountdown` s'arrête à 0** — pas de re-render après
  //    expiration. Le hook est SSR-safe (calcul initial déterministe).
  const remainingSeconds = useCountdown({ targetIso: challengeExpiresAt });
  const isExpired = Boolean(challengeExpiresAt) && remainingSeconds === 0;
  const isUrgent = !isExpired && remainingSeconds > 0 && remainingSeconds <= 30;

  // ── Cooldown du bouton Renvoyer (1 tick/s) ────────────────────────
  const resendCooldown = useCountdown({ targetIso: resendAvailableAt });
  const canResend = Boolean(onResend) && !isPending && !isResending && resendCooldown === 0;

  // ── Soumission ────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending || isExpired) return;
    if (code.length !== OTP_LENGTH) {
      setCodeError(
        code.length === 0
          ? errorsT('verificationCodeRequired')
          : errorsT('invalidVerificationCode'),
      );
      e.currentTarget.querySelector<HTMLInputElement>('#verify-code')?.focus();
      return;
    }
    setCodeError(null);
    onSubmit({ channel, code });
  };

  // ── Lien retour / recommencer (org-scoped ou générique) ───────────
  const registerHref = organization
    ? (`/register/${organization.slug}` as const)
    : ('/register' as const);
  const changeContactHref = returnToPasswordReset ? '/password/forgot' : registerHref;

  // ── Contact actif (description dynamique du header) ───────────────
  const activeContact = channel === 'email' ? email : phoneE164;

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-8', className)} noValidate>
      {/* ════════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED (brandé ou générique)
       * ════════════════════════════════════════════════════════════════ */}
      <header className="space-y-3 text-left">
        {organization ? <OrganizationAuthLogo src={organization.logoUrl} /> : null}
        <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
          {headerEyebrow}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{headerTitle}</h1>
        <p className="text-muted-foreground max-w-sm text-sm">
          {deliveryFailed
            ? t('deliveryFailed')
            : deliveryQueued && activeContact
              ? channel === 'email'
                ? t('deliveryQueuedEmail', { email: activeContact })
                : t('deliveryQueuedPhone', { phone: activeContact })
              : activeContact
                ? channel === 'email'
                  ? t('descriptionEmail', { email: activeContact })
                  : t('descriptionPhone', { phone: activeContact })
                : t('description')}
        </p>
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
       *  SWITCH CANAL — UNIQUEMENT si les 2 contacts sont présents
       * ════════════════════════════════════════════════════════════════ */}
      {bothChannels && (
        <ChannelSwitch value={channel} onChange={setChannel} disabled={isPending || isExpired} />
      )}

      {/* ════════════════════════════════════════════════════════════════
       *  INPUT OTP + COUNTDOWN + RESEND
       * ════════════════════════════════════════════════════════════════ */}
      <div className="space-y-3">
        {/* ── Row : timer (gauche) + resend (droite, si fourni) ────── */}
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

          {onResend && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onResend}
              disabled={!canResend}
              className="h-7 shrink-0 gap-1.5 px-2 text-xs font-medium"
            >
              {isResending ? (
                <HugeiconsIcon
                  icon={Loading03Icon}
                  className="size-3.5 motion-safe:animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <HugeiconsIcon icon={RefreshIcon} className="size-3.5" aria-hidden="true" />
              )}
              <span>
                {isResending
                  ? t('resend.sending')
                  : resendCooldown > 0
                    ? t('resend.cooldown', { seconds: resendCooldown })
                    : t('resend.button')}
              </span>
            </Button>
          )}
        </div>

        {/* ── Label ─────────────────────────────────────────────────── */}
        <label htmlFor="verify-code" className="block text-sm font-medium">
          {t('codeLabel')}
        </label>

        {/* ── Input OTP — 6 slots `rounded-md`, disabled si expiré ──── */}
        <InputOTP
          id="verify-code"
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
                  'border-border bg-background size-20 rounded-md border text-lg font-semibold transition-shadow',
                  codeError && 'border-destructive',
                  'focus:border-ring focus:ring-ring/20 focus:ring-2',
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

      <details className="border-border bg-muted/20 rounded-md border px-4 py-3 text-sm">
        <summary className="text-primary cursor-pointer font-medium">{t('help.title')}</summary>
        <div className="text-muted-foreground mt-3 space-y-3 text-xs leading-relaxed">
          <p>{t('help.intro')}</p>
          <ul className="list-disc space-y-1.5 ps-5">
            <li>{t('help.checkContact')}</li>
            {channel === 'email' ? (
              <li>{t('help.checkEmailFolders')}</li>
            ) : (
              <li>{t('help.checkPhoneReception')}</li>
            )}
            <li>{t('help.waitAndResend')}</li>
          </ul>
          <p>{t('help.privacy')}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Link
              href={changeContactHref}
              onClick={() => clearChallengeSession('verify')}
              className="text-primary font-medium underline-offset-4 hover:underline"
            >
              {t('help.editContact')}
            </Link>
            <Link
              href="/support"
              className="text-primary font-medium underline-offset-4 hover:underline"
            >
              {t('help.contactSupport')}
            </Link>
          </div>
        </div>
      </details>

      {/* ════════════════════════════════════════════════════════════════
       *  ACTIONS — 2 cas :
       *
       *    - **expiré**  → bouton pleine largeur "Recommencer
       *      l'inscription" (link vers `registerHref`) ;
       *    - **normal**  → CTA Vérifier + lien "Retour à l'inscription".
       *
       *  ⚠️ **Base UI Button — `render` prop** — `render={<Link />}`
       *     au lieu de `<Button><Link /></Button>` (HTML invalide :
       *     anchor dans button). Le Link devient l'élément rendu, le
       *     Button lui applique son style.
       * ════════════════════════════════════════════════════════════════ */}
      {isExpired ? (
        <Button
          render={<Link href={registerHref}>{t('restartButton')}</Link>}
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
          {!returnToPasswordReset && (
            <p className="text-muted-foreground text-center text-sm">
              {t('wrongContact')}{' '}
              <Link
                href={registerHref}
                className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
              >
                {t('backToRegister')}
              </Link>
            </p>
          )}
        </FormActions>
      )}

      {/* ════════════════════════════════════════════════════════════════
       *  FOOTNOTE SÉCURITÉ
       * ════════════════════════════════════════════════════════════════ */}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

VerifyForm.displayName = 'VerifyForm';

// ════════════════════════════════════════════════════════════════════════════
// ChannelSwitch — pill rounded-md animé (framer-motion)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props internes de `<ChannelSwitch>`.
 */
interface ChannelSwitchProps {
  /** Canal actuellement sélectionné (`'email'` ou `'phone'`). */
  value: VerifyChannel;
  /** Callback appelé au clic sur un bouton — reçoit le nouveau canal. */
  onChange: (next: VerifyChannel) => void;
  /** `true` = switch désactivé (mutation en cours OU challenge expiré). */
  disabled?: boolean;
}

/**
 * Switch à 2 positions (Email ⇄ Téléphone) — indicateur coulissant.
 *
 * ⚠️ **`role="tablist"` + `role="tab"` + `aria-selected`** — sémantique
 *    d'un choix A/B (pas `switch` on/off).
 *
 * ⚠️ **Pill `rounded-md`** — décision design `rounded-md` uniformisé
 *    (plus de `rounded-full`). Les 2 boutons à l'intérieur partagent
 *    le même radius que la pill.
 *
 * ⚠️ **`layoutId` framer-motion** — spring rapide (`stiffness: 400,
 *    damping: 30`). L'indicateur coulisse entre les 2 positions.
 *
 * ⚠️ **Icônes toujours visibles** — `Mail01Icon` / `SmartPhone01Icon`
 *    à gauche du label, colorées selon l'état actif. Le z-index
 *    (`relative z-10`) garantit que l'icône et le label sont
 *    AU-DESSUS de l'indicateur coulissant (`absolute inset-0`).
 */
function ChannelSwitch({ value, onChange, disabled }: ChannelSwitchProps) {
  const t = useTranslations('auth.verify');

  return (
    <div
      role="tablist"
      aria-label={t('channels.label')}
      className="bg-muted relative flex w-full rounded-md p-0.5"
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
                layoutId="verify-channel-indicator"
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
