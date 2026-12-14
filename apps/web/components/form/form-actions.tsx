/**
 * Rôle : Rangée de boutons d'action en bas d'un formulaire — submit
 * primaire (avec icône) + cancel secondaire (avec icône optionnelle)
 * + slot `children` libre pour un lien secondaire (ex. « Créer un
 * compte », mention légale).
 *
 * **2 modes de layout** :
 *
 *   1. **`fullWidth=false` (défaut)** — classique shadcn :
 *      - Mobile (`< sm`) : empilé verticalement (children en bas,
 *        boutons au-dessus) ;
 *      - Desktop (`≥ sm`) : `justify-between` — children à gauche,
 *        boutons à droite (`sm:ml-auto`).
 *      Pour les forms où le CTA est secondaire (paramètres, édition).
 *
 *   2. **`fullWidth=true`** — futuriste auth : le CTA primaire prend
 *      TOUTE la largeur, à tous les breakpoints. Les `children`
 *      (lien inscription, mention légale) apparaissent **en dessous**,
 *      centrés. Pas de `sm:ml-auto`. Pour les forms auth (login,
 *      register, reset, mfa) où le CTA est l'action principale.
 *
 * ⚠️ **Icônes sur les boutons** — deux props indépendantes :
 *      - **`submitIcon`** — icône à gauche du label submit. `undefined`
 *        (défaut) → `ArrowRight01Icon` (flèche « continuer »).
 *        `null` → aucune icône. `IconSvgElement` → icône custom
 *        (`CheckmarkCircle02Icon` pour « Confirmer », `Delete02Icon`
 *        pour « Supprimer », `LogInIcon` pour « Se connecter »…).
 *      - **`cancelIcon`** — icône à gauche du label cancel.
 *        `undefined` (défaut) → aucune icône (bouton outline sobre).
 *        `null` → idem. `IconSvgElement` → icône custom
 *        (`Cancel01Icon`, `ArrowLeft01Icon`…).
 *
 *    ⚠️ **`undefined` vs `null`** — `undefined` = « je n'ai pas
 *       d'avis, utilise ton défaut » ; `null` = « je veux
 *       explicitement aucune icône ». Distinction utile pour
 *       `submitIcon={null}` sur les boutons « Annuler » transformés
 *       en action primaire (ex. `onCancel` + `submitIcon={null}`).
 *
 *    ⚠️ **Pendant `isPending`** — l'icône submit est remplacée par
 *       un spinner et le bouton affiche un remplissage animé jusqu'à
 *       la fin de la mutation.
 *
 * ⚠️ **`submitClassName`** — classes additionnelles sur le bouton
 *    submit uniquement (pas les children, pas le cancel). Permet
 *    d'appliquer la hauteur custom (`h-12`), le radius
 *    (`rounded-full`) et l'ombre (`shadow-sm hover:shadow-md`) sans
 *    toucher au layout.
 *    ⚠️ Ne PAS utiliser `submitClassName="w-full"` en mode non
 *    fullWidth — conflit avec `sm:w-auto`. Utiliser `fullWidth` à la
 *    place.
 *
 * ⚠️ **`cancelClassName`** — classes additionnelles sur le bouton
 *    d'annulation uniquement.
 *
 * ⚠️ **`isPending` gèle TOUS les boutons** — y compris le cancel.
 *    Évite un cancel-during-submit qui laisserait la mutation
 *    orpheline.
 *
 * ⚠️ **`disabled` vs `isPending`** — `disabled` = blocage externe
 *    (par exemple challenge expiré). Pour les erreurs de saisie,
 *    laisser le bouton actif afin que le handler affiche les erreurs
 *    localisées. `isPending` = mutation en cours (spinner + disable).
 *
 * ⚠️ **A11y** — chaque `HugeiconsIcon` d'action porte
 *    `aria-hidden="true"` (le label texte du bouton suffit). Le
 *    spinner pending porte aussi `aria-hidden` (le `pendingLabel`
 *    annonce le statut aux lecteurs d'écran).
 *
 * ⚠️ **Soumission d'un formulaire long** — le haut du formulaire est
 *    ramené dans la zone visible à chaque soumission, afin que l'état
 *    du formulaire soit immédiatement visible.
 *
 * Dépend de :
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `components/form/form-submit-button` (`FormSubmitButton`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@hugeicons/core-free-icons` (`ArrowRight01Icon` défaut submit)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/auth/login-form.tsx`
 *   - `components/auth/register-form.tsx`
 *   - `components/auth/password-reset-form.tsx`
 *   - `components/auth/mfa-challenge-form.tsx`
 *   - `components/auth/verify-form.tsx`
 *   - Tout form auth
 */

