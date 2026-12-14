/**
 * Rôle : **Formulaire d'enrôlement MFA (TOTP) — présentation pure**.
 * Transparent (aucun fond, aucune bordure, aucun padding externe) —
 * la page `me/security/mfa` rend la card autour (voir `page.tsx`).
 *
 * **Contexte** — l'utilisateur authentifié veut activer la MFA
 * (TOTP authenticator : Google Authenticator, 1Password, Authy…).
 * Le flow a déjà créé le facteur via `POST /v1/me/mfa/factors`
 * → le backend a retourné `{ factorId, secret, otpauthUrl,
 * qrCodeUrl? }`. L'utilisateur scanne le QR (ou copie le secret),
 * puis saisit le code à 6 chiffres généré par son authenticator
 * pour confirmer le facteur.
 *
 * **Layout — 5 blocs verticaux** (`gap-8` entre eux) :
 *
 *   1. **Header LEFT-ALIGNED** — eyebrow uppercase + titre `text-3xl`
 *      + description (« Scannez le QR avec votre authenticator »).
 *   2. **QR Code** — 220×220 px, `mode="svg"` (crisp sur écran
 *      hi-DPI), `level="M"` (15 % tolérance). Fallback sur
 *      `otpauthUrl` rendu par `<QrCode>` si `qrCodeUrl` absent.
 *   3. **Secret manuel** — `<code>` monospace avec bouton copier
 *      (`<CopyButton>`) pour les utilisateurs qui ne peuvent pas
 *      scanner (app desktop, téléphone séparé).
 *   4. **Input OTP** — 6 slots `h-12 w-12 rounded-md`
 *      (décision design `rounded-md` uniformisé), `border-border`,
 *      `text-lg font-semibold`, gap-2.
 *   5. **Actions** — CTA `Vérifier le code` `h-12 rounded-md` +
 *      lien « Annuler » (retour `/me/security`).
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
 * ⚠️ **`otpauthUrl` — sensible** — la valeur contient le SECRET
 *    partagé (base32). Elle est transmise au `<QrCode>` pour
 *    génération locale (jamais loguée, jamais stockée). Si le
 *    backend fournit déjà `qrCodeUrl` (data URL pré-rendue),
 *    l'utiliser EN PRIORITÉ — évite l'exposition du secret brut
 *    côté client.
 *
 * ⚠️ **`secret` — affichage manuel** — base32 (ex. `JBSWY3DPEHPK3PXP`).
 *    Typiquement le secret extrait de `otpauthUrl` côté backend pour
 *    éviter le parsing côté client. Affiché en `<code>` monospace
 *    avec un bouton copier — pour les users sans caméra.
 *
 * ⚠️ **Validation à la soumission** — le code TOTP de six chiffres
 *    est requis. Une valeur vide ou incomplète produit une erreur
 *    traduite sous les cases et place le focus sur le code ; le CTA
 *    reste activable hors mutation.
 *
 * ⚠️ **PAS de bouton « Renvoyer »** — le code TOTP se régénère toutes
 *    les 30 s côté authenticator. Un « renvoyer » n'aurait aucun sens
 *    (contrairement à l'OTP email/SMS des flows register/verify).
 *
 * ⚠️ **Design `rounded-md`** — OTP slots et CTA sont `rounded-md`
 *    (pas `rounded-full` ni `rounded-xl`). Cohérent avec
 *    `verify-form.tsx` et `mfa-challenge-form.tsx`.
 *
 * ⚠️ **Pas de navigation** — aucune `useRouter`, aucun `router.push`.
 *    La redirection finale (après `onSubmit` réussi → `/me/security`)
 *    est gérée par le flow.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/common/qr-code` (`QrCode`)
 *   - `@/components/common/copy-button` (`CopyButton`)
 *   - `@/components/form/{form-actions,form-alert}`
 *   - `@workspace/ui/components/input-otp` (`InputOTP`,
 *     `InputOTPGroup`, `InputOTPSlot`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `SmartPhone01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/mfa-enroll-flow.tsx`
 *   - `app/[locale]/(app)/me/security/mfa/page.tsx` (via flow)
 *
 * Migrations d'origine :
 *   - `0002_identity` (`mfa_factors` — TOTP kind)
 *   - `0019_channels_security` (`recovery_codes` — one-time display)
 */

