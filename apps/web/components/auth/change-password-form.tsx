/**
 * Rôle : **Formulaire de changement / définition de mot de passe —
 * présentation pure**. Transparent (aucun fond, aucune bordure,
 * aucun padding externe) — la page `me/security/password` rend une
 * card autour (voir `page.tsx`).
 *
 * **2 modes** (contrôlés par le flow, prop `mode`) :
 *
 *   1. **`mode="change"`** (défaut) — compte avec mot de passe
 *      existant. Affiche 3 champs : `currentPassword` + `newPassword`
 *      + `confirmPassword`.
 *
 *   2. **`mode="set"`** — compte OAuth-only (`passwordHash IS NULL`
 *      en DB). Affiche 2 champs : `newPassword` + `confirmPassword`
 *      (pas de `currentPassword` — il n'y en a pas).
 *
 * Le flow **auto-détecte** le bon mode au 1er submit :
 *   - `mode="change"` + `401 auth.invalid_credentials` → mauvais mot
 *     de passe actuel (l'user reste en mode `change` et corrige) ;
 *   - `mode="change"` + `400 auth.password_change_invalid` → l'user
 *     n'a PAS de mot de passe → flow bascule en `mode="set"` +
 *     bannière info « Ce compte n'a pas encore de mot de passe… » ;
 *   - `mode="set"` + `400 auth.password_change_required` → l'user a
 *     un mot de passe → flow bascule en `mode="change"` + bannière
 *     info « Ce compte a déjà un mot de passe… ».
 *
 * **Layout — 5 blocs verticaux** (`gap-6` entre eux) :
 *
 *   1. **Bannière unique animée** — erreur OU succès OU info, dans
 *      cet ordre de priorité (voir ⚠️ ci-dessous).
 *   2. **Champs** (2 ou 3 selon `mode`) — `PasswordInput` avec force
 *      + checklist sur `newPassword` uniquement.
 *   3. **Actions** — CTA `rounded-md` `h-12` + lien « Vous n'avez pas
 *      encore de mot de passe ? » / « Vous avez déjà un mot de
 *      passe ? » (mode switch).
 *   4. **Footnote sécurité** — rappel muted.
 *
 * ⚠️ **Animation de bannière — même pattern que `login-form`** —
 *    les 3 variantes (error / success / info) sont désormais
 *    **unifiées en une seule bannière animée**. Un `<motion.div>`
 *    wrappe un `<FormAlert>` dont le `variant` change selon la
 *    priorité. L'animation `height` + `marginBottom` + `opacity` +
 *    `y` s'applique à chaque changement de contenu (avec `key`
 *    stable : `'error' | 'success' | 'info'`), et le `marginBottom`
 *    négatif (`-1.5rem`) sur l'exit compense le `gap-6` du parent
 *    flex. Le reste du formulaire remonte progressivement, sans
 *    layout shift perceptible.
 *
 *    **Pourquoi 1 bannière au lieu de 3** — avant, `error` +
 *    `success` pouvaient s'afficher simultanément (bug UX : un
 *    succès suivi d'une erreur immédiate montrait 2 blocs empilés).
 *    Avec une priorité `error > success > info`, seule la bannière
 *    la plus importante reste visible. Le flux de l'utilisateur est
 *    linéaire : une action = un feedback.
 *
 * ⚠️ **Priorité des bannières** — `error` prime sur `success` qui
 *    prime sur `info`. Un submit qui échoue immédiatement après un
 *    succès remplace la bannière verte par la rouge (pas d'empilement).
 *
 * ⚠️ **Validation avant soumission** — mot de passe actuel requis en
 *    mode change, nouveau mot de passe conforme et confirmation
 *    identique. Les erreurs sont affichées sous les champs concernés,
 *    le focus va au premier champ invalide et le CTA est désactivé
 *    pendant la mutation.
 *
 * ⚠️ **Pas de vérification backend pré-emptive** — `PASSWORD_RULES`
 *    est une **aide UX**, pas la politique complète (dictionnaire,
 *    similarité email, historique). Le backend `PasswordService.validate()`
 *    applique la vraie politique — ses rejets remontent en 400
 *    `auth.password_weak` et sont affichés tel quel par le flow via
 *    `err.problem.detail`.
 *
 * ⚠️ **`success` — bannière persistante** — reste affichée jusqu'à
 *    ce que l'user retente un submit (le flow reset `success` avant
 *    chaque `mutate`). Message adapté au contexte :
 *      - `wasFirstPassword: true` → « Mot de passe défini. Toutes
 *        vos autres sessions ont été déconnectées. » ;
 *      - `wasFirstPassword: false` → « Mot de passe modifié. X
 *        session(s) déconnectée(s). » (pluriel ICU).
 *
 * ⚠️ **`onSwitchMode` — lien explicite** — permet à l'user de forcer
 *    le mode sans attendre l'auto-détection (ex. compte OAuth-only
 *    qui sait qu'il n'a pas de mot de passe). Texte adapté :
 *      - mode `change` → « Vous n'avez pas encore de mot de passe ?
 *        [En définir un] » ;
 *      - mode `set` → « Vous avez déjà un mot de passe ? [Le modifier] ».
 *
 * ⚠️ **Pas de navigation** — le composant ne fait AUCUN `router.push`,
 *    AUCUN `useRouter`. La redirection post-succès n'existe pas ici
 *    (l'user reste sur la page pour lire la bannière de succès).
 *
 * ⚠️ **Pas de header dans le form** — contrairement aux forms auth
 *    (login, register, reset…), ce form est rendu dans une **page
 *    authentifiée** `me/security/password`. C'est la PAGE qui porte
 *    le header (eyebrow + titre + description). Le form reste
 *    présentation pure des champs + actions.
 *
 * Dépend de :
 *   - `framer-motion` (`AnimatePresence`, `motion` — animation bannière)
 *   - `next-intl` (`useTranslations`)
 *   - `@/components/form/password-input` (`PasswordInput`,
 *     `PASSWORD_RULES`)
 *   - `@/components/form/form-field` (`FormField`)
 *   - `@/components/form/form-alert` (`FormAlert`, `FormAlertValue`)
 *   - `@/components/form/form-actions` (`FormActions`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`)
 *   - `@/workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/change-password-flow.tsx`
 *   - `app/[locale]/(app)/me/security/password/page.tsx` (via flow)
 *
 * Migrations d'origine : `0002_identity` (users.password_hash),
 *   `0019_channels_security` (sessions revocation).
 */

