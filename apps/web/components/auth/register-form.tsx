/**
 * Rôle : **Formulaire d'inscription — présentation pure**. Transparent
 * (aucun fond, aucune bordure, aucun padding externe) — le layout
 * `(auth)/layout.tsx` rend la card et le hero.
 *
 * **Champs — STRICTEMENT le contrat `RegisterSchema`** :
 *   - `fullName` — nom complet, min 2 chars après trim ;
 *   - `email` **ET** `phoneE164` — les deux affichés simultanément,
 *     tous les deux requis par l'UI (le backend accepte au moins un
 *     des deux, l'UI exige les deux pour une meilleure UX de
 *     vérification / récupération de compte) ;
 *   - `password` — politique GUC (8 chars + complexité) ;
 *   - `acceptedConsents` — 2 checkboxes (CGU + politique de
 *     confidentialité).
 *
 * **Pas de NIU / RCCM / legalForm** — hors scope du contrat
 * `RegisterSchema` (viendront dans un formulaire d'enrichissement
 * post-login, `KYC` / `business_party` setup).
 *
 * **Pas de switch Email ⇄ Téléphone** — les DEUX canaux sont affichés
 * simultanément dans la section « Identité ». Le user renseigne tout
 * en une passe (email **et** téléphone). L'email est l'identifiant
 * principal, le téléphone l'identifiant secondaire + canal OTP
 * préféré.
 *
 * **Layout — 4 blocs verticaux** (`gap-8` entre eux) :
 *
 *   1. **Header LEFT-ALIGNED** (brandé si `organization`) — eyebrow
 *      uppercase + titre `text-3xl` + description.
 *   2. **Section « Identité »** — eyebrow + titre + description,
 *      puis fullName / email + phone (2-col) / password.
 *   3. **Section « Consentements »** — séparateur `border-t`, eyebrow
 *      + titre + description, puis 2 checkboxes obligatoires.
 *   4. **Actions** — CTA `h-12 rounded-md` avec icône check +
 *      lien « Déjà un compte ? » en dessous.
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
 * ⚠️ **Sections avec séparateurs visuels** — pattern repris du
 *    register-form du collègue (`border-t border-border pt-6`
 *    entre sections). Adapté aux tokens Tailwind, sans hex
 *    hardcodés.
 *
 * ⚠️ **Validation avant soumission** — les champs requis, formats
 *    email/téléphone, politique de mot de passe et consentements sont
 *    vérifiés à la soumission. Les erreurs traduites s'affichent près
 *    du champ et le focus va au premier champ invalide ; le CTA reste
 *    activable hors mutation pour que cette validation soit accessible.
 *
 * ⚠️ **PasswordInput — force + checklist activés** — contrairement
 *    au login (user connaît déjà son password), le register guide
 *    la création. `showStrength` + `showChecklist` affichent la
 *    barre colorée et les 5 règles avec ✓/✗.
 *
 * ⚠️ **Consentements — structure `Label htmlFor + Link séparé`** —
 *    cliquer sur le texte du label toggle le checkbox. Le lien
 *    « Lire le document » est VISUELLEMENT séparé (ligne en
 *    dessous), donc cliquer dessus n'ouvre PAS le toggle —
 *    comportement attendu.
 *
 * ⚠️ **`organization` — `PublicOrganizationLookup`** — si fourni :
 *      - header brandé (logo + displayName + loginHeroText) ;
 *      - lien « Se connecter » pointe vers `/login/<slug>` ;
 *      - `defaultCountry` du `<PhoneInput>` utilise `countryCode`.
 *
 * ⚠️ **Logo d'organisation via `next/image`** — `OrganizationAuthLogo`
 *    utilise des dimensions explicites et `unoptimized` pour les URLs
 *    publiques arbitraires, sans devoir autoriser chaque domaine dans
 *    `images.remotePatterns`.
 *
 * ⚠️ **Redirection post-succès — HORS FORM** — `useRegister` (côté
 *    flow) redirige vers `/verify?email=...&phone=...&org=...`
 *    sur succès. Le form n'a AUCUNE logique de navigation.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/form/{email,phone,password}-input`
 *   - `@/components/form/{form-field,form-actions,form-alert}`
 *   - `@/components/form/password-input` (`PASSWORD_RULES`)
 *   - `@/lib/constants/consents` (`CONSENT_METADATA`,
 *     `CONSENT_ORDER`, `CURRENT_CONSENT_VERSIONS`, `ConsentType`)
 *   - `@workspace/ui/components/input-group` (`InputGroup`,
 *     `InputGroupAddon`, `InputGroupInput`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `UserIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`PublicOrganizationLookup`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/register-flow.tsx`
 *   - `app/[locale]/(auth)/register/page.tsx` (via flow)
 *   - `app/[locale]/(auth)/register/[slug]/page.tsx` (via flow)
 */

