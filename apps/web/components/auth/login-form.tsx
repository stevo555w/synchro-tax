/**
 * Rôle : **Formulaire de login — présentation pure**. Transparent
 * (aucun fond, aucune bordure, aucun padding externe) — le layout
 * `(auth)/layout.tsx` rend la card et le hero.
 *
 * **Layout — blocs verticaux** (`gap-8` entre eux) :
 *
 *   1. **Header LEFT-ALIGNED** (`text-left`, pas centré) — eyebrow
 *      uppercase + titre `text-3xl` + description. Affiche
 *      `signingInto + displayName` si `organization`, sinon
 *      `eyebrow + title + description` génériques.
 *   2. **Switch canal** (Email ⇄ Téléphone) animé `framer-motion`,
 *      suivi d'un hint localisé sur les identifiants utilisés à
 *      l'inscription.
 *   3. **Champs** — email OU téléphone (transition) + password.
 *   4. **Actions** — CTA `h-12` full-width avec icône
 *      `Login03FreeIcons` par défaut + slot children pour le lien
 *      « Créer un compte » (centré).
 *   5. **Footnote sécurité** — rappel muted.
 *
 * ⚠️ **Disparition de l'alerte** — son conteneur anime aussi sa hauteur
 *    et compense l'espacement `gap-8` pendant la sortie. Le reste du
 *    formulaire remonte progressivement au lieu de sauter à la fin du fade.
 *
 * ⚠️ **`defaultEmail` / `defaultPhoneE164` — pré-remplissage** —
 *    deux props optionnelles qui initialisent le formulaire :
 *      - si `defaultEmail` fourni (non vide) → canal `email` +
 *        champ email pré-rempli ;
 *      - sinon si `defaultPhoneE164` fourni (non vide) → canal
 *        `phone` + champ téléphone pré-rempli ;
 *      - sinon → canal `email` + champs vides (défaut).
 *
 *    **Cas d'usage** — la page `/login` reçoit `?email=...` ou
 *    `?phone=...` dans les redirects post-verify-contact
 *    (`useVerify`, `useVerifyContactLink`). Le formulaire arrive
 *    avec le bon canal et le bon contact déjà sélectionnés : plus
 *    besoin de retaper.
 *
 *    **Lazy init** — les valeurs ne sont lues qu'AU MOUNT (via
 *    `useState(() => …)`). Un changement de prop sans remount
 *    (impossible en pratique — chaque navigation remonte le flow)
 *    est ignoré. Pas d'écrasement de la saisie utilisateur.
 *
 * ⚠️ **`defaultEmail` prioritaire sur `defaultPhoneE164`** — si les
 *    deux sont fournis non vides, le canal email gagne. Design :
 *    l'email est le canal par défaut historique.
 *
 * ⚠️ **Valeurs trimmées** — les espaces superflus sont supprimés
 *    (`defaultEmail.trim()`). Une valeur vide (`''`) est traitée
 *    comme absente → pas de pré-remplissage.
 *
 * ⚠️ **Forgot-password à côté du label** — la prop `action` de
 *    `<FormField>` rend le lien sur la même ligne que le label
 *    password. PAS dans `FormActions`. Design « SaaS moderne ».
 *
 * ⚠️ **Header left-aligned** — `space-y-3 text-left` (pas
 *    `text-center`). Signature futuriste cohérente avec les cards
 *    d'entreprise (Figma, Linear, Stripe). Le logo de l'organisation
 *    (si fourni) apparaît en haut à gauche, cerclé `ring-2 ring-border`.
 *    Le logo distant est déclaré avec `width={56}` et `height={56}` :
 *    ces dimensions intrinsèques réservent son ratio, tandis que
 *    `size-14` garde sa taille visuelle à 56 px.
 *
 * ⚠️ **`FormActions fullWidth`** — le CTA est pleine largeur **à
 *    tous les breakpoints**. Le lien inscription est passé via
 *    `children` et apparaît en dessous du bouton (centré). Pas de
 *    `sm:ml-auto` qui pousserait le bouton à droite.
 *
 * ⚠️ **Icône du CTA — `Login03FreeIcons`** — `<FormActions>` affiche
 *    `Login03FreeIcons` (icône de connexion) à gauche de
 *    « Se connecter ». Pendant `isPending`, l'icône est remplacée
 *    par un spinner `Loading03Icon`.
 *
 * ⚠️ **`submitClassName`** — `h-12 rounded-md text-base font-medium
 *    shadow-sm hover:shadow-md transition-shadow` porté UNIQUEMENT
 *    par le bouton submit. Cohérent avec `h-12 rounded-md` des
 *    inputs.
 *
 * ⚠️ **PAS de MFA inline** — `useLogin` (côté flow) redirige vers
 *    `/mfa?token=` sur 401 `auth.mfa_required`. Le form n'affiche
 *    JAMAIS d'OTP.
 *
 * ⚠️ **Erreurs traduites** — `auth.invalid_credentials` est traduit
 *    selon le canal actuellement sélectionné (email ou téléphone).
 *    `auth.user_disabled` et `auth.user_locked` partagent
 *    `auth.errors.accountUnavailable`. Codes inconnus → message brut
 *    (pas de clé i18n manquante → pas de crash).
 *
 * ⚠️ **Validation locale** — une soumission incomplète affiche les
 *    erreurs traduites sous les champs concernés et place le focus sur
 *    le premier champ invalide. L'email est vérifié avec la contrainte
 *    HTML `type="email"` et le téléphone avec le guard E.164 partagé ;
 *    le mot de passe est requis mais n'est pas normalisé.
 *
 * ⚠️ **`organization` — `PublicOrganizationLookup`** — utilise
 *    `displayName`, `logoUrl`, `loginHeroText`, `countryCode`
 *    (`defaultCountry` PhoneInput). Le `theme` / `loginBackgroundUrl`
 *    sont gérés par le layout.
 *
 * ⚠️ **State contrôlé localement** — `channel`, `email`, `phoneE164`,
 *    `password` sont des `useState` internes. `onSubmit(values)`
 *    remonte les valeurs finales au flow à la soumission — pas de
 *    re-render parent à chaque frappe.
 *
 * Dépend de :
 *   - `framer-motion` (`motion`, `AnimatePresence`)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link` — locale-aware)
 *   - `@/components/form/{email,phone,password}-input`
 *   - `@/components/form/{form-field,form-actions,form-alert,form-help}`
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/core-free-icons` (`Login03FreeIcons`, `Mail01Icon`,
 *     `SmartPhone01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/auth/organization-auth-logo` (logo distant + icône de repli)
 *
 * Utilisé par :
 *   - `features/auth/flows/login-flow.tsx`
 *   - `app/[locale]/(auth)/login/page.tsx` (via flow)
 *   - `app/[locale]/(auth)/login/[slug]/page.tsx` (via flow)
 */

