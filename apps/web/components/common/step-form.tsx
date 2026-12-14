/**
 * Rôle : **Wizard vertical en timeline** — design sans card, une seule
 * étape ouverte à la fois, badges compacts qui **grandissent et
 * remontent** quand une étape devient courante, ligne de connexion qui
 * **se colore au fur et à mesure**, boutons larges (`h-10`) avec
 * animation fill pendant la soumission.
 *
 * **Différences majeures vs l'ancienne version (cards)** :
 *
 *   - ❌ **Aucune card** — pas de bordure, pas de fond, pas de
 *     `bg-card`, pas de `shadow`. Les étapes flottent directement sur
 *     le fond de page. La timeline (badge + ligne) porte toute la
 *     structure visuelle.
 *   - ✅ **Timeline verticale continue** — colonne à gauche avec les
 *     badges, ligne verticale `w-0.5` (2 px, plus visible qu'un
 *     `w-px`) entre eux. La ligne se colore en `bg-primary` à mesure
 *     que les étapes sont complétées (transition 300 ms).
 *   - ✅ **Badges progressifs** — `upcoming` = petit point 10 px
 *     (`bg-border`), `complete` = 22 px avec checkmark,
 *     `current` = 36 px avec numéro/icône + ring, `error` = 26 px
 *     avec alerte. La transition `upcoming → current` fait **grandir
 *     le badge** (overshoot spring) et le **décale vers le haut**
 *     (`y: -4`) — c'est l'effet « la boule de l'étape remonte ».
 *   - ✅ **Boutons larges (`h-10`)** — même hauteur, même animation
 *     que les forms auth (`FormActions` + `submitClassName`). Bouton
 *     primaire = `<FormSubmitButton>` avec animation **fill**
 *     pendant `isPending`. Bouton « Retour » = `<Button
 *     variant="outline" h-10>`.
 *   - ✅ **Mobile-first** — même layout qu'en desktop : timeline à
 *     gauche, contenu à droite. Le contenu d'une seule étape est
 *     visible à la fois (déjà naturellement compact), la navigation
 *     reste accessible en bas.
 *
 * **Composition d'une étape** :
 *
 *   ```
 *   ●━━━━━━━━━━━━━ Titre de l'étape
 *   ┃               Description de l'étape
 *   ┃
 *   ┃               [contenu injecté — visible uniquement si current]
 *   ┃               [← Retour]  [Continuer →]
 *   ┃
 *   ○               Titre étape suivante
 *   ┃               (collapsée)
 *   ┃
 *   ○               Titre dernière étape
 *   ┃               (collapsée)
 *   ┃
 *   ```
 *
 * **Statut par étape** :
 *
 *   - **`upcoming`** — pas encore atteinte. Badge = petit point 10 px
 *     muted. Titre en `text-muted-foreground`. Contenu caché.
 *     Non-cliquable.
 *   - **`current`** — étape en cours. Badge = 36 px primaire avec
 *     numéro/icône + ring 4 px. Titre en `text-foreground`.
 *     Contenu déplié avec animation `height: 0 → auto`. Cliquable
 *     (mais déjà ouverte).
 *   - **`complete`** — étape validée. Badge = 22 px primaire avec
 *     checkmark. Titre en `text-foreground/70`. Contenu caché.
 *     **Cliquable** — permet de revenir éditer.
 *   - **`error`** — étape en échec. Badge = 26 px destructive avec
 *     alerte. Titre en `text-destructive`. Contenu caché.
 *     **Cliquable** — permet de corriger.
 *
 * **Coloration de la ligne de connexion** :
 *
 *   - La ligne **sous l'étape N** est `bg-primary` si N est
 *     `complete` (on est passé à la suite).
 *   - Sinon `bg-border` (progression pas encore atteinte).
 *   - `transition-colors duration-300` — la coloration est animée
 *     quand `isCompleted` bascule de `false` à `true`, donnant
 *     l'effet « la ligne se remplit de haut en bas » au fur et à
 *     mesure que l'utilisateur progresse.
 *
 * **Animation du badge — « la boule remonte »** :
 *
 *   ```typescript
 *   <motion.div
 *     animate={{
 *       width: badgeSize,      // 10 → 22 → 36 → 26
 *       height: badgeSize,
 *       y: isCurrent ? -4 : 0, // remonte légèrement quand current
 *     }}
 *     transition={{
 *       type: 'spring',
 *       stiffness: 300,
 *       damping: 25,
 *     }}
 *   >
 *   ```
 *
 *   La transition `upcoming (10 px) → current (36 px)` fait grandir le
 *   badge de 3.6× en ~250 ms avec un léger overshoot (`stiffness: 300,
 *   damping: 25`), puis revient à sa taille finale. Combiné avec le
 *   `y: -4`, l'effet est une **apparition qui remonte** — perceptible
 *   et non distrayant.
 *
 * **Animation du contenu — collapse/expand** :
 *
 *   - `AnimatePresence initial={false}` — pas d'animation au premier
 *     render (évite le flash sur mount).
 *   - `motion.div` avec `initial: { height: 0, opacity: 0, y: -8 }`
 *     + `animate: { height: 'auto', opacity: 1, y: 0 }` + `exit:
 *     { height: 0, opacity: 0, y: -8 }`.
 *   - **Durées** — `height` 280ms `easeInOut`, `opacity` 200ms
 *     `easeOut`, `y` 240ms `easeOut`. Aligné sur `form-alert` V1.2.
 *
 * ⚠️ **Pas de card — décision UX assumée** — la version cards
 *    (`rounded-xl border bg-card`) a été retirée. Elle fonctionnait
 *    mais créait une « pile de boîtes » qui rendait la progression
 *    difficile à suivre quand 3-4 étapes étaient visibles. La
 *    timeline verticale est **plus lisible** (une seule colonne de
 *    progression) et **plus compacte** (pas de padding/border
 *    redondants). Le fond de page sert de surface unique.
 *
 * ⚠️ **Pas de `Collapsible` (base-ui)** — on gère l'expand/collapse
 *    manuellement via `AnimatePresence` + `motion.div`. ARIA posée à
 *    la main (`aria-expanded`, `aria-controls`, `role="region"`,
 *    `aria-labelledby`). Équivalent fonctionnel, animation
 *    `height: auto` conservée.
 *
 * ⚠️ **Contrôle par le parent — `isValid`** — le composant ne fait
 *    AUCUNE validation. Chaque `step.isValid` est calculé par le
 *    parent. Si `onValidationAttempt` est fourni, les actions peuvent
 *    signaler une tentative invalide au parent; sinon elles restent
 *    désactivées tant que `isValid !== true`.
 *
 * ⚠️ **Pas de `validationHint`** — le composant n'affiche AUCUN hint
 *    de validation agrégé. Chaque champ du formulaire porte son
 *    propre message d'erreur via `FormField.error` (ou
 *    `<FormAlert>` pour les erreurs globales). Le parent est seul
 *    responsable de la validation par champ. `StepFormStep.isValid`
 *    reste exposé pour contrôler le bouton `Continuer`.
 *
 * ⚠️ **`onStepChange` — contrôle total** — cliquer sur un header
 *    (current/complete/error) appelle `onStepChange(step.id)`. Le
 *    parent décide :
 *      - **forward** (`Continuer`) : `setCurrentStepId(next)` ;
 *      - **back** (`Retour`) : `setCurrentStepId(prev)` ;
 *      - **clic direct sur carte complétée** : idem back.
 *
 * ⚠️ **`completedStepIds` — Set OU Array** — normalisé en `Set` via
 *    `useMemo` pour un lookup O(1). Caller peut passer un array
 *    (immutable) ou un Set (mutable).
 *
 * ⚠️ **`errorStepId` — une étape en erreur** — badge `bg-destructive`
 *    + `Alert02Icon`. L'étape reste cliquable pour permettre à
 *    l'utilisateur de corriger.
 *
 * ⚠️ **Mobile — même layout** — la timeline tient sur 375 px (36 px
 *    badge + 16 px gap = 52 px de colonne gauche, 323 px de contenu).
 *    Boutons `w-full` sur mobile. Aucune règle responsive spéciale
 *    nécessaire.
 *
 * ⚠️ **`FormSubmitButton` sur les 2 boutons primaires** :
 *      - **« Continuer »** — `isPending={false}` (jamais pending,
 *        action de navigation). Rendu identique à un `<Button>`
 *        standard. Pas d'animation fill.
 *      - **« Terminer »** — `isPending={isPending}` +
 *        `pendingLabel={t('submitting')}`. Pendant la soumission,
 *        l'animation **fill** (`FormSubmitButton` : barre
 *        indéterminée animée + spinner) s'affiche. À la fin, un
 *        checkmark momentané (350 ms) valide visuellement la
 *        transition.
 *
 * ⚠️ **`h-10` sur les boutons** — hauteur alignée sur les formulaires
 *    de gestion. Le style par défaut est arrondi et ombré; le parent
 *    peut le personnaliser via `actionButtonClassName`.
 *
 * ⚠️ **i18n — namespace `common.stepForm`** — clés utilisées :
 *      - `common.stepForm.back`       → « Retour »
 *      - `common.stepForm.next`       → « Continuer »
 *      - `common.stepForm.finish`     → « Terminer »
 *      - `common.stepForm.submitting` → « Enregistrement… »
 *      - `common.stepForm.stepOf`     → « Étape {current} sur {total} »
 *      - `common.stepForm.requiredFieldsLegend` → légende optionnelle
 *      - `common.stepForm.overallLabel` → « Progression »
 *
 * ⚠️ **A11y** :
 *      - `<ol role="list">` + chaque `<li aria-label="Étape N sur M">` ;
 *      - `<li aria-current="step">` sur l'étape courante ;
 *      - `<button aria-expanded={isCurrent} aria-controls={contentId}>`
 *        sur chaque header ;
 *      - `<motion.div role="region" aria-labelledby={headerId}>`
 *        sur le contenu déplié ;
 *      - `<span role="heading" aria-level={2}>` sur chaque titre
 *        (pas de `<h3>` dans un `<button>` — invalide HTML, d'où
 *        `role="heading"` sur le `<span>` interne) ;
 *      - Chevron/badge sont `aria-hidden` (décoratifs — l'information
 *        est portée par le titre + l'aria-label du `<li>`) ;
 *      - Le bouton pending remplace « Terminer » par « Enregistrement… »
 *        (annonce accessible).
 *
 * ⚠️ **`isPending`** — désactive tous les boutons (nav + toggle),
 *    remplace « Terminer » par « Enregistrement… » + spinner via
 *    `<FormSubmitButton>`. **N'unmount PAS** le contenu (l'utilisateur
 *    voit l'état pending sur le bouton).
 *
 * **Usage typique — register 3 étapes** :
 *
 *   ```tsx
 *   const [currentStep, setCurrentStep] = useState('identity');
 *   const [completed, setCompleted] = useState<Set<string>>(new Set());
 *
 *   <StepForm
 *     steps={[
 *       { id: 'identity', title: 'Identité',
 *         description: 'Votre nom et adresse e-mail.',
 *         content: <IdentityFields />, isValid: identityValid },
 *       { id: 'password', title: 'Mot de passe',
 *         description: 'Choisissez un mot de passe robuste.',
 *         content: <PasswordFields />, isValid: passwordValid },
 *       { id: 'consents', title: 'Consentements',
 *         description: 'CGU et Politique de confidentialité.',
 *         content: <ConsentsFields />, isValid: consentsValid },
 *     ]}
 *     currentStepId={currentStep}
 *     completedStepIds={completed}
 *     onStepChange={setCurrentStep}
 *     onComplete={() => register.mutate(values)}
 *     isPending={register.isPending}
 *   />
 *   ```
 *
 * Dépend de :
 *   - `react` (`useId`, `useMemo`, `ReactNode`)
 *   - `next-intl` (`useTranslations`)
 *   - `framer-motion` (`AnimatePresence`, `motion`)
 *   - `@hugeicons/core-free-icons` (`Alert02Icon`,
 *     `CheckmarkCircle02Icon`, `ArrowLeft01Icon`,
 *     `ArrowRight01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@/components/form/form-submit-button` (`FormSubmitButton`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/register-flow.tsx` (register 3 étapes)
 *   - `features/organizations/flows/create-organization-flow.tsx`
 *   - `features/onboarding/flows/*` (futur)
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import { useId, useMemo, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import {
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

import { FormSubmitButton } from '@/components/form/form-submit-button';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Statut d'une étape dans la timeline.
 */