'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { CheckmarkCircle02Icon, UserIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { PublicOrganizationLookup } from '@workspace/contracts';

import { EmailInput } from '@/components/form/email-input';
import { BooleanSetting } from '@/components/form/boolean-setting';
import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { FormField } from '@/components/form/form-field';
import { PASSWORD_RULES, PasswordInput } from '@/components/form/password-input';
import { PhoneInput } from '@/components/form/phone-input';
import { Link } from '@/i18n/navigation';
import {
  CONSENT_METADATA,
  CONSENT_ORDER,
  CURRENT_CONSENT_VERSIONS,
  type ConsentType,
} from '@/lib/constants/consents';
import { isE164Phone } from '@/lib/format/phone';
import { OrganizationAuthLogo } from '@/components/auth/organization-auth-logo';
import { OrganizationAccessHelp } from '@/components/auth/organization-access-help';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@workspace/ui/components/input-group';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Valeurs remontées par `onSubmit` au flow.
 *
 * ⚠️ **`email` ET `phoneE164` — tous deux requis** — le register
 *    affiche les deux canaux simultanément et exige les deux. Le
 *    backend accepte au moins un, mais l'UX impose les deux pour
 *    faciliter la vérification et la récupération de compte.
 *
 * ⚠️ **`acceptedConsents` — déjà formaté contrat** — le form
 *    construit l'array complet (`{ consent, documentVersion }[]`)
 *    à partir des 2 booléens + `CURRENT_CONSENT_VERSIONS`. Le flow
 *    n'a PAS à reformater.
 */
export interface RegisterFormValues {
  /** Nom complet (min 2 chars). */
  fullName: string;
  /** Email (obligatoire — identifiant principal). */
  email: string;
  /** Téléphone E.164 complet (obligatoire — identifiant secondaire). */
  phoneE164: string;
  /** Mot de passe (respecte les 5 règles). */
  password: string;
  /** Consentements formatés contrat (exactement 2 entrées). */
  acceptedConsents: Array<{
    consent: ConsentType;
    documentVersion: string;
  }>;
}

/**
 * Props du `<RegisterForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le form est monté
 *    dans 2 pages distinctes (register générique + register
 *    org-scoped). Chaque prop doit être auto-documentée pour que
 *    le caller sache exactement quoi passer.
 */
export interface RegisterFormProps {
  /**
   * Organisation cible — `PublicOrganizationLookup` chargée par la
   * page Server Component si `?org=` ou `/[slug]` présent.
   *
   * Effets :
   *   - logo + displayName dans le header brandé ;
   *   - lien « Se connecter » pointe vers `/login/<slug>` ;
   *   - `defaultCountry` du `<PhoneInput>` utilise `countryCode`.
   *
   * ⚠️ **`undefined` = register générique** — pas de branding, pas
   *    de contexte org, l'utilisateur s'inscrit comme compte
   *    indépendant (il pourra rejoindre une org plus tard via
   *    invitation).
   */
  organization?: PublicOrganizationLookup;

  /** Slug conservé lorsque le lookup public de l'organisation est indisponible. */
  organizationSlug?: string;

  /**
   * Callback de soumission — reçoit `{ fullName, email, phoneE164,
   * password, acceptedConsents }`. Le flow ajoute `locale` + `orgSlug`
   * (si `organization` fourni) et transmet à `useRegister.mutate()`.
   */
  onSubmit: (values: RegisterFormValues) => void;

  /**
   * `true` pendant la mutation (`useRegister.isPending`) — désactive
   * tous les inputs, les checkboxes et le CTA. Le CTA affiche un
   * spinner.
   */
  isPending?: boolean;