'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLocale, useTranslations } from 'next-intl';
import { Login03FreeIcons, Mail01Icon, SmartPhone01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { PublicOrganizationLookup } from '@workspace/contracts';

import { EmailInput } from '@/components/form/email-input';
import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { FormField } from '@/components/form/form-field';
import { FormHelp } from '@/components/form/form-help';
import { PasswordInput } from '@/components/form/password-input';
import { PhoneInput } from '@/components/form/phone-input';
import { OrganizationAuthLogo } from '@/components/auth/organization-auth-logo';
import { OrganizationAccessHelp } from '@/components/auth/organization-access-help';
import { Link } from '@/i18n/navigation';
import { setPendingLoginMethod, useLastLoginMethod } from '@/lib/auth/last-login-method';
import { ErrorCode } from '@/lib/api/errors';
import { isE164Phone } from '@/lib/format/phone';
import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Canal de connexion choisi par l'utilisateur via le switch.
 *
 *   - `'email'` — saisie d'un email (`LoginFormValues.email` rempli) ;
 *   - `'phone'` — saisie d'un téléphone E.164 (`LoginFormValues.phoneE164`
 *     rempli).
 *
 * ⚠️ **Choix EXPLICITE** — l'utilisateur bascule via le switch, on ne
 *    devine PAS le canal en cherchant `@` dans la valeur. Plus prévisible
 *    et accessible (`role="tablist"` avec `aria-selected`).
 */