type StepStatus = 'upcoming' | 'current' | 'complete' | 'error';

/**
 * Définition d'une étape.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — les steps sont
 *    consommés par les flows auth et onboarding avec des besoins
 *    différents.
 */
export interface StepFormStep {
  /** Identifiant stable (clé React + matching `currentStepId`). */
  id: string;

  /**
   * Titre de l'étape — affiché en `text-base font-semibold`.
   *
   * ⚠️ **Court** — « Identité », « Mot de passe », « Confirmation ».
   */
  title: string;

  /**
   * Description optionnelle — affichée sous le titre en `text-sm
   * text-muted-foreground`.
   *
   * ⚠️ **Une phrase** — « Votre nom et adresse e-mail. ».
   */
  description?: string;

  /**
   * Icône custom du badge — affichée **uniquement quand l'étape est
   * `current`** (remplace le numéro). Les états `complete` / `error`
   * affichent toujours leur icône dédiée.
   */
  icon?: IconSvgElement;

  /**
   * Contenu enfant de l'étape (formulaire, inputs, wizard…).
   *
   * ⚠️ **Injecté tel quel** — pas de wrapper imposé. Le composant
   *    ajoute juste le padding vertical (`pt-5`) et l'espacement
   *    interne (`space-y-6`).
   *
   * ⚠️ **La validation par champ est gérée DANS `content`** — chaque
   *    `<FormField>` porte son `error` (message traduit). Le
   *    composant `<StepForm>` n'affiche AUCUN hint agrégé.
   */
  content: ReactNode;