  /**
   * Message d'erreur backend (clé i18n `auth.errors.*` OU message
   * brut OU `ApiError` avec `errors[]`). `null` = pas d'erreur, la
   * bannière est masquée.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail de la compensation du `gap-8`.
   *
   * ⚠️ **`ApiError` complet recommandé** — le flow passe
   *    `toApiError(err)` (objet) plutôt que `err.message` (string).
   *    Le `<FormAlert>` affiche alors `problem.title`, `problem.detail`
   *    ET la liste des `errors[]` (erreurs par champ — email pris,
   *    password faible, consentement manquant…).
   *
   * ⚠️ **Cas typiques relayés par le flow** :
   *      - `auth.email_taken` (409) — email déjà utilisé ;
   *      - `auth.phone_taken` (409) — téléphone déjà utilisé ;
   *      - `auth.consent_required` (422) — consentement manquant ;
   *      - `auth.password_weak` (422) — politique GUC non respectée ;
   *      - `marketplace.organization_not_found` (404) — slug obsolète ;
   *      - `5xx` / network — « Service indisponible, réessayez ».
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
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire d'inscription — sections identité + consentements, email
 * et téléphone affichés ensemble.
 *
 * @example Register générique
 *   ```tsx
 *   <RegisterForm
 *     onSubmit={(values) => register.mutate({ ...values, locale: 'fr' })}
 *     isPending={register.isPending}
 *     error={error}
 *   />
 *   ```
 *
 * @example Register org-scoped
 *   ```tsx
 *   <RegisterForm
 *     organization={orgLookup}
 *     onSubmit={(values) => register.mutate({ ...values, locale: 'fr', orgSlug: orgLookup.slug })}
 *     isPending={register.isPending}
 *     error={error}
 *   />
 *   ```
 */
export function RegisterForm({
  organization,
  organizationSlug,
  onSubmit,
  isPending = false,
  error,
  onDismiss,
  className,
}: RegisterFormProps) {
  const t = useTranslations('auth.register');
  const errorsT = useTranslations('auth.errors');

  // ── Résolution du message d'erreur ────────────────────────────────
  //
  // ⚠️ **`errorMessage` vs `error`** — si `error` est une string
  //    qui matche une clé i18n (`auth.email_taken`), on la traduit.
  //    Sinon (ApiError, message déjà traduit), on passe tel quel.
  //    La logique de narrow est dans `<FormAlert>` (détection
  //    `'problem' in alert`).
  const errorMessage =
    typeof error === 'string' && errorsT.has(error as Parameters<typeof errorsT>[0])
      ? errorsT(error as Parameters<typeof errorsT>[0])
      : error;

  // ── Objet `activeAlert` unifié — pilote l'AnimatePresence ────────
  //
  // ⚠️ **Pattern identique à `login-form.tsx`** — un seul objet
  //    `{ key, alert, variant, onDismiss }` alimente la bannière
  //    animée. Prêt à accueillir d'autres variantes (info, success)
  //    si le flow en ajoute (ex. « compte créé, vérifiez votre
  //    email » — rare, car ce form redirige après succès).
  const activeAlert = errorMessage
    ? { key: 'error' as const, alert: errorMessage, variant: 'error' as const, onDismiss }
    : null;

  // ── State contrôlé localement ──────────────────────────────────────
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'fullName' | 'email' | 'phone' | 'password' | 'consents', string>>
  >({});

  // ── Validation côté client ────────────────────────────────────────
  const passwordScore = PASSWORD_RULES.filter((r) => r.test(password)).length;
  const passwordValid = passwordScore === PASSWORD_RULES.length;

  // ── Soumission ────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending) return;

    const form = e.currentTarget;
    const errors: typeof fieldErrors = {};
    if (fullName.trim().length < 2) errors.fullName = errorsT('fullNameRequired');
    const emailInput = form.querySelector<HTMLInputElement>('#register-email');
    if (!email.trim()) errors.email = errorsT('requiredField');
    else if (emailInput?.validity.typeMismatch) errors.email = errorsT('invalidEmail');
    if (!phone.trim()) errors.phone = errorsT('requiredField');
    else if (!isE164Phone(phone)) errors.phone = errorsT('invalidPhone');
    if (!password) errors.password = errorsT('requiredField');
    else if (!passwordValid) errors.password = errorsT('passwordRequirements');
    if (!acceptTerms || !acceptPrivacy) errors.consents = errorsT('consentRequired');
    setFieldErrors(errors);

    const firstInvalidField = errors.fullName
      ? 'register-fullName'
      : errors.email
        ? 'register-email'
        : errors.phone
          ? 'register-phone'
          : errors.password
            ? 'register-password'
            : errors.consents
              ? `register-consent-${!acceptTerms ? 'terms_of_use' : 'privacy_policy'}`
              : undefined;
    if (firstInvalidField) {
      form.querySelector<HTMLElement>(`#${firstInvalidField}`)?.focus();
      return;
    }

    // Format contrat — 2 entrées, versions courantes.
    const acceptedConsents: RegisterFormValues['acceptedConsents'] = CONSENT_ORDER.map(
      (consent) => ({
        consent,
        documentVersion: CURRENT_CONSENT_VERSIONS[consent],
      }),
    );

    onSubmit({
      fullName: fullName.trim(),
      email: email.trim(),
      phoneE164: phone,
      password,
      acceptedConsents,
    });
  };

