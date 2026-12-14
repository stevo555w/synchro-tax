/**
 * Rôle : **Indicateur de progression multi-étapes** — affiche une
 * séquence numérotée (ou iconifiée) avec connecteurs, statut par
 * étape (`complete` / `current` / `upcoming` / `error`) et deux
 * orientations. Composant central réutilisé par :
 *   - les forms auth multi-étapes (password-reset 3 étapes,
 *     register 3-4 étapes) — **variant `horizontal` en haut du form** ;
 *   - les wizards / onboarding (`/o/:id/setup`, `/register/step-2`) —
 *     **variant `vertical`** dans la colonne latérale ;
 *   - les timelines de progression (statuts de commande, KYC).
 *
 * **2 orientations** :
 *
 *   1. **`orientation="horizontal"`** (défaut) — row de cercles avec
 *      connecteurs horizontaux, labels centrés sous chaque cercle.
 *      Idéal en **haut de form** (largeur pleine, hauteur compacte,
 *      aligné avec le pattern SaaS moderne). Le form empile
 *      `<StepIndicator />` puis `<header>` puis `<fields>`.
 *
 *   2. **`orientation="vertical"`** — colonne de cercles avec
 *      connecteurs verticaux à gauche, labels + descriptions à
 *      droite. Idéal en **sidebar d'onboarding** (hauteur pleine,
 *      descriptions lisibles, progression détaillée).
 *
 * **3 tailles** :
 *
 *   - **`size="sm"`** — cercle `size-6`, label `text-xs`, connecteur
 *     `h-px`. Pour les forms denses (password-reset en auth) ;
 *   - **`size="md"`** (défaut) — cercle `size-8`, label `text-sm`,
 *     connecteur `h-0.5`. Standard app ;
 *   - **`size="lg"`** — cercle `size-10`, label `text-base`,
 *     connecteur `h-0.5`. Marketing, onboarding full-page.
 *
 * ⚠️ **Status par étape** — dérivés du `currentStep` (index ou id) :
 *      - `index < currentIndex` → **`'complete'`** (cercle
 *        `bg-primary`, icône `CheckmarkCircle02Icon`) ;
 *      - `index === currentIndex` → **`'current'`** (cercle
 *        `bg-primary`, ring `ring-2 ring-primary/30 ring-offset-2`
 *        pour signaler la position active, numéro ou `step.icon`) ;
 *      - `index > currentIndex` → **`'upcoming'`** (cercle
 *        `bg-muted text-muted-foreground border border-border`,
 *        numéro) ;
 *      - `errorStep` explicite → **`'error'`** (cercle
 *        `bg-destructive`, icône `Alert02Icon`). Utile pour signaler
 *        une étape en échec (validation backend, upload KO).
 *    L'`aria-current="step"` est porté par le `<li>` de l'étape
 *    courante — les lecteurs d'écran annoncent « Étape actuelle ».
 *
 * ⚠️ **Connecteurs colorés** — chaque connecteur hérite du statut de
 *    son voisin :
 *      - connecteur gauche de l'étape N = `bg-primary` si N-1 est
 *        `complete`, sinon `bg-border` ;
 *      - connecteur droit de l'étape N = `bg-primary` si N est
 *        `complete`, sinon `bg-border`.
 *    Résultat visuel : une ligne continue `bg-primary` jusqu'à
 *    l'étape courante, puis `bg-border` après. Aucun « trou »
 *    visuel entre les segments.
 *
 * ⚠️ **`clickable` + `onStepClick`** — par défaut, les étapes sont
 *    de simples `<span>` (non interactives, accessibles, pas de
 *    focus trap). Pour les wizards où l'utilisateur peut revenir en
 *    arrière, passer `clickable` + `onStepClick`. Chaque cercle
 *    devient un `<button>` avec `aria-label` contextuel
 *    (« Aller à l'étape 2 : Vérification ») et focus visible
 *    (`focus-visible:ring-2`).
 *
 * ⚠️ **Icônes par étape** — `step.icon` (hugeicons) est affiché
 *    **uniquement quand l'étape est `'current'`** (les étapes
 *    `complete` affichent toujours le checkmark, `upcoming` affiche
 *    le numéro). Permet un rendu unique par étape courante sans
 *    dupliquer les icônes sur toutes les positions.
 *
 * ⚠️ **A11y** — le `<ol>` natif porte la sémantique de liste
 *    ordonnée. Chaque `<li>` porte l'`aria-current="step"` si
 *    courant. Le cercle est `aria-hidden` si le label est visible
 *    (le label porte l'information). Si `showLabels=false`, le
 *    cercle porte un `aria-label` (« Étape 1 sur 3 : Demande »).
 *    Aucun `role` custom — le `<ol>` + `<li>` natifs sont
 *    correctement annoncés.
 *
 * ⚠️ **RSC-safe** — `'use client'` requis UNIQUEMENT si
 *    `clickable && onStepClick` (event handler). Le composant ne
 *    l'impose pas — il peut être consommé en RSC si les étapes
 *    sont statiques. En pratique les forms auth sont client → pas
 *    de coût additionnel. Le fichier est marqué `'use client'`
 *    globalement pour simplifier les imports.
 *
 * ⚠️ **Tokens uniquement** — `bg-primary`, `bg-muted`,
 *    `bg-destructive`, `text-primary`, `text-muted-foreground`,
 *    `text-destructive`, `border-border`, `ring-primary/30`. Zéro
 *    hex — le dark mode bascule automatiquement.
 *
 * Dépend de :
 *   - `react` (`Fragment`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `Alert02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/auth/forgot-password-form.tsx` —
 *     `orientation="horizontal" size="sm"` `currentStep="request"`
 *   - `components/auth/verify-reset-code-form.tsx` —
 *     `orientation="horizontal" size="sm"` `currentStep="verify"`
 *   - `components/auth/reset-password-form.tsx` —
 *     `orientation="horizontal" size="sm"` `currentStep="newPassword"`
 *   - `components/auth/register-form.tsx` — 3 étapes d'onboarding
 *   - `features/organizations/flows/create-organization-flow.tsx` —
 *     `orientation="vertical" size="md"`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

'use client';

import { Fragment } from 'react';

import { Alert02Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Statut visuel d'une étape.
 *
 *   - `'complete'` — l'utilisateur a terminé cette étape (checkmark) ;
 *   - `'current'` — étape en cours (numéro ou icône custom + ring) ;
 *   - `'upcoming'` — étape future (numéro, muted) ;
 *   - `'error'` — étape en échec (icône alerte + destructive).
 */