'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { CheckmarkCircle02Icon, SmartPhone01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { CopyButton } from '@/components/common/copy-button';
import { QrCode } from '@/components/common/qr-code';
import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { Link } from '@/i18n/navigation';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@workspace/ui/components/input-otp';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Valeurs remontées par `onSubmit` au flow.
 *
 * ⚠️ **`factorId` — PAS dans les valeurs** — il est géré par le flow
 *    (reçu du enroll mutation, jamais exposé au form). Le form ne
 *    remonte QUE le code saisi.
 */
export interface MfaEnrollFormValues {
  /**
   * Code TOTP à 6 chiffres — généré par l'application authenticator
   * de l'utilisateur (Google Authenticator, 1Password, Authy…).
   */
  code: string;
}

/**
 * Props du `<MfaEnrollForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut**.
 */
export interface MfaEnrollFormProps {
  /**
   * URL `otpauth://` complète — contient le SECRET partagé (base32).
   * Utilisée pour générer le QR côté client SI `qrCodeUrl` absent.
   *
   * ⚠️ **Sensible** — ne jamais logger, ne jamais transmettre à un
   *    tiers. Le composant la passe DIRECTEMENT à `<QrCode>`
   *    (génération locale, pas d'appel réseau).
   */
  otpauthUrl: string;

  /**
   * Secret base32 brut (ex. `JBSWY3DPEHPK3PXP`) — affiché en
   * `<code>` monospace avec bouton copier. Pour les utilisateurs
   * sans caméra ou qui préfèrent la saisie manuelle.
   *
   * ⚠️ **Optionnel** — si absent, la section « saisie manuelle »
   *    est masquée.
   */
  secret?: string;

  /**
   * Callback de soumission — reçoit `{ code }`. Le flow ajoute
   * `factorId` (du enroll response) et transmet à
   * `useMfaConfirm.mutate()`.
   */
  onSubmit: (values: MfaEnrollFormValues) => void;

  /**
   * `true` pendant la mutation (`useMfaConfirm.isPending`) —
   * désactive OTP et CTA. Le bouton affiche un spinner.
   */
  isPending?: boolean;

  /**
   * Message d'erreur backend (clé i18n `auth.errors.*` OU message
   * brut). `null` = pas d'erreur, la bannière est masquée.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail de la compensation du `gap-8`.
   *
   * ⚠️ **Cas typiques relayés par le flow** :
   *      - `mfa.invalid_code` — code TOTP faux (retry possible,
   *        l'utilisateur attend 30 s que son authenticator génère
   *        le prochain) ;
   *      - `mfa.factor_not_found` — le `factorId` a expiré
   *        (rare — le flow devrait reset l'enrôlement) ;
   *      - `mfa.already_confirmed` — race entre 2 onglets ou
   *        backend en avance ;
   *      - `5xx` / network — « Service indisponible, réessayez ».
   */
  error?: FormAlertValue;

  /** Callback qui efface l'erreur affichée. */
  onDismiss?: () => void;