export type LoginChannel = 'email' | 'phone';

type LoginField = 'email' | 'phone' | 'password';

/**
 * Valeurs remontées par `onSubmit` au flow.
 *
 * ⚠️ **`email` XOR `phoneE164`** — jamais les deux. Le flow traduit en
 *    body `LoginRequest` (`{ email, password }` OU `{ phoneE164, password }`).
 */
export interface LoginFormValues {
  /** Email — rempli si `channel === 'email'`. */
  email?: string;
  /** Téléphone E.164 — rempli si `channel === 'phone'`. */
  phoneE164?: string;
  /** Mot de passe (obligatoire, non vide). */
  password: string;
}

/**
 * Props du `<LoginForm>`.
 */
export interface LoginFormProps {
  /**
   * Organisation cible — `PublicOrganizationLookup` du backend
   * (`GET /v1/organizations/marketplace/:slug/lookup`). Si fourni :
   *   - header brandé (logo + displayName + loginHeroText) ;
   *   - lien « Créer un compte » pointe vers `/register/<slug>` ;
   *   - `defaultCountry` du `<PhoneInput>` utilise `countryCode`.
   */
  organization?: PublicOrganizationLookup;

  /** Slug conservé lorsque le lookup public de l'organisation est indisponible. */
  organizationSlug?: string;

  /**
   * Callback de soumission (déclenché par `<form onSubmit>`).
   * Le flow traduit en `useLogin().mutate()` + `orgSlug` conditionnel.
   */
  onSubmit: (values: LoginFormValues) => void;

  /**
   * Pendant la mutation — désactive le submit, l'input, le switch, et
   * affiche un spinner dans le bouton.
   */
  isPending?: boolean;

  /**
   * Message d'erreur (bannière inline au-dessus du switch) OU code
   * backend. `auth.invalid_credentials` est traduit via
   * `auth.errors.*` selon le canal actif. `null` = pas d'erreur.
   */
  error?: FormAlertValue;

  /**
   * Message de **succès** (bannière verte au-dessus du form). Provient
   * du flow (`initialNotice` — ex. retour de password-reset).
   *
   * ⚠️ **N'est rendu QUE si `error` est null** — la priorité visuelle
   *    va à l'erreur (`{errorMessage ? <FormAlert error /> : notice ? <FormAlert success /> : null}`).
   *    Un utilisateur qui arrive avec un `?reset=1` puis commet une
   *    erreur de saisie ne voit QUE l'erreur.
   */
  notice?: string | null;

  /**
   * Email initial à pré-remplir dans le champ email (canal `email`).
   *
   * ⚠️ **Vient de `?email=`** — la page `/login` le lit depuis
   *    `searchParams` (redirects post-verify-contact). Sert à éviter
   *    à l'utilisateur de retaper son email après activation.
   *
   * ⚠️ **Prioritaire sur `defaultPhoneE164`** — si les deux sont
   *    fournis non vides, le canal email est sélectionné par défaut.
   *
   * ⚠️ **Valeur trimmée** — les espaces superflus sont supprimés.
   *    Une valeur vide (`''`) est traitée comme absente (pas de
   *    pré-remplissage, canal email par défaut).
   *
   * ⚠️ **Lecture UNIQUE au mount** — via `useState(() => …)`. Un
   *    changement de prop sans remount est ignoré (protection de la
   *    saisie utilisateur).
   */
  defaultEmail?: string | null;

  /**
   * Téléphone E.164 initial à pré-remplir dans le champ téléphone
   * (canal `phone`).
   *
   * ⚠️ **Vient de `?phone=`** — la page `/login` le lit depuis
   *    `searchParams` (redirects post-verify-contact).
   *
   * ⚠️ **Ignoré si `defaultEmail` fourni** — le canal email gagne
   *    la priorité (design : email est le canal par défaut).
   *
   * ⚠️ **Format E.164** — avec le `+` initial. Le `<PhoneInput>`
   *    détecte le pays depuis le préfixe.
   *
   * ⚠️ **Valeur trimmée** — idem `defaultEmail`.
   */
  defaultPhoneE164?: string | null;

  /** Callback qui efface l'erreur affichée. */
  onDismiss?: () => void;