'use client';

import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';

import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';
import { FormSubmitButton } from './form-submit-button';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<FormActions>`.
 */
export interface FormActionsProps {
  /** Libellé du bouton primaire. */
  submitLabel: string;
  /**
   * Libellé affiché pendant la soumission (défaut : `submitLabel`).
   * Typiquement une forme gérondive — « Connexion… », « Création… ».
   */
  pendingLabel?: string;
  /** `true` pendant la mutation — désactive les boutons + spinner. */
  isPending?: boolean;
  /**
   * Callback du bouton cancel (affiché uniquement si fourni).
   * `onCancel={undefined}` → pas de bouton cancel (layout simplifié).
   */
  onCancel?: () => void;
  /** Libellé du bouton cancel (défaut `'Annuler'`). */
  cancelLabel?: string;
  /**
   * Bouton submit désactivé indépendamment de `isPending` pour une
   * condition externe (ex. challenge expiré). Pour les champs requis
   * avec erreurs inline, laisser le submit actif afin que le handler
   * puisse afficher les messages et focaliser le premier champ invalide.
   */
  disabled?: boolean;
  /**
   * Slot libre rendu à côté des boutons — typiquement un lien
   * inscription / mention légale. En `fullWidth=true`, il apparaît
   * EN DESSOUS du bouton submit (centré). En `fullWidth=false`, il
   * apparaît à GAUCHE du bouton sur desktop, en dessous sur mobile.
   */
  children?: ReactNode;
  /** Classe CSS additionnelle sur le conteneur racine. */
  className?: string;
  /**
   * `true` = boutons pleine largeur sur mobile uniquement
   * (défaut). Ignoré si `fullWidth=true` (qui force full partout).
   */
  fullWidthOnMobile?: boolean;
  /**
   * `true` = bouton primaire **pleine largeur à tous les
   * breakpoints** (override `fullWidthOnMobile`). Pour les forms
   * auth futuristes.
   */
  fullWidth?: boolean;
  /**
   * Classes additionnelles sur le bouton submit uniquement —
   * `h-12 rounded-md text-base font-medium shadow-sm …`.
   */
  submitClassName?: string;
  /** Classes additionnelles sur le bouton d'annulation uniquement. */
  cancelClassName?: string;
  /**
   * Icône à gauche du label submit (remplacée par le spinner
   * pendant `isPending`).
   *
   *   - `undefined` (défaut) → `ArrowRight01Icon` (flèche « continuer ») ;
   *   - `null` → aucune icône ;
   *   - `IconSvgElement` → icône custom (CheckmarkCircle02Icon,
   *     Delete02Icon, LogInIcon…).
   */
  submitIcon?: IconSvgElement | null;
  /**
   * Icône à gauche du label cancel.
   *
   *   - `undefined` (défaut) → aucune icône ;
   *   - `null` → aucune icône ;
   *   - `IconSvgElement` → icône custom (Cancel01Icon, ArrowLeft01Icon…).
   */
  cancelIcon?: IconSvgElement | null;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Rangée de boutons d'action en bas d'un formulaire — avec icônes.
 *
 * @example Login simple (icône flèche par défaut)
 *   ```tsx
 *   <FormActions
 *     submitLabel="Se connecter"
 *     pendingLabel="Connexion…"
 *     isPending={login.isPending}
 *   />
 *   // → [Se connecter →]  (pendant pending : [⟳ Connexion…])
 *   ```
 *
 * @example Submit avec icône custom (checkmark)
 *   ```tsx
 *   import { CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
 *
 *   <FormActions
 *     submitLabel="Confirmer la commande"
 *     submitIcon={CheckmarkCircle02Icon}
 *     isPending={mutation.isPending}
 *   />
 *   // → [✓ Confirmer la commande]
 *   ```
 *
 * @example Submit sans icône (action neutre)
 *   ```tsx
 *   <FormActions
 *     submitLabel="Enregistrer"
 *     submitIcon={null}
 *   />
 *   // → [Enregistrer]
 *   ```
 *
 * @example Cancel avec icône retour
 *   ```tsx
 *   import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
 *
 *   <FormActions
 *     submitLabel="Continuer"
 *     onCancel={() => router.back()}
 *     cancelLabel="Retour"
 *     cancelIcon={ArrowLeft01Icon}
 *   />
 *   // → [← Retour] [Continuer →]
 *   ```
 *
 * @example Full width futuriste (login)
 *   ```tsx
 *   <FormActions
 *     submitLabel="Se connecter"
 *     pendingLabel="Connexion…"
 *     isPending={isPending}
 *     fullWidth
 *     submitClassName="h-12 rounded-md text-base font-medium shadow-sm hover:shadow-md transition-shadow"
 *   >
 *     <p>Pas de compte ? <Link href="/register">Créer un compte</Link></p>
 *   </FormActions>
 *   ```
 */
export function FormActions({
  submitLabel,
  pendingLabel,
  isPending = false,
  onCancel,
  cancelLabel = 'Annuler',
  disabled = false,
  children,
  className,
  fullWidthOnMobile = true,
  fullWidth = false,
  submitClassName,
  cancelClassName,
  submitIcon,
  cancelIcon,
}: FormActionsProps) {
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = actionsRef.current?.closest('form');
    if (!form) return;

    let frame = 0;
    const revealFormStart = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        form.scrollIntoView({
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
            ? 'auto'
            : 'smooth',
          block: 'start',
        });
      });
    };

    form.addEventListener('submit', revealFormStart);
    return () => {
      form.removeEventListener('submit', revealFormStart);
      cancelAnimationFrame(frame);
    };
  }, []);

  // ── Résolution des icônes ──────────────────────────────────────────
  // `undefined` → défaut (arrow-right pour submit, aucune pour cancel)
  // `null` → aucune icône
  // IconSvgElement → icône custom
  const resolvedSubmitIcon = submitIcon === undefined ? ArrowRight01Icon : submitIcon;
  const resolvedCancelIcon = cancelIcon === undefined ? null : cancelIcon;

  return (
    <div
      ref={actionsRef}
      className={cn(
        'flex gap-2',
        fullWidth
          ? 'flex-col-reverse'
          : 'flex-col-reverse sm:flex-row sm:items-center sm:justify-between',
        !fullWidth && fullWidthOnMobile && 'w-full',
        className,
      )}
    >
      {children && <div className="text-sm">{children}</div>}

      <div className={cn('flex flex-col-reverse gap-2', !fullWidth && 'sm:ml-auto sm:flex-row')}>
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isPending}
            className={cn(
              fullWidth ? 'w-full' : fullWidthOnMobile ? 'w-full sm:w-auto' : '',
              cancelClassName,
            )}
          >
            {resolvedCancelIcon && (
              <HugeiconsIcon icon={resolvedCancelIcon} className="size-4" aria-hidden="true" />
            )}
            {cancelLabel}
          </Button>
        )}

        <FormSubmitButton
          type="submit"
          isPending={isPending}
          pendingLabel={pendingLabel ?? submitLabel}
          disabled={disabled}
          className={cn(
            fullWidth ? 'w-full' : fullWidthOnMobile ? 'w-full sm:w-auto' : '',
            submitClassName,
          )}
        >
          <>
            {resolvedSubmitIcon && (
              <HugeiconsIcon icon={resolvedSubmitIcon} className="size-4" aria-hidden="true" />
            )}
            {submitLabel}
          </>
        </FormSubmitButton>
      </div>
    </div>
  );
}

FormActions.displayName = 'FormActions';