  /**
   * Validité de l'étape — calculée par le parent.
   *
   * ⚠️ **Contrôle le bouton « Continuer » / « Terminer »** —
   *    `isValid !== true` bloque l'action. Si `onValidationAttempt`
   *    est défini, le clic informe le parent au lieu de désactiver le
   *    bouton, afin qu'il puisse afficher les erreurs de l'étape.
   *
   * ⚠️ **Ne contrôle PAS de hint** — la validation par champ est
   *    déléguée à chaque `<FormField error>`. Pas de message agrégé.
   */
  isValid?: boolean;
}

/**
 * Props du `<StepForm>`.
 */
export interface StepFormProps {
  /** Liste des étapes (au moins 1). */
  steps: StepFormStep[];

  /** Affiche la légende i18n des champs obligatoires au-dessus des étapes. */
  showRequiredFieldsLegend?: boolean;

  /** ID de l'étape actuellement ouverte. */
  currentStepId: string;

  /** IDs des étapes déjà validées — Set OU Array. */
  completedStepIds: ReadonlySet<string> | readonly string[];

  /** Callback quand l'utilisateur change d'étape. */
  onStepChange: (stepId: string) => void;

  /**
   * Appelé quand l'utilisateur tente d'avancer sur une étape invalide.
   * Sans ce callback, les actions invalides restent désactivées.
   */
  onValidationAttempt?: (stepId: string) => void;

