/**
 * Rôle : **Formulaire de nouveau mot de passe — présentation pure**
 * (étape 3 du flow password-reset, 3 étapes). Transparent (aucun
 * fond, aucune bordure, aucun padding externe) — le layout
 * `(auth)/layout.tsx` rend la card et le hero.
 *
 * **Contexte** — l'utilisateur a vérifié le code à 6 chiffres à
 * l'étape 2 (`/password/reset`). Le backend lui a retourné un
 * `resetToken` (HMAC signé, TTL 10 min) que le flow a stocké en
 * `sessionStorage`. Il saisit maintenant un **nouveau mot de passe**
 * + confirmation. Sur succès, le hook `usePasswordResetConfirm`
 * révoque TOUTES les sessions backend et redirige vers
 * `/login?reset=1`.
 *
 * **Layout — 4 blocs verticaux** (`gap-8` entre eux) :
 *
 *   1. **StepIndicator** — 3 étapes (Demande → Vérification →
 *      Nouveau mot de passe), `currentStep="newPassword"`.
 *   2. **Header LEFT-ALIGNED** — eyebrow uppercase + titre `text-3xl`
 *      + description (« Choisissez un nouveau mot de passe »).
 *   3. **Nouveau mot de passe** — `PasswordInput` avec force +
 *      checklist (guide utile, l'utilisateur choisit un NOUVEAU
 *      mot de passe).
 *   4. **Confirmer le mot de passe** — `PasswordInput` sans
 *      checklist, avec erreur inline si mismatch.
 *   5. **Actions** — CTA `Réinitialiser` `h-12 rounded-md` + lien
 *      « Retour à la connexion ».
 *
 * ⚠️ **Animation de la bannière — même pattern que `login-form`** —
 *    la bannière (erreur OU notice succès) est wrappée dans un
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
 * ⚠️ **Une seule bannière à la fois — priorité `error > notice`** —
 *    un utilisateur qui arrive avec un `?reset=1` puis commet une
 *    erreur de saisie ne voit QUE l'erreur. `activeAlert` calcule
 *    la variante + la clé (`'error'` vs `'success'`) de manière
 *    unifiée pour que l'AnimatePresence ait une clé stable.
 *
 * ⚠️ **Pas d'input OTP** — le code a été consommé à l'étape 2
 *    (`/password/reset`). Un input « code » ici serait trompeur
 *    (le backend rejetterait avec `auth.challenge_expired`). Le
 *    `resetToken` remplace le code.
 *
 * ⚠️ **Pas d'email/phone** — le `resetToken` porte `userId` signé
 *    HMAC. Le backend retrouve l'utilisateur sans PII supplémentaire.
 *    Le flow a déjà le token en `sessionStorage` (lu une seule fois
 *    au mount) et l'injecte dans `mutate()`. **Ce composant ne
 *    voit JAMAIS le token** — c'est une présentation pure.
 *
 * ⚠️ **Validation mismatch inline** — si `confirmPassword !==
 *    newPassword`, un message s'affiche sous le champ confirm (via
 *    `PasswordInput.error`). Pas besoin de soumettre pour le voir —
 *    feedback immédiat.
 *
 * ⚠️ **Validation avant soumission** — nouveau mot de passe requis,
 *    respect de la politique UI et confirmation identique. Les erreurs
 *    localisées apparaissent sous les champs concernés et le focus va
 *    au premier champ invalide ; le CTA est désactivé seulement pendant
 *    la mutation.
 *
 * ⚠️ **Politique du backend non dupliquée** — `PASSWORD_RULES`
 *    (importé de `password-input`) est une **aide UX**, pas la
 *    source de vérité. Le backend `PasswordService.validate()`
 *    applique la politique complète (dictionnaire, similarité avec
 *    l'email, historique) — ses rejets remontent en 400
 *    `auth.password_weak` et sont relayés par le flow via
 *    `err.problem.detail`. Le form ne tente PAS de pré-valider la
 *    politique complète.
 *
 * ⚠️ **Aucune navigation** — pas de `useRouter`, pas de
 *    `router.push()`. La redirection `/login?reset=1` est faite par
 *    `usePasswordResetConfirm.onSuccess` (côté hook). Le form se
 *    contente de remonter `{ newPassword }` via `onSubmit`.
 *
 * ⚠️ **Décision design `rounded-md`** — le CTA est `rounded-md`
 *    (pas `rounded-full` ni `rounded-xl`). Cohérent avec
 *    `verify-reset-code-form.tsx`, `verify-form.tsx` et
 *    `forgot-password-form.tsx`.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — bannière animée)
 *   - `next-intl` (`useTranslations`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/components/common/step-indicator` (`StepIndicator`)
 *   - `@/components/form/password-input` (`PasswordInput`,
 *     `PASSWORD_RULES`)
 *   - `@/components/form/form-field` (`FormField`)
 *   - `@/components/form/form-alert` (`FormAlert`, `FormAlertValue`)
 *   - `@/components/form/form-actions` (`FormActions`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/reset-password-flow.tsx`
 *   - `app/[locale]/(auth)/password/new/page.tsx` (via flow)
 *
 * Migrations d'origine : `0002_identity` (users, user_sessions).
 */