export type StepIndicatorStatus = 'complete' | 'current' | 'upcoming' | 'error';

/**
 * Orientation du composant.
 */
export type StepIndicatorOrientation = 'horizontal' | 'vertical';

/**
 * Taille du composant (impacte cercle, label et connecteur).
 */
export type StepIndicatorSize = 'sm' | 'md' | 'lg';

/**
 * Définition d'une étape.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — les steps sont
 *    consommés par les forms et les wizards.
 */
export interface StepIndicatorStep {
  /** Identifiant stable (clé React + matching `currentStep`). */
  id: string;
  /** Label affiché sous (horizontal) ou à côté (vertical) du cercle. */
  label: string;
  /** Description optionnelle (uniquement rendue en vertical + `showDescriptions`). */
  description?: string;
  /** Icône custom affichée quand `status === 'current'` (remplace le numéro). */
  icon?: IconSvgElement;
}

/**
 * Props du `<StepIndicator>`.
 */
export interface StepIndicatorProps {
  /** Liste des étapes (au moins 2). */
  steps: StepIndicatorStep[];

  /**
   * Étape courante — index (0-based) OU id.
   *
   * ⚠️ **Id recommandé** — `currentStep="verify"` est plus lisible
   *    et plus résistant au refactor (ajouter une étape au milieu
   *    ne casse pas les positions). Index accepté pour les cas
   *    dynamiques (wizard stateful par index).
   */
  currentStep: number | string;

  /** Orientation (défaut `'horizontal'`). */
  orientation?: StepIndicatorOrientation;

  /** Taille (défaut `'md'`). */
  size?: StepIndicatorSize;

  /**
   * Afficher les labels (défaut `true`). Passer `false` pour une
   * barre de progression visuelle pure (cercles + connecteurs
   * uniquement, avec `aria-label` sr-only sur chaque cercle).
   */
  showLabels?: boolean;

  /**
   * Afficher les descriptions (défaut `false`). Ignoré en
   * `orientation="horizontal"`. En `vertical`, aligne chaque
   * description sous son label.
   */
  showDescriptions?: boolean;

  /**
   * Étapes cliquables (défaut `false`). Chaque cercle devient un
   * `<button>` avec focus visible. Nécessite `onStepClick`.
   */
  clickable?: boolean;