'use client';

import { useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';
import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';

import { FormActions } from '@/components/form/form-actions';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import { FormField } from '@/components/form/form-field';
import { PASSWORD_RULES, PasswordInput } from '@/components/form/password-input';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mode du formulaire — détermine les champs affichés et le label du CTA.
 *
 *   - `'change'` — compte avec mot de passe (3 champs, incluant
 *     `currentPassword`) ;
 *   - `'set'` — compte OAuth-only (2 champs, `currentPassword` masqué).
 */
export type ChangePasswordMode = 'change' | 'set';

/**
 * Valeurs remontées par `onSubmit` au flow.
 *
 * ⚠️ **`currentPassword` optionnel** — présent uniquement en mode
 *    `'change'`. Le flow le transmet (ou non) tel quel à
 *    `useChangePassword.mutate()` — le backend `PasswordService`
 *    distingue SET (`currentPassword` omis) et CHANGE
 *    (`currentPassword` requis).
 *
 * ⚠️ **`confirmPassword` NON transmis** — pure validation UI (mismatch
 *    contrôlé par la validation locale avant soumission. Le backend
 *    n'en a pas besoin.
 */
export interface ChangePasswordFormValues {
  /** Mot de passe actuel — `undefined` en mode `'set'`. */
  currentPassword?: string;
  /** Nouveau mot de passe (respecte les 5 règles GUC). */
  newPassword: string;
}

/**
 * Payload de la bannière succès — issu de `useChangePassword.onSuccess`.
 *
 * ⚠️ **`wasFirstPassword`** — `true` = le user n'avait PAS de mot de
 *    passe (mode `'set'` effectif). Message plus fort (« toutes vos
 *    sessions »).
 *
 * ⚠️ **`sessionsRevoked`** — nombre d'AUTRES sessions révoquées (pas
 *    la courante — préservée par le backend). Utilisé pour afficher
 *    « X session(s) déconnectée(s) » avec pluriel ICU.
 */
export interface ChangePasswordFormSuccess {
  /** `true` = c'était le PREMIER mot de passe (compte OAuth-only). */
  wasFirstPassword: boolean;
  /** Nombre de sessions autres que la courante révoquées. */
  sessionsRevoked: number;
}

/**
 * Props du `<ChangePasswordForm>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le form est piloté
 *    par le flow qui gère l'état (mode, error, info, success,
 *    isPending). Chaque prop doit être auto-documentée.
 */
export interface ChangePasswordFormProps {
  /**
   * Mode courant — pilote le nombre de champs et le label du CTA.
   * Géré par le flow (`change-password-flow.tsx`) qui peut basculer
   * via `onSwitchMode` ou auto-détection sur erreur.
   */
  mode: ChangePasswordMode;

  /**
   * Callback de soumission — reçoit `{ currentPassword?, newPassword }`.
   * Le flow traduit en body `ChangePasswordRequest` pour
   * `useChangePassword.mutate()`.
   *
   * ⚠️ **Pas de `resetToken` / `email` / `phone`** — endpoint
   *    authentifié (`PATCH /v1/me/password`), l'user est identifié
   *    par le cookie `guc_session`.
   */
  onSubmit: (values: ChangePasswordFormValues) => void;

  /**
   * `true` pendant la mutation (`useChangePassword.isPending`) —
   * désactive tous les inputs et le CTA. Le bouton CTA affiche un
   * spinner (`Loading03Icon` géré par `FormActions`).
   */
  isPending?: boolean;

  /**
   * Message d'erreur backend (clé i18n `auth.errors.*` OU message
   * brut). `null` = pas d'erreur.
   *
   * ⚠️ **Animée** — wrappée dans un `<motion.div>` qui anime
   *    `height` + `marginBottom` + `opacity` + `y`. Voir JSDoc
   *    en-tête pour le détail de la compensation du `gap-6`.
   *
   * ⚠️ **Priorité** — si `error` est non-null, `success` et `info`
   *    sont **masqués** (une seule bannière affichée à la fois).
   *
   * ⚠️ **Cas typiques relayés par le flow** :
   *      - `auth.invalid_credentials` — mauvais mot de passe actuel
   *        (mode `'change'`) ;
   *      - `auth.password_weak` — politique backend non respectée
   *        (`err.problem.detail` contient la liste des règles non
   *        satisfaites) ;
   *      - `auth.password_change_invalid` / `auth.password_change_required`
   *        — **NORMALEMENT absorbés par le flow** qui bascule le
   *        mode + affiche une bannière info au lieu d'une erreur ;
   *      - `5xx` / network — « Service indisponible, réessayez ».
   */
  error?: FormAlertValue;

  /** Callback qui efface l'erreur affichée. */
  onDismiss?: () => void;

  /**
   * Message d'information (bannière bleu ciel) — affiché après
   * auto-détection du mode par le flow. Cas d'usage :
   *      - compte OAuth-only détecté → « Ce compte n'a pas encore de
   *        mot de passe… » ;
   *      - compte avec password détecté (mode `'set'` erroné) → « Ce
   *        compte a déjà un mot de passe… ».
   *
   * ⚠️ **Priorité** — masqué si `error` ou `success` non-null.
   */
  info?: string | null;

  /**
   * Résultat de la dernière mutation réussie — bannière verte.
   * `null` = pas de succès récent.
   *
   * ⚠️ **Priorité** — masqué si `error` non-null. Prime sur `info`.
   *
   * ⚠️ **Persistante** — reste affichée jusqu'à ce que l'user
   *    retente un submit (le flow reset `success` avant chaque
   *    `mutate`). Le message utilise `wasFirstPassword` +
   *    `sessionsRevoked`.
   */
  success?: ChangePasswordFormSuccess | null;

  /**
   * Callback de bascule manuelle de mode. Si fourni, un lien texte
   * apparaît sous le CTA :
   *      - mode `'change'` → « Vous n'avez pas encore de mot de
   *        passe ? [En définir un] » ;
   *      - mode `'set'` → « Vous avez déjà un mot de passe ?
   *        [Le modifier] ».
   *
   * ⚠️ **Optionnel** — si absent, aucun lien (utilisateur doit
   *    compter sur l'auto-détection). Recommandé de le fournir
   *    pour les utilisateurs qui connaissent leur état.
   */
  onSwitchMode?: () => void;

  /**
   * Classe CSS additionnelle sur le `<form>`. Utile pour ajuster le
   * spacing ou override le `gap-6` par défaut.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formulaire de changement / définition de mot de passe — 2 ou 3 champs
 * + CTA + bannière contextuelle unifiée.
 *
 * @example Mode change (compte avec password)
 *   ```tsx
 *   <ChangePasswordForm
 *     mode="change"
 *     onSubmit={({ currentPassword, newPassword }) =>
 *       change.mutate({ currentPassword, newPassword })}
 *     isPending={change.isPending}
 *     error={error}
 *     success={success}
 *     onSwitchMode={() => setMode('set')}
 *   />
 *   ```
 *
 * @example Mode set (compte OAuth-only)
 *   ```tsx
 *   <ChangePasswordForm
 *     mode="set"
 *     onSubmit={({ newPassword }) => change.mutate({ newPassword })}
 *     isPending={change.isPending}
 *     error={error}
 *     success={success}
 *     onSwitchMode={() => setMode('change')}
 *   />
 *   ```
 */
export function ChangePasswordForm({
  mode,
  onSubmit,
  isPending = false,
  error,
  onDismiss,
  info,
  success,
  onSwitchMode,
  className,
}: ChangePasswordFormProps) {
  const t = useTranslations('auth.changePassword');
  const errorsT = useTranslations('auth.errors');

  // ── Objet `activeAlert` unifié — priorité error > success > info ──
  //
  // ⚠️ **Pattern identique à `login-form.tsx`** — un seul objet
  //    `{ key, alert, variant, onDismiss }` alimente la bannière
  //    animée. Évite l'empilement (avant : error + success pouvaient
  //    coexister si le flow les setters tous les deux).
  //
  // ⚠️ **`key` différencié** — change de clé quand le variant change
  //    (error→success), ce qui déclenche l'exit du node précédent
  //    puis l'animation d'entrée du nouveau. Transition douce entre
  //    les contenus (l'utilisateur ne voit pas de "flash" à la
  //    hauteur du bloc).
  //
  // ⚠️ **Message succès pré-traité i18n** — la traduction est
  //    résolue ici (via `t()`) pour que `<FormAlert>` reçoive une
  //    string prête (pas un objet `{ wasFirstPassword, sessionsRevoked }`
  //    complexe à traiter côté FormAlert).
  const activeAlert = error
    ? { key: 'error' as const, alert: error, variant: 'error' as const, onDismiss }
    : success
      ? {
          key: 'success' as const,
          alert: success.wasFirstPassword
            ? t('success.firstPassword')
            : t('success.changed', { count: success.sessionsRevoked }),
          variant: 'success' as const,
        }
      : info
        ? { key: 'info' as const, alert: info, variant: 'info' as const }
        : null;

  // ── State local — contrôlé ────────────────────────────────────────
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<'currentPassword' | 'newPassword' | 'confirmPassword', string>>
  >({});

  // ── Validations dérivées (pas de state — calcul à chaque render) ──
  const passwordScore = PASSWORD_RULES.filter((rule) => rule.test(newPassword)).length;
  const passwordValid = passwordScore === PASSWORD_RULES.length;

  const passwordMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  // ── Handlers ─────────────────────────────────────────────────────
  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isPending) return;
    const errors: typeof fieldErrors = {};
    if (mode === 'change' && !currentPassword) {
      errors.currentPassword = errorsT('requiredField');
    }
    if (!newPassword) errors.newPassword = errorsT('requiredField');
    else if (!passwordValid) errors.newPassword = errorsT('passwordRequirements');
    if (!confirmPassword) errors.confirmPassword = errorsT('requiredField');
    else if (newPassword !== confirmPassword) {
      errors.confirmPassword = t('confirmPassword.mismatch');
    }
    setFieldErrors(errors);
    const firstInvalidField = errors.currentPassword
      ? 'change-current-password'
      : errors.newPassword
        ? 'change-new-password'
        : errors.confirmPassword
          ? 'change-confirm-password'
          : undefined;
    if (firstInvalidField) {
      e.currentTarget.querySelector<HTMLInputElement>(`#${firstInvalidField}`)?.focus();
      return;
    }
    onSubmit({
      ...(mode === 'change' ? { currentPassword } : {}),
      newPassword,
    });
  };

  return (
    <form onSubmit={handleSubmit} className={cn('flex flex-col gap-6', className)} noValidate>
      {/* ══════════════════════════════════════════════════════════════
       *  BANNIÈRE UNIFIÉE ANIMÉE — même pattern que login-form
       *
       *  ⚠️ `marginBottom: '-1.5rem'` (exit) compense le `gap-6`
       *     du parent flex. Sans ça, le form sauterait de 24 px
       *     vers le haut à la fin du fade.
       *
       *  ⚠️ Une seule bannière à la fois (priorité error > success
       *     > info) — évite l'empilement visuel.
       * ══════════════════════════════════════════════════════════════ */}
      <AnimatePresence initial={false}>
        {activeAlert && (
          <motion.div
            key={activeAlert.key}
            initial={{ height: 0, opacity: 0, y: -6 }}
            animate={{ height: 'auto', opacity: 1, y: 0, marginBottom: 0 }}
            exit={{ height: 0, opacity: 0, y: -6, marginBottom: '-1.5rem' }}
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
       *  MOT DE PASSE ACTUEL — mode 'change' uniquement
       * ══════════════════════════════════════════════════════════════ */}
      {mode === 'change' && (
        <FormField
          id="change-current-password"
          label={t('currentPassword.label')}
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

      {/* ══════════════════════════════════════════════════════════════
       *  NOUVEAU MOT DE PASSE — force + checklist
       * ══════════════════════════════════════════════════════════════ */}
      <FormField
        id="change-new-password"
        label={t('newPassword.label')}
        required
        variant="underline"
      >
        <PasswordInput
          id="change-new-password"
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

      {/* ══════════════════════════════════════════════════════════════
       *  CONFIRMER LE MOT DE PASSE — erreur inline si mismatch
       * ══════════════════════════════════════════════════════════════ */}
      <FormField
        id="change-confirm-password"
        label={t('confirmPassword.label')}
        required
        variant="underline"
      >
        <PasswordInput
          id="change-confirm-password"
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

      {/* ══════════════════════════════════════════════════════════════
       *  ACTIONS — CTA rounded-md + lien de bascule de mode
       * ══════════════════════════════════════════════════════════════ */}
      <FormActions
        submitLabel={mode === 'change' ? t('submit.change') : t('submit.set')}
        pendingLabel={t('submitting')}
        isPending={isPending}
        disabled={isPending}
        fullWidth
        submitIcon={CheckmarkCircle02Icon}
        submitClassName="h-12 rounded-md text-base font-medium shadow-sm transition-shadow hover:shadow-md"
      >
        {onSwitchMode && (
          <p className="text-muted-foreground text-center text-sm">
            {mode === 'change' ? t('modeSwitch.toSet') : t('modeSwitch.toChange')}{' '}
            <button
              type="button"
              onClick={() => {
                setFieldErrors({});
                onSwitchMode();
              }}
              disabled={isPending}
              className="text-primary font-medium underline-offset-4 transition-colors hover:underline disabled:cursor-not-allowed"
            >
              {mode === 'change' ? t('modeSwitch.toSetAction') : t('modeSwitch.toChangeAction')}
            </button>
          </p>
        )}
      </FormActions>

      {/* ══════════════════════════════════════════════════════════════
       *  FOOTNOTE SÉCURITÉ
       * ══════════════════════════════════════════════════════════════ */}
      <p className="text-muted-foreground/70 text-center text-xs">{t('securityNotice')}</p>
    </form>
  );
}

ChangePasswordForm.displayName = 'ChangePasswordForm';