'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';

import { StepIndicator } from '@/components/common/step-indicator';
import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { FormField } from '@/components/form/form-field';
import { PASSWORD_RULES, PasswordInput } from '@/components/form/password-input';
import { Link } from '@/i18n/navigation';
import { cn } from '@workspace/ui/lib/utils';
import { PublicOrganizationLookup } from '@workspace/contracts';
import { OrganizationAuthLogo } from './organization-auth-logo';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Valeurs remontées par `onSubmit` au flow.
 *
 * ⚠️ **Pas de `resetToken`** dans les valeurs — le flow le lit de
 *    `sessionStorage` (il est le SEUL à connaître la clé). Séparation
 *    des concerns : le form gère les inputs utilisateur, le flow
 *    gère le token et l'appel backend.
 *
 * ⚠️ **Pas de `email` / `phoneE164`** — le backend identifie
 *    l'utilisateur via le `resetToken`, pas besoin de PII.
 */
export interface ResetPasswordFormValues {
  /**
   * Nouveau mot de passe en clair (respecte les 5 règles GUC côté
   * UI — la politique complète est vérifiée côté backend).
   */
  newPassword: string;
}

/**
 * Props du `<ResetPasswordForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut**.
 */
export interface ResetPasswordFormProps {
  /** Organisation du portail courant, pour conserver son identité visuelle. */
  organization?: PublicOrganizationLookup;
  /** URL de retour à la connexion, avec slug si un portail est actif. */
  loginHref?: string;

  /**
   * Callback de soumission — reçoit `{ newPassword }`. Le flow
   * ajoute `resetToken` (lu en `sessionStorage`) et transmet à
   * `usePasswordResetConfirm.mutate()`.
   *
   * ⚠️ **Le form ne fait aucune requête** — c'est le flow qui
   *    orchestre `usePasswordResetConfirm`. Le form est
   *    **présentation pure**.
   */
  onSubmit: (values: ResetPasswordFormValues) => void;

  /**
   * `true` pendant la mutation (`usePasswordResetConfirm.isPending`)
   * — désactive les 2 inputs password et le CTA. Le bouton CTA
   * affiche un spinner (géré par `FormActions`).
   */
  isPending?: boolean;

  /**
   * Message de **succès** (bannière verte au-dessus du form). Peut
   * venir du flow (`initialNotice` — ex. retour de password-reset).
   *
   * ⚠️ **N'est rendu QUE si `error` est null** — la priorité
   *    visuelle va à l'erreur
   *    (`{errorMessage ? <FormAlert error /> : notice ? <FormAlert success /> : null}`).
   *    Un utilisateur qui arrive avec un `?reset=1` puis commet une
   *    erreur de saisie ne voit QUE l'erreur.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail de la compensation du `gap-8`.
   */
  notice?: string | null;