  /**
   * Callback de clic sur une étape (uniquement si `clickable`).
   * Reçoit la `StepIndicatorStep` + l'index. Utile pour les
   * wizards « retour à l'étape précédente ».
   */
  onStepClick?: (step: StepIndicatorStep, index: number) => void;

  /**
   * Étape en erreur (index OU id). Rend le cercle en
   * `bg-destructive` avec `Alert02Icon`. Priorité sur les autres
   * statuts pour cette étape.
   */
  errorStep?: number | string;

  /** Classe CSS additionnelle sur le `<ol>` racine. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Classes par taille — cercle, icône, numéro, label, connecteur.
 */
const SIZE_CLASSES: Record<
  StepIndicatorSize,
  {
    circle: string;
    icon: string;
    number: string;
    label: string;
    connector: string;
  }
> = {
  sm: {
    circle: 'size-6',
    icon: 'size-3',
    number: 'text-[10px]',
    label: 'text-xs',
    connector: 'h-px',
  },
  md: {
    circle: 'size-8',
    icon: 'size-4',
    number: 'text-xs',
    label: 'text-sm',
    connector: 'h-0.5',
  },
  lg: {
    circle: 'size-10',
    icon: 'size-5',
    number: 'text-sm',
    label: 'text-base',
    connector: 'h-0.5',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Couleur de texte du label selon le statut.
 * @internal
 */
function labelColorClass(status: StepIndicatorStatus): string {
  switch (status) {
    case 'current':
      return 'text-primary';
    case 'complete':
      return 'text-foreground';
    case 'error':
      return 'text-destructive';
    case 'upcoming':
    default:
      return 'text-muted-foreground';
  }
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Indicateur de progression multi-étapes — horizontal (forms) ou
 * vertical (wizard sidebar).
 *
 * @example Password reset — étape 2 (vérification du code)
 *   ```tsx
 *   <StepIndicator
 *     steps={[
 *       { id: 'request', label: 'Demande' },
 *       { id: 'verify', label: 'Vérification' },
 *       { id: 'newPassword', label: 'Nouveau mot de passe' },
 *     ]}
 *     currentStep="verify"
 *     orientation="horizontal"
 *     size="sm"
 *   />
 *   ```
 *
 * @example Wizard vertical (onboarding)
 *   ```tsx
 *   <StepIndicator
 *     steps={[
 *       { id: 'profile', label: 'Profil', description: 'Nom et email' },
 *       { id: 'verify', label: 'Vérification', description: 'Code OTP' },
 *       { id: 'org', label: 'Organisation', description: 'Créer une org' },
 *     ]}
 *     currentStep="verify"
 *     orientation="vertical"
 *     size="md"
 *     showDescriptions
 *   />
 *   ```
 *
 * @example Wizard avec navigation retour
 *   ```tsx
 *   <StepIndicator
 *     steps={steps}
 *     currentStep={current}
 *     clickable
 *     onStepClick={(step, i) => setCurrent(i)}
 *   />
 *   ```
 */
export function StepIndicator({
  steps,
  currentStep,
  orientation = 'horizontal',
  size = 'md',
  showLabels = true,
  showDescriptions = false,
  clickable = false,
  onStepClick,
  errorStep,
  className,
}: StepIndicatorProps) {
  // ── Résolution des index ──────────────────────────────────────────
  const currentIndex =
    typeof currentStep === 'number' ? currentStep : steps.findIndex((s) => s.id === currentStep);

  const errorIndex =
    errorStep === undefined
      ? -1
      : typeof errorStep === 'number'
        ? errorStep
        : steps.findIndex((s) => s.id === errorStep);

  const styles = SIZE_CLASSES[size];

  // ── Statut d'une étape ────────────────────────────────────────────
  const getStatus = (index: number): StepIndicatorStatus => {
    if (index === errorIndex) return 'error';
    if (index < currentIndex) return 'complete';
    if (index === currentIndex) return 'current';
    return 'upcoming';
  };

  // ── Rendu du cercle (numéro / checkmark / alerte / icône) ─────────
  const renderCircle = (step: StepIndicatorStep, index: number, status: StepIndicatorStatus) => {
    const circleContent =
      status === 'complete' ? (
        <HugeiconsIcon icon={CheckmarkCircle02Icon} className={styles.icon} aria-hidden="true" />
      ) : status === 'error' ? (
        <HugeiconsIcon icon={Alert02Icon} className={styles.icon} aria-hidden="true" />
      ) : status === 'current' && step.icon ? (
        <HugeiconsIcon icon={step.icon} className={styles.icon} aria-hidden="true" />
      ) : (
        <span className={cn('font-semibold tabular-nums', styles.number)}>{index + 1}</span>
      );

    const circleClasses = cn(
      'flex shrink-0 items-center justify-center rounded-full font-semibold transition-all',
      styles.circle,
      status === 'complete' && 'bg-primary text-primary-foreground',
      status === 'current' &&
        'bg-primary text-primary-foreground ring-2 ring-primary/30 ring-offset-2 ring-offset-background',
      status === 'error' && 'bg-destructive text-destructive-foreground',
      status === 'upcoming' && 'bg-muted text-muted-foreground border border-border',
    );

    if (clickable && onStepClick) {
      return (
        <button
          type="button"
          onClick={() => onStepClick(step, index)}
          aria-label={
            status === 'current'
              ? `Étape actuelle ${index + 1} : ${step.label}`
              : `Aller à l'étape ${index + 1} : ${step.label}`
          }
          className={cn(
            circleClasses,
            'focus-visible:ring-ring cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
          )}
        >
          {circleContent}
        </button>
      );
    }

    return (
      <span className={circleClasses}>
        {circleContent}
        {!showLabels && (
          <span className="sr-only">
            Étape {index + 1} : {step.label}
          </span>
        )}
      </span>
    );
  };

  // ════════════════════════════════════════════════════════════════════
  // HORIZONTAL
  // ════════════════════════════════════════════════════════════════════
  if (orientation === 'horizontal') {
    return (
      <ol className={cn('flex w-full items-start', className)} role="list">
        {steps.map((step, index) => {
          const status = getStatus(index);
          const isFirst = index === 0;
          const isLast = index === steps.length - 1;
          const leftActive = !isFirst && getStatus(index - 1) === 'complete';
          const rightActive = !isLast && status === 'complete';

          return (
            <Fragment key={step.id}>
              <li
                className="flex flex-1 flex-col items-center gap-2"
                aria-current={status === 'current' ? 'step' : undefined}
              >
                <div className="flex w-full items-center">
                  <span
                    className={cn(
                      'flex-1',
                      styles.connector,
                      isFirst && 'invisible',
                      leftActive ? 'bg-primary' : 'bg-border',
                    )}
                    aria-hidden="true"
                  />
                  {renderCircle(step, index, status)}
                  <span
                    className={cn(
                      'flex-1',
                      styles.connector,
                      isLast && 'invisible',
                      rightActive ? 'bg-primary' : 'bg-border',
                    )}
                    aria-hidden="true"
                  />
                </div>
                {showLabels && (
                  <span
                    className={cn(
                      'text-center font-medium transition-colors',
                      styles.label,
                      labelColorClass(status),
                    )}
                  >
                    {step.label}
                  </span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    );
  }

  // ════════════════════════════════════════════════════════════════════
  // VERTICAL
  // ════════════════════════════════════════════════════════════════════
  return (
    <ol className={cn('flex flex-col', className)} role="list">
      {steps.map((step, index) => {
        const status = getStatus(index);
        const isLast = index === steps.length - 1;

        return (
          <li
            key={step.id}
            className="flex gap-3"
            aria-current={status === 'current' ? 'step' : undefined}
          >
            {/* Colonne gauche : cercle + connecteur vertical */}
            <div className="flex flex-col items-center">
              {renderCircle(step, index, status)}
              {!isLast && (
                <span
                  className={cn(
                    'my-1 w-0.5 flex-1',
                    'min-h-8',
                    status === 'complete' ? 'bg-primary' : 'bg-border',
                  )}
                  aria-hidden="true"
                />
              )}
            </div>

            {/* Colonne droite : label + description */}
            {showLabels && (
              <div className={cn('flex-1 pb-6', isLast && 'pb-0')}>
                <span
                  className={cn(
                    'block font-medium transition-colors',
                    styles.label,
                    labelColorClass(status),
                  )}
                >
                  {step.label}
                </span>
                {showDescriptions && step.description && (
                  <span className="text-muted-foreground mt-1 block text-xs leading-5">
                    {step.description}
                  </span>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

StepIndicator.displayName = 'StepIndicator';