  /** Callback quand l'utilisateur clique « Terminer » sur la dernière étape. */
  onComplete?: () => void | Promise<void>;

  /** `true` pendant la mutation finale. */
  isPending?: boolean;

  /** ID de l'étape en erreur — affiche `Alert02Icon` sur le badge. */
  errorStepId?: string;

  /** Classe CSS additionnelle sur le `<ol>` racine. */
  className?: string;

  /** Classes additionnelles des boutons Retour, Continuer et Terminer. */
  actionButtonClassName?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Tailles de badge par statut.
 *
 * ⚠️ **Effet « boule qui remonte »** — la transition `upcoming` (10 px)
 *    → `current` (36 px) est spectaculaire : le badge grossit de
 *    3.6× et remonte de 4 px. Combiné au spring overshoot, l'effet
 *    est net et satisfaisant.
 */
const BADGE_SIZES: Record<StepStatus, number> = {
  upcoming: 10,
  complete: 22,
  current: 36,
  error: 26,
};

/**
 * Transitions du collapse/expand du contenu.
 */
const CONTENT_TRANSITION = {
  height: { duration: 0.28, ease: 'easeInOut' as const },
  opacity: { duration: 0.2, ease: 'easeOut' as const },
  y: { duration: 0.24, ease: 'easeOut' as const },
};

/**
 * Transition du badge (scale + rise). Spring avec léger overshoot.
 */
const BADGE_TRANSITION = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 25,
  mass: 0.8,
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Wizard vertical en timeline — sans card, badges progressifs,
 * collapse fluide.
 *
 * @example Register 3 étapes
 *   ```tsx
 *   <StepForm
 *     steps={[
 *       { id: 'identity', title: 'Identité', description: '…',
 *         content: <IdentityFields />, isValid: identityValid },
 *       { id: 'password', title: 'Mot de passe',
 *         content: <PasswordFields />, isValid: passwordValid },
 *       { id: 'consents', title: 'Consentements',
 *         content: <ConsentsFields />, isValid: consentsValid },
 *     ]}
 *     currentStepId={currentStep}
 *     completedStepIds={completed}
 *     onStepChange={setCurrentStep}
 *     onComplete={() => register.mutate(values)}
 *     isPending={register.isPending}
 *   />
 *   ```
 */
export function StepForm({
  steps,
  showRequiredFieldsLegend = false,
  currentStepId,
  completedStepIds,
  onStepChange,
  onValidationAttempt,
  onComplete,
  isPending = false,
  errorStepId,
  className,
  actionButtonClassName,
}: StepFormProps) {
  const t = useTranslations('common.stepForm');
  const baseId = useId();

  const completed = useMemo(
    () => (completedStepIds instanceof Set ? completedStepIds : new Set(completedStepIds)),
    [completedStepIds],
  );

  if (steps.length === 0) return null;

  return (
    <>
      {showRequiredFieldsLegend && (
        <p className="text-muted-foreground mb-4 text-right text-sm">
          <span className="text-destructive mr-1" aria-hidden="true">
            *
          </span>
          {t('requiredFieldsLegend')}
        </p>
      )}
      <ol
        className={cn('flex w-full flex-col', className)}
        role="list"
        aria-label={t('overallLabel')}
      >
        {steps.map((step, index) => {
          const isCurrent = step.id === currentStepId;
          const isCompleted = completed.has(step.id);
          const isError = step.id === errorStepId;
          const isFirst = index === 0;
          const isLast = index === steps.length - 1;

          const status: StepStatus = isError
            ? 'error'
            : isCurrent
              ? 'current'
              : isCompleted
                ? 'complete'
                : 'upcoming';

          const canExpand = isCurrent || isCompleted || isError;
          const canAdvance = step.isValid === true;
          const canAttemptAdvance = canAdvance || onValidationAttempt !== undefined;

          const prevStep = !isFirst ? steps[index - 1] : null;
          const nextStep = !isLast ? steps[index + 1] : null;

          const headerId = `${baseId}-step-${step.id}-header`;
          const contentId = `${baseId}-step-${step.id}-content`;

          return (
            <li
              key={step.id}
              aria-label={t('stepOf', { current: index + 1, total: steps.length })}
              aria-current={isCurrent ? 'step' : undefined}
              className="flex gap-4"
            >
              {/* ══════════════════════════════════════════════════════
               *  TIMELINE COLUMN — badge + connector
               * ══════════════════════════════════════════════════════ */}
              <div className="flex flex-col items-center">
                {/* Badge slot — taille fixe pour éviter les layout shifts */}
                <div className="flex h-9 w-9 shrink-0 items-center justify-center">
                  <TimelineBadge status={status} index={index} icon={step.icon} />
                </div>

                {/* Connector — stretch to fill content height (sauf dernière).
                 * Colore en `bg-primary` quand l'étape est complete →
                 * effet « la ligne se remplit au fur et à mesure ». */}
                {!isLast && (
                  <div
                    className={cn(
                      'mt-1.5 min-h-6 w-0.5 flex-1 transition-colors duration-300',
                      isCompleted ? 'bg-primary' : 'bg-border',
                    )}
                    aria-hidden
                  />
                )}
              </div>

              {/* ══════════════════════════════════════════════════════
               *  CONTENT COLUMN — header + collapsible content
               * ══════════════════════════════════════════════════════ */}
              <div className={cn('min-w-0 flex-1', isLast ? 'pb-0' : 'pb-8')}>
                {/* ── Header (clickable) ─────────────────────────────── */}
                <button
                  type="button"
                  id={headerId}
                  onClick={() => canExpand && !isPending && onStepChange(step.id)}
                  disabled={!canExpand || isPending}
                  aria-expanded={isCurrent}
                  aria-controls={isCurrent ? contentId : undefined}
                  className={cn(
                    'group flex w-full flex-col items-start gap-0.5 pt-1.5 text-left transition-colors',
                    'focus-visible:outline-none',
                    canExpand && !isPending && 'cursor-pointer',
                    !canExpand && 'cursor-default',
                  )}
                >
                  <span
                    role="heading"
                    aria-level={2}
                    className={cn(
                      'text-base font-semibold transition-colors',
                      status === 'current' && 'text-foreground',
                      status === 'complete' && 'text-foreground/70',
                      status === 'error' && 'text-destructive',
                      status === 'upcoming' && 'text-muted-foreground',
                    )}
                  >
                    {step.title}
                  </span>
                  {step.description && (
                    <span
                      className={cn(
                        'text-sm transition-colors',
                        status === 'current' ? 'text-muted-foreground' : 'text-muted-foreground/70',
                      )}
                    >
                      {step.description}
                    </span>
                  )}
                </button>

                {/* ── Collapsible content ────────────────────────────── */}
                <AnimatePresence initial={false}>
                  {isCurrent && (
                    <motion.div
                      key="content"
                      id={contentId}
                      role="region"
                      aria-labelledby={headerId}
                      initial={{ height: 0, opacity: 0, y: -8 }}
                      animate={{ height: 'auto', opacity: 1, y: 0 }}
                      exit={{ height: 0, opacity: 0, y: -8 }}
                      transition={CONTENT_TRANSITION}
                      className="overflow-hidden"
                    >
                      <div className="space-y-6 pt-5">
                        {/* Contenu injecté — la validation par champ
                         * est gérée DANS `step.content` (chaque
                         * `<FormField error>` porte son message). */}
                        {step.content}

                        {/* ── Navigation — boutons h-10 ──────────────── */}
                        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-end">
                          {/* Retour (sauf première étape) */}
                          {prevStep ? (
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => onStepChange(prevStep.id)}
                              disabled={isPending}
                              className={cn(
                                'h-10 w-full rounded-full shadow-sm transition-shadow hover:shadow-md sm:w-auto',
                                actionButtonClassName,
                              )}
                            >
                              <HugeiconsIcon
                                icon={ArrowLeft01Icon}
                                className="size-4"
                                aria-hidden="true"
                              />
                              {t('back')}
                            </Button>
                          ) : (
                            <span aria-hidden className="hidden sm:block" />
                          )}

                          {/* Continuer OU Terminer */}
                          {isLast ? (
                            <FormSubmitButton
                              type="button"
                              isPending={isPending}
                              pendingLabel={t('submitting')}
                              onClick={() => {
                                if (!canAdvance) {
                                  onValidationAttempt?.(step.id);
                                  return;
                                }
                                onComplete?.();
                              }}
                              disabled={!canAttemptAdvance || isPending}
                              className={cn(
                                'h-10 w-full rounded-full text-base font-medium shadow-sm transition-shadow hover:shadow-md sm:w-auto',
                                actionButtonClassName,
                              )}
                            >
                              {t('finish')}
                              <HugeiconsIcon
                                icon={ArrowRight01Icon}
                                className="size-4"
                                aria-hidden="true"
                              />
                            </FormSubmitButton>
                          ) : (
                            <FormSubmitButton
                              type="button"
                              isPending={false}
                              onClick={() => {
                                if (!canAdvance) {
                                  onValidationAttempt?.(step.id);
                                  return;
                                }
                                if (nextStep) onStepChange(nextStep.id);
                              }}
                              disabled={!canAttemptAdvance || isPending}
                              className={cn(
                                'h-10 w-full rounded-full text-base font-medium shadow-sm transition-shadow hover:shadow-md sm:w-auto',
                                actionButtonClassName,
                              )}
                            >
                              {t('next')}
                              <HugeiconsIcon
                                icon={ArrowRight01Icon}
                                className="size-4"
                                aria-hidden="true"
                              />
                            </FormSubmitButton>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

StepForm.displayName = 'StepForm';

// ════════════════════════════════════════════════════════════════════════════
// TimelineBadge — sous-composant interne
// ════════════════════════════════════════════════════════════════════════════

/**
 * Badge circulaire animé — grandit/remonte quand l'étape devient
 * courante.
 *
 * ⚠️ **Tailles** — `upcoming` 10 px, `complete` 22 px, `current`
 *    36 px, `error` 26 px. La transition entre états anime
 *    `width` + `height` + `y` via un spring overshoot léger.
 *
 * ⚠️ **Contenu** — numéro (current), checkmark (complete),
 *    alerte (error), icône custom (current + `icon` prop).
 *
 * ⚠️ **`aria-hidden`** — décoratif. L'information accessible est
 *    portée par le titre (`role="heading"`) et l'`aria-label` du
 *    `<li>`.
 */
function TimelineBadge({
  status,
  index,
  icon,
}: {
  status: StepStatus;
  index: number;
  icon?: IconSvgElement;
}) {
  const size = BADGE_SIZES[status];
  const yOffset = status === 'current' ? -4 : 0;

  const content =
    status === 'error' ? (
      <HugeiconsIcon
        icon={Alert02Icon}
        className="text-destructive-foreground size-3.5"
        aria-hidden="true"
      />
    ) : status === 'complete' ? (
      <HugeiconsIcon
        icon={CheckmarkCircle02Icon}
        className="text-primary-foreground size-3"
        aria-hidden="true"
      />
    ) : status === 'current' && icon ? (
      <HugeiconsIcon icon={icon} className="text-primary-foreground size-4" aria-hidden="true" />
    ) : status === 'current' ? (
      <span className="text-primary-foreground text-sm font-semibold tabular-nums">
        {index + 1}
      </span>
    ) : null;

  return (
    <motion.div
      initial={false}
      animate={{
        width: size,
        height: size,
        y: yOffset,
      }}
      transition={BADGE_TRANSITION}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full transition-colors',
        status === 'current' &&
          'bg-primary ring-primary/30 ring-offset-background shadow-sm ring-4 ring-offset-2',
        status === 'complete' && 'bg-primary',
        status === 'error' && 'bg-destructive',
        status === 'upcoming' && 'bg-border',
      )}
      aria-hidden="true"
    >
      {content}
    </motion.div>
  );
}