  /**
   * Message d'erreur backend (clé i18n `auth.errors.*` OU message
   * brut). `null` = pas d'erreur, la bannière est masquée.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`.
   *
   * ⚠️ **Cas typiques relayés par le flow** :
   *      - `auth.password_weak` — politique backend non respectée
   *        (`err.problem.detail` contient la liste des règles non
   *        satisfaites) ;
   *      - `auth.reset_token_invalid` — token expiré/invalide
   *        (**NORMALEMENT absorbé par le flow** qui redirige vers
   *        `/password/forgot`, donc rarement visible ici) ;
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
 * Formulaire de nouveau mot de passe — 2 champs + CTA.
 *
 * @example Utilisation basique
 *   ```tsx
 *   <ResetPasswordForm
 *     onSubmit={({ newPassword }) => confirm.mutate({
 *       resetToken: token, // ← géré par le flow
 *       newPassword,
 *     })}
 *     isPending={confirm.isPending}
 *     error={error}
 *   />
 *   ```
 *
 * @example Avec gestion d'erreur contextuelle
 *   ```tsx
 *   const [error, setError] = useState<string | null>(null);
 *   const confirm = usePasswordResetConfirm({
 *     onError: (raw) => setError(toApiError(raw).problem.detail ?? 'Erreur'),
 *   });
 *
 *   <ResetPasswordForm
 *     onSubmit={({ newPassword }) => confirm.mutate({ resetToken, newPassword })}
 *     isPending={confirm.isPending}
 *     error={error}
 *   />
 *   ```
 */
export function ResetPasswordForm({
  organization,
  loginHref = '/login',
  onSubmit,
  isPending = false,
  error,
  notice,
  onDismiss,
  className,
}: ResetPasswordFormProps) {
  const t = useTranslations('auth.resetPassword');
  const errorsT = useTranslations('auth.errors');

  // ── State local — contrôlé ────────────────────────────────────────
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'newPassword' | 'confirmPassword', string>>
  >({});

  // ── Validation dérivée (pas de state — calcul à chaque render) ────
  //
  // ⚠️ **Pas de `useEffect` pour synchroniser** — les validations
  //    sont dérivées des inputs à chaque render. Mettre
  //    `passwordValid` en state créerait un bug classique de
  //    désynchronisation (mise à jour asynchrone de `useState`).
  const passwordScore = PASSWORD_RULES.filter((rule) => rule.test(newPassword)).length;
  const passwordValid = passwordScore === PASSWORD_RULES.length;

  const passwordMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  // ── Objet `activeAlert` unifié — pilote l'AnimatePresence ────────
  //
  // ⚠️ **Pattern identique à `login-form.tsx`** — un seul objet
  //    `{ key, alert, variant, onDismiss }` alimente la bannière
  //    animée. Priorité `error > notice` (success). Évite
  //    l'empilement visuel (avant : erreur + notice pouvaient
  //    coexister si les deux state étaient settés).
  const activeAlert = error
    ? { key: 'error' as const, alert: error, variant: 'error' as const, onDismiss }
    : notice
      ? { key: 'notice' as const, alert: notice, variant: 'success' as const }
      : null;

  // ── Handlers ─────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending) return;
    const errors: typeof fieldErrors = {};
    if (!newPassword) errors.newPassword = errorsT('requiredField');
    else if (!passwordValid) errors.newPassword = errorsT('passwordRequirements');
    if (!confirmPassword) errors.confirmPassword = errorsT('requiredField');
    else if (newPassword !== confirmPassword) {
      errors.confirmPassword = t('confirmPassword.mismatch');
    }
    setFieldErrors(errors);
    const firstInvalidField = errors.newPassword
      ? 'reset-new-password'
      : errors.confirmPassword
        ? 'reset-confirm-password'
        : undefined;
    if (firstInvalidField) {
      e.currentTarget.querySelector<HTMLInputElement>(`#${firstInvalidField}`)?.focus();
      return;
    }
    onSubmit({ newPassword });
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
       *  STEP INDICATOR — 3 étapes, on est sur "newPassword"
       * ════════════════════════════════════════════════════════════════ */}
      <StepIndicator
        steps={[
          { id: 'request', label: t('steps.request') },
          { id: 'verify', label: t('steps.verify') },
          { id: 'newPassword', label: t('steps.newPassword') },
        ]}
        currentStep="newPassword"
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
       *  BANNIÈRE UNIFIÉE ANIMÉE — même pattern que login-form
       *
       *  ⚠️ `height: 0 → 'auto'` + `marginBottom: 0 → -2rem` (exit) —
       *     le `-2rem` compense le `gap-8` du parent flex. Sans ça,
       *     le form sauterait de 32 px vers le haut à la fin du fade.
       *
       *  ⚠️ Une seule bannière à la fois (priorité error > notice
       *     success) — évite l'empilement visuel.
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
       *  NOUVEAU MOT DE PASSE — force + checklist
       * ════════════════════════════════════════════════════════════════ */}
      <FormField
        id="reset-new-password"
        label={t('newPassword.label')}
        required
        variant="underline"
      >
        <PasswordInput
          id="reset-new-password"
          value={newPassword}
          onChange={(value) => {
            setNewPassword(value);
            setFieldErrors((current) => ({ ...current, newPassword: undefined }));
          }}
          autoComplete="new-password"
          placeholder={t('newPassword.placeholder')}
          disabled={isPending}
          required
          error={fieldErrors.newPassword}
          showStrength
          showChecklist
        />
      </FormField>

      {/* ════════════════════════════════════════════════════════════════
       *  CONFIRMER LE MOT DE PASSE — erreur inline si mismatch
       * ════════════════════════════════════════════════════════════════ */}
      <FormField
        id="reset-confirm-password"
        label={t('confirmPassword.label')}
        required
        variant="underline"
      >
        <PasswordInput
          id="reset-confirm-password"
          value={confirmPassword}
          onChange={(value) => {
            setConfirmPassword(value);
            setFieldErrors((current) => ({ ...current, confirmPassword: undefined }));
          }}
          autoComplete="new-password"
          placeholder={t('confirmPassword.placeholder')}
          disabled={isPending}
          required
          error={
            fieldErrors.confirmPassword ??
            (passwordMismatch ? t('confirmPassword.mismatch') : undefined)
          }
        />
      </FormField>

      {/* ════════════════════════════════════════════════════════════════
       *  ACTIONS — CTA rounded-md + lien retour connexion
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
            href={loginHref}
            className="text-primary font-medium underline-offset-4 transition-colors hover:underline"
          >
            {t('backToLogin')}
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

ResetPasswordForm.displayName = 'ResetPasswordForm';