  /**
   * Classe CSS additionnelle sur le `<form>`.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Nombre de chiffres du code TOTP — 6 (RFC 6238, standard universel
 * Google Authenticator / Authy / 1Password).
 */
const OTP_LENGTH = 6;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire d'enrôlement TOTP — QR + secret manuel + OTP.
 *
 * @example Utilisation dans le flow
 *   ```tsx
 *   <MfaEnrollForm
 *     otpauthUrl={enrollData.otpauthUrl}
 *     secret={enrollData.secret}
 *     onSubmit={({ code }) => confirm.mutate({ factorId: enrollData.id, code })}
 *     isPending={confirm.isPending}
 *     error={error}
 *   />
 *   ```
 */
export function MfaEnrollForm({
  otpauthUrl,
  secret,
  onSubmit,
  isPending = false,
  error,
  onDismiss,
  className,
}: MfaEnrollFormProps) {
  const t = useTranslations('auth.mfaEnroll');
  const errorsT = useTranslations('auth.errors');

  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  // ── Objet `activeAlert` unifié — pilote l'AnimatePresence ────────
  //
  // ⚠️ **Pattern identique à `login-form.tsx`** — un seul objet
  //    `{ key, alert, variant, onDismiss }` alimente la bannière
  //    animée. Prêt à accueillir d'autres variantes (info, success)
  //    si le flow en ajoute (ex. après confirmation réussie, un
  //    message informatif « codes de secours générés »).
  const activeAlert = error
    ? { key: 'error' as const, alert: error, variant: 'error' as const, onDismiss }
    : null;

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending) return;
    if (code.length !== OTP_LENGTH) {
      setCodeError(
        code.length === 0
          ? errorsT('verificationCodeRequired')
          : errorsT('invalidVerificationCode'),
      );
      e.currentTarget.querySelector<HTMLInputElement>('#mfa-enroll-code')?.focus();
      return;
    }
    setCodeError(null);
    onSubmit({ code });
  };

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-8', className)} noValidate>
      {/* ══════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED
       * ══════════════════════════════════════════════════════════════ */}
      <header className="space-y-3 text-left">
        <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
          {t('eyebrow')}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground max-w-sm text-sm">{t('description')}</p>
      </header>

      {/* ══════════════════════════════════════════════════════════════
       *  BANNIÈRE ERREUR ANIMÉE — même pattern que login-form
       *
       *  ⚠️ `height: 0 → 'auto'` + `marginBottom: 0 → -2rem` (exit) —
       *     le `-2rem` compense le `gap-8` du parent flex. Sans ça,
       *     le form sauterait de 32 px vers le haut à la fin du fade.
       * ══════════════════════════════════════════════════════════════ */}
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

      {/* ══════════════════════════════════════════════════════════════
       *  QR CODE — SVG crisp, priorité à qrCodeUrl si présent
       * ══════════════════════════════════════════════════════════════ */}
      <div className="flex justify-center">
        <QrCode value={otpauthUrl} size={220} level="M" mode="svg" aria-label={t('qrAlt')} />
      </div>

      {/* ══════════════════════════════════════════════════════════════
       *  SAISIE MANUELLE — secret base32 + copier
       * ══════════════════════════════════════════════════════════════ */}
      {secret && (
        <div className="space-y-2">
          <p className="text-muted-foreground text-xs">{t('manualEntryHint')}</p>
          <div className="border-border bg-muted/30 flex items-center gap-2 rounded-md border px-3 py-2">
            <HugeiconsIcon
              icon={SmartPhone01Icon}
              className="text-muted-foreground size-4 shrink-0"
              aria-hidden="true"
            />
            <code className="flex-1 truncate font-mono text-sm">{secret}</code>
            <CopyButton value={secret} variant="ghost" size="icon-xs" />
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════
       *  INPUT OTP — 6 slots `rounded-md`
       * ══════════════════════════════════════════════════════════════ */}
      <div className="space-y-3">
        <label htmlFor="mfa-enroll-code" className="text-sm font-medium">
          {t('codeLabel')}
        </label>
        <InputOTP
          id="mfa-enroll-code"
          maxLength={OTP_LENGTH}
          inputMode="numeric"
          pattern="^[0-9]*$"
          value={code}
          onChange={(value) => {
            setCode(value.replace(/[^0-9]/g, '').slice(0, OTP_LENGTH));
            setCodeError(null);
          }}
          disabled={isPending}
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

      {/* ══════════════════════════════════════════════════════════════
       *  ACTIONS — CTA rounded-md + lien annuler
       * ══════════════════════════════════════════════════════════════ */}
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
            href="/me/security"
            className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t('cancel')}
          </Link>
        </p>
      </FormActions>

      {/* ══════════════════════════════════════════════════════════════
       *  FOOTNOTE SÉCURITÉ
       * ══════════════════════════════════════════════════════════════ */}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

MfaEnrollForm.displayName = 'MfaEnrollForm';