  /**
   * Callback « Mot de passe oublié ? ». Reçoit le contact actuellement
   * sélectionné et saisi afin que le flow puisse pré-remplir le
   * formulaire de récupération. Si absent, le lien n'est PAS rendu.
   */
  onForgotPassword?: (contact: { email?: string; phoneE164?: string }) => void;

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
 *    cet ordre à chaque rendu. Un `.sort()` ou un ordre dynamique
 *    casserait la mémoire musculaire de l'utilisateur.
 *
 * ⚠️ **Icônes hugeicons** — `Mail01Icon` (canal email) et
 *    `SmartPhone01Icon` (canal phone). Affichées à gauche du label
 *    dans chaque bouton du switch.
 */
const CHANNEL_OPTIONS = [
  { value: 'email' as const, icon: Mail01Icon },
  { value: 'phone' as const, icon: SmartPhone01Icon },
];

/**
 * Mapping code backend → clé i18n `auth.errors.*` pour les erreurs
 * de login courantes.
 *
 * ⚠️ **Codes mappés ici** — `AUTH_USER_DISABLED` et
 *    `AUTH_USER_LOCKED` partagent le même message
 *    « Ce compte est temporairement indisponible ».
 *    `AUTH_INVALID_CREDENTIALS` est résolu séparément selon le canal
 *    actif (e-mail ou téléphone).
 *
 * ⚠️ **Fallback message brut** — un code backend absent du map (backend
 *    en avance, nouvelle erreur) affiche le message backend tel quel
 *    (pas de clé i18n manquante). Voir la logique `errorMessage` dans
 *    le composant.
 */
const LOGIN_ERROR_TRANSLATION_KEYS: Record<
  string,
  'invalidCredentials' | 'accountUnavailable' | 'passwordLoginUnavailable'
> = {
  [ErrorCode.AUTH_USER_DISABLED]: 'accountUnavailable',
  [ErrorCode.AUTH_USER_LOCKED]: 'accountUnavailable',
  [ErrorCode.AUTH_PASSWORD_LOGIN_UNAVAILABLE]: 'passwordLoginUnavailable',
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire de login — switch Email/Téléphone animé + password.
 *
 * @example Login générique (pas de prefill)
 *   ```tsx
 *   <LoginForm
 *     onSubmit={(values) => login.mutate(values)}
 *     isPending={login.isPending}
 *     error={error}
 *     onForgotPassword={handleForgotPassword}
 *   />
 *   ```
 *
 * @example Prefill email (après verify-contact)
 *   ```tsx
 *   // URL: /login?email=amina@example.cm&verified=1
 *   <LoginForm
 *     defaultEmail="amina@example.cm"
 *     onSubmit={(values) => login.mutate(values)}
 *     isPending={login.isPending}
 *     error={error}
 *     notice="Votre compte a été activé. Connectez-vous pour continuer."
 *   />
 *   // → canal 'email' sélectionné, champ pré-rempli
 *   ```
 *
 * @example Prefill téléphone (après verify-contact par SMS)
 *   ```tsx
 *   // URL: /login?phone=%2B237655000000&verified=1
 *   <LoginForm
 *     defaultPhoneE164="+237655000000"
 *     onSubmit={(values) => login.mutate(values)}
 *     isPending={login.isPending}
 *     error={error}
 *   />
 *   // → canal 'phone' sélectionné, champ pré-rempli
 *   ```
 *
 * @example Login org-scoped (avec branding + prefill)
 *   ```tsx
 *   <LoginForm
 *     organization={orgLookup}
 *     defaultEmail="amina@example.cm"
 *     onSubmit={(values) => login.mutate({ ...values, orgSlug: orgLookup.slug })}
 *     isPending={login.isPending}
 *     error={error}
 *   />
 *   ```
 */
export function LoginForm({
  organization,
  organizationSlug,
  onSubmit,
  isPending = false,
  error,
  notice,
  defaultEmail,
  defaultPhoneE164,
  onDismiss,
  onForgotPassword,
  className,
}: LoginFormProps) {
  const t = useTranslations('auth.login');
  const errorsT = useTranslations('auth.errors');
  const lastLoginMethod = useLastLoginMethod();
  const locale = useLocale();

  // ── State contrôlé localement ──────────────────────────────────────
  //
  // ⚠️ **Lazy initializers** — les valeurs `defaultEmail` /
  //    `defaultPhoneE164` ne sont lues qu'AU MOUNT. Un re-render
  //    avec des props changées est IGNORÉ (protection de la saisie
  //    utilisateur). En pratique, chaque navigation remonte le
  //    `LoginFlow` donc le mount se fait bien à chaque changement
  //    d'URL.
  //
  // ⚠️ **Priorité `defaultEmail` > `defaultPhoneE164`** — si les
  //    deux sont fournis non vides, le canal email gagne (design :
  //    email est le canal par défaut).
  //
  // ⚠️ **Trim au mount** — `defaultEmail.trim()` supprime les
  //    espaces superflus (copier-coller depuis un mail). Une valeur
  //    vide (`''`) est traitée comme absente.
  const [channel, setChannel] = useState<LoginChannel>(() => {
    if (defaultEmail?.trim()) return 'email';
    if (defaultPhoneE164?.trim()) return 'phone';
    return 'email';
  });
  const [email, setEmail] = useState(() => defaultEmail?.trim() ?? '');
  const [phone, setPhone] = useState(() => defaultPhoneE164?.trim() ?? '');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LoginField, string>>>({});
  const [showSlowLoginMessage, setShowSlowLoginMessage] = useState(false);

  useEffect(() => {
    if (!isPending) return;

    const timeout = window.setTimeout(() => setShowSlowLoginMessage(true), 10_000);
    return () => window.clearTimeout(timeout);
  }, [isPending]);

  const handleChannelChange = (next: LoginChannel) => {
    if (next === channel) return;
    onDismiss?.();
    setChannel(next);
    setFieldErrors((current) => ({ password: current.password }));
  };

  // ── Résolution du message d'erreur ────────────────────────────────
  // 1. Les identifiants invalides utilisent le message du canal actif.
  // 2. Si `error` est un autre code backend connu → clé i18n `auth.errors.*`.
  // 3. Code inconnu ou message déjà traduit → affichage brut.
  const errorKey =
    typeof error === 'string'
      ? ((error === ErrorCode.AUTH_INVALID_CREDENTIALS
          ? channel === 'phone'
            ? 'invalidPhoneCredentials'
            : 'invalidEmailCredentials'
          : (LOGIN_ERROR_TRANSLATION_KEYS[error] ?? error)) as Parameters<typeof errorsT>[0])
      : null;
  const errorMessage =
    typeof error === 'string' && errorKey && errorsT.has(errorKey) ? errorsT(errorKey) : error;
  const activeAlert = errorMessage
    ? { key: 'error', alert: errorMessage, variant: 'error' as const, onDismiss }
    : notice
      ? { key: 'notice', alert: notice, variant: 'success' as const }
      : null;

  // ── Soumission ────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (isPending) return;

    const errors: Partial<Record<LoginField, string>> = {};
    if (channel === 'email') {
      const emailInput = e.currentTarget.querySelector<HTMLInputElement>('#login-email');
      if (!email.trim()) {
        errors.email = errorsT('requiredField');
      } else if (emailInput?.validity.typeMismatch) {
        errors.email = errorsT('invalidEmail');
      }
    } else if (!phone.trim()) {
      errors.phone = errorsT('requiredField');
    } else if (!isE164Phone(phone)) {
      errors.phone = errorsT('invalidPhone');
    }

    if (!password) errors.password = errorsT('requiredField');
    setFieldErrors(errors);

    const firstInvalidField: LoginField | undefined =
      channel === 'email'
        ? errors.email
          ? 'email'
          : errors.password
            ? 'password'
            : undefined
        : errors.phone
          ? 'phone'
          : errors.password
            ? 'password'
            : undefined;

    if (firstInvalidField) {
      e.currentTarget.querySelector<HTMLInputElement>(`#login-${firstInvalidField}`)?.focus();
      return;
    }

    setShowSlowLoginMessage(false);
    setPendingLoginMethod(channel);
    onSubmit(
      channel === 'email' ? { email: email.trim(), password } : { phoneE164: phone, password },
    );
  };

  // ── Lien inscription (org-scoped ou générique) ────────────────────
  const scopedSlug = organization?.slug ?? organizationSlug;
  const signUpHref = scopedSlug ? (`/register/${scopedSlug}` as const) : ('/register' as const);

  const countryName = organization
    ? locale === 'en' || locale === 'sg'
      ? organization.countryNameEn
      : organization.countryNameFr
    : undefined;

  // Localisation affichable — `''` si pas d'organisation
  const location = organization ? [organization.city, countryName].filter(Boolean).join(', ') : '';

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-8', className)} noValidate>
      {/* ════════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED (pas centré)
       * ════════════════════════════════════════════════════════════════ */}
      <header className="space-y-3 text-left">
        {organization ? (
          <>
            {/* Eyebrow au-dessus */}
            <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-widest">
              {t('signingInto')}
            </p>

            {/* Logo + colonne (nom / sous-titre) */}
            <div className="flex flex-row items-center gap-3">
              <OrganizationAuthLogo src={organization.logoUrl} />

              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="truncate text-3xl font-semibold tracking-tight">
                  {organization.displayName}
                </h1>
                {organization.loginHeroText && (
                  <p className="text-muted-foreground max-w-sm text-sm">
                    {organization.legalName} — {location}
                  </p>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-[0.2em]">
              {t('eyebrow')}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
            <p className="text-muted-foreground max-w-sm text-sm">{t('description')}</p>
          </>
        )}
      </header>

      {/* ── Bannière ALERTE (erreur OU notice) ─────────────────────────
       * ⚠️ Priorité : erreur > notice. Un utilisateur qui voit une
       *    erreur ne voit pas la notice résiduelle (`?reset=1`). */}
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

      {/* ── Switch canal ─────────────────────────────────────────────── */}
      <div className="space-y-2">
        <ChannelSwitch value={channel} onChange={handleChannelChange} disabled={isPending} />
        <FormHelp>{t('channelHint')}</FormHelp>
      </div>

      {/* ── Champs ──────────────────────────────────────────────────── */}
      <div className="space-y-5">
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
                id="login-email"
                label={t('email.label')}
                required
                variant="underline"
                error={fieldErrors.email}
                action={
                  lastLoginMethod === 'email' ? (
                    <Badge variant="secondary">{t('lastUsed')}</Badge>
                  ) : undefined
                }
              >
                <EmailInput
                  id="login-email"
                  name="email"
                  value={email}
                  onChange={(value) => {
                    setEmail(value);
                    setFieldErrors((current) => ({ ...current, email: undefined }));
                  }}
                  placeholder={t('email.placeholder')}
                  autoComplete="username"
                  disabled={isPending}
                  required
                  error={fieldErrors.email}
                />
              </FormField>
            ) : (
              <FormField
                id="login-phone"
                label={t('phone.label')}
                required
                variant="underline"
                error={fieldErrors.phone}
                action={
                  lastLoginMethod === 'phone' ? (
                    <Badge variant="secondary">{t('lastUsed')}</Badge>
                  ) : undefined
                }
              >
                <PhoneInput
                  id="login-phone"
                  name="phoneE164"
                  value={phone}
                  onChange={(value) => {
                    setPhone(value);
                    setFieldErrors((current) => ({ ...current, phone: undefined }));
                  }}
                  defaultCountry={organization?.countryCode ?? 'CM'}
                  placeholder={t('phone.placeholder')}
                  disabled={isPending}
                  required
                  error={fieldErrors.phone}
                />
              </FormField>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Password — lien forgot à côté du label via `action` */}
        <FormField
          id="login-password"
          label={t('password.label')}
          required
          variant="underline"
          action={
            onForgotPassword && (
              <button
                type="button"
                onClick={() =>
                  onForgotPassword(
                    channel === 'email' ? { email: email.trim() } : { phoneE164: phone },
                  )
                }
                disabled={isPending}
                className="text-primary text-xs font-medium underline-offset-4 transition-colors hover:underline disabled:cursor-not-allowed"
              >
                {t('forgotPassword')}
              </button>
            )
          }
        >
          <PasswordInput
            id="login-password"
            name="password"

            value={password}
            onChange={(value) => {
              setPassword(value);
              setFieldErrors((current) => ({ ...current, password: undefined }));
            }}
            autoComplete="current-password"
            placeholder={t('password.placeholder')}
            disabled={isPending}
            required
            error={fieldErrors.password}
          />
        </FormField>
      </div>

      {/* ── Actions — CTA full-width + lien inscription en dessous ────
       *  L'icône Login03FreeIcons est remplacée par un spinner
       *  pendant `isPending`. */}
      <FormActions
        submitLabel={t('submit')}
        pendingLabel={t('submitting')}
        isPending={isPending}
        fullWidth
        submitIcon={Login03FreeIcons}
        submitClassName="h-12 rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
      >
        <p className="text-muted-foreground text-center text-sm">
          {t('noAccount')}{' '}
          <Link
            href={signUpHref}
            className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t('signUp')}
          </Link>
        </p>
      </FormActions>

      <AnimatePresence initial={false}>
        {isPending && showSlowLoginMessage && (
          <motion.div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            initial={{ height: 0, opacity: 0, y: -4 }}
            animate={{ height: 'auto', opacity: 1, y: 0 }}
            exit={{ height: 0, opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="text-muted-foreground -mt-5 overflow-hidden text-center text-sm"
          >
            <p className="py-1">{t('longWait')}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Footnote sécurité ───────────────────────────────────────── */}
      {scopedSlug ? (
        <OrganizationAccessHelp organization={organization} organizationSlug={scopedSlug} />
      ) : null}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

LoginForm.displayName = 'LoginForm';

// ════════════════════════════════════════════════════════════════════════════
// ChannelSwitch — pill rounded-full animé (framer-motion)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props internes de `<ChannelSwitch>`.
 */
interface ChannelSwitchProps {
  /** Canal actuellement sélectionné. */
  value: LoginChannel;
  /** Callback de changement — reçoit le nouveau canal. */
  onChange: (next: LoginChannel) => void;
  /** `true` = switch désactivé (mutation en cours). */
  disabled?: boolean;
}

/**
 * Switch à 2 positions (Email ⇄ Téléphone) — indicateur coulissant.
 *
 * ⚠️ **`role="tablist"` + `role="tab"` + `aria-selected`** — sémantique
 *    d'un choix A/B (pas `switch` qui est on/off). Chaque bouton est
 *    un onglet cliquable, l'`aria-selected` indique lequel est actif.
 *    Un lecteur d'écran annonce « Onglet E-mail, sélectionné ».
 *
 * ⚠️ **`layoutId` framer-motion** — l'indicateur (`bg-background`
 *    `shadow-sm`) coulisse entre les 2 positions via le partage du
 *    `layoutId="login-channel-indicator"`. Spring rapide
 *    (`stiffness: 400, damping: 30`) = mouvement vif sans rebond
 *    visible. Aucun state local — `framer-motion` gère l'animation
 *    inter-positions.
 *
 * ⚠️ **`AnimatePresence mode="wait"`** — c'est le PARENT (LoginForm)
 *    qui gère l'animation du champ (email → phone), pas ce composant.
 *    Le switch lui-même n'anime QUE son indicateur.
 *
 * ⚠️ **Pill `rounded-md`** — le conteneur `bg-muted` et l'indicateur
 *    partagent `rounded-md`. Cohérent avec les inputs (`h-12
 *    rounded-md`) et le CTA du form.
 *
 * ⚠️ **Icônes toujours visibles** — `Mail01Icon` / `SmartPhone01Icon`
 *    à gauche du label, colorées selon l'état actif (`text-foreground`
 *    actif, `text-muted-foreground` inactif). Le z-index (`relative
 *    z-10`) garantit que l'icône et le label sont AU-DESSUS de
 *    l'indicateur coulissant (`absolute inset-0`).
 */
function ChannelSwitch({ value, onChange, disabled }: ChannelSwitchProps) {
  const t = useTranslations('auth.login');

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
                layoutId="login-channel-indicator"
                className="bg-background/50 dark:bg-primary absolute inset-0 rounded-md shadow-md"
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