  // ── Lien « Se connecter » (org-scoped ou générique) ────────────────
  const scopedSlug = organization?.slug ?? organizationSlug;
  const signInHref = scopedSlug ? (`/login/${scopedSlug}` as const) : ('/login' as const);

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-8', className)} noValidate>
      {/* ════════════════════════════════════════════════════════════════
       *  HEADER — LEFT-ALIGNED (brandé ou générique)
       * ════════════════════════════════════════════════════════════════ */}
      <header className="space-y-3 text-left">
        {organization ? (
          <>
            {/* Eyebrow au-dessus */}
            <p className="text-muted-foreground text-[11px] font-semibold uppercase tracking-widest">
              {t('signingUpTo')}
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
                    {organization.loginHeroText}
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
       *  SECTION 1 — IDENTITÉ (fullName + email + phone + password)
       * ════════════════════════════════════════════════════════════════ */}
      <section className="space-y-5">
        <div className="space-y-1">
          <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
            {t('sections.identity.eyebrow')}
          </p>
          <h2 className="text-foreground text-lg font-semibold">{t('sections.identity.title')}</h2>
          {t.has('sections.identity.description') && (
            <p className="text-muted-foreground text-sm">{t('sections.identity.description')}</p>
          )}
        </div>

        {/* FullName — inline InputGroup avec icône User */}
        <FormField
          id="register-fullName"
          label={t('fullName.label')}
          required
          variant="underline"
          error={fieldErrors.fullName}
        >
          <InputGroup
            className={cn(
              'border-input bg-background shadow-xs h-12 rounded-md px-1 transition-shadow',
              'has-[[data-slot=input-group-control]:focus-visible]:border-ring',
              'has-[[data-slot=input-group-control]:focus-visible]:ring-2',
              'has-[[data-slot=input-group-control]:focus-visible]:ring-ring/20',
              'focus-within:shadow-md',
              fieldErrors.fullName && 'border-destructive',
            )}
          >
            <InputGroupAddon align="inline-start" className="pl-3">
              <HugeiconsIcon
                icon={UserIcon}
                className="text-muted-foreground size-4"
                aria-hidden="true"
              />
            </InputGroupAddon>
            <InputGroupInput
              id="register-fullName"
              name="fullName"
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                setFieldErrors((current) => ({ ...current, fullName: undefined }));
              }}
              placeholder={t('fullName.placeholder')}
              autoComplete="name"
              required
              disabled={isPending}
              aria-invalid={!!fieldErrors.fullName}
              className="h-12 text-sm"
            />
          </InputGroup>
        </FormField>

        {/* Email + Phone — les deux affichés, 2-col sur desktop */}
        <FormField
          id="register-email"
          label={t('email.label')}
          description={t('email.hint')}
          required
          variant="underline"
          error={fieldErrors.email}
        >
          <EmailInput
            id="register-email"
            value={email}
            onChange={(value) => {
              setEmail(value);
              setFieldErrors((current) => ({ ...current, email: undefined }));
            }}
            placeholder={t('email.placeholder')}
            autoComplete="email"
            disabled={isPending}
            required
            error={fieldErrors.email}
          />
        </FormField>

        <FormField
          id="register-phone"
          label={t('phone.label')}
          description={t('phone.hint')}
          required
          variant="underline"
          error={fieldErrors.phone}
        >
          <PhoneInput
            id="register-phone"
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

        {/* Password — force + checklist activés */}
        <FormField id="register-password" label={t('password.label')} required variant="underline">
          <PasswordInput
            id="register-password"
            value={password}
            onChange={(value) => {
              setPassword(value);
              setFieldErrors((current) => ({ ...current, password: undefined }));
            }}
            autoComplete="new-password"
            placeholder={t('password.placeholder')}
            disabled={isPending}
            required
            error={fieldErrors.password}
            showStrength
            showChecklist
          />
        </FormField>
      </section>

      {/* ════════════════════════════════════════════════════════════════
       *  SECTION 2 — CONSENTEMENTS (séparateur visuel border-t)
       * ════════════════════════════════════════════════════════════════ */}
      <section className="border-border space-y-5 border-t pt-6">
        <div className="space-y-1">
          <p className="text-primary text-[11px] font-bold uppercase tracking-[0.12em]">
            {t('sections.consents.eyebrow')}
          </p>
          <h2 className="text-foreground text-lg font-semibold">{t('sections.consents.title')}</h2>
          {t.has('sections.consents.description') && (
            <p className="text-muted-foreground text-sm">{t('sections.consents.description')}</p>
          )}
        </div>

        <fieldset
          className="space-y-3"
          aria-describedby={fieldErrors.consents ? 'register-consents-error' : undefined}
        >
          <legend className="sr-only">{t('consents.legend')}</legend>
          {fieldErrors.consents && (
            <p id="register-consents-error" className="text-destructive text-sm" role="alert">
              {fieldErrors.consents}
            </p>
          )}

          {CONSENT_ORDER.map((consent) => {
            const meta = CONSENT_METADATA[consent];
            const checked = consent === 'terms_of_use' ? acceptTerms : acceptPrivacy;
            const onCheckedChange = consent === 'terms_of_use' ? setAcceptTerms : setAcceptPrivacy;
            const id = `register-consent-${consent}`;
            const labelKey = meta.labelKey as Parameters<typeof t>[0];
            const documentLinkKey = meta.documentLinkKey as Parameters<typeof t>[0];

            return (
              <BooleanSetting
                key={consent}
                id={id}
                control="checkbox"
                label={t.has(labelKey) ? t(labelKey) : meta.labelFallback}
                description={
                  <span className="flex items-center gap-1.5 text-xs">
                    <Link
                      href={meta.documentHref}
                      target="_blank"
                      className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
                    >
                      {t.has(documentLinkKey) ? t(documentLinkKey) : 'Lire le document'}
                    </Link>
                    <span aria-hidden="true" className="text-muted-foreground/50">
                      ·
                    </span>
                    <span className="text-muted-foreground font-mono">
                      v{CURRENT_CONSENT_VERSIONS[consent]}
                    </span>
                  </span>
                }
                checked={checked}
                onCheckedChange={(value) => {
                  onCheckedChange(value);
                  setFieldErrors((current) => ({ ...current, consents: undefined }));
                }}
                disabled={isPending}
              />
            );
          })}
        </fieldset>
      </section>

      {/* ════════════════════════════════════════════════════════════════
       *  ACTIONS — CTA + lien « Déjà un compte ? »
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
          {t('alreadyAccount')}{' '}
          <Link
            href={signInHref}
            className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t('signIn')}
          </Link>
        </p>
      </FormActions>

      {/* ════════════════════════════════════════════════════════════════
       *  FOOTNOTE SÉCURITÉ — rappel utilisateur
       * ════════════════════════════════════════════════════════════════ */}
      {scopedSlug ? (
        <OrganizationAccessHelp organization={organization} organizationSlug={scopedSlug} />
      ) : null}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

RegisterForm.displayName = 'RegisterForm';
