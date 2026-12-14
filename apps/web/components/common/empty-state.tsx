/**
 * Rôle : **État vide** — message centré avec icône, titre, description
 * et action optionnelle, affiché quand une liste, une recherche ou un
 * filtre ne renvoie aucun résultat.
 *
 * **3 variantes de taille** :
 *
 *   1. **`variant="compact"`** — petit, `<Card>` minimaliste, padding
 *      `py-8`. Pour les états vides dans une colonne étroite, un
 *      popover, un dialog.
 *
 *   2. **`variant="default"`** (défaut) — taille standard, padding
 *      `py-16`. Pour les pages de liste classiques (`/me/sessions`,
 *      `/me/devices`, `/o/:id/invoices`).
 *
 *   3. **`variant="hero"`** — grande taille, icône XL, titre `text-2xl`.
 *      Pour les pages d'erreur (`404`, `403`), les onboarding screens,
 *      les "no data yet" à fort impact (premier login).
 *
 * ⚠️ **Distinction avec `ErrorState`** — `EmptyState` = « rien à
 *    afficher » (état NORMAL, pas une erreur : filtre vide, liste
 *    jamais remplie, recherche infructueuse). `ErrorState` = « quelque
 *    chose s'est mal passé » (fetch KO, validation échouée). Ne PAS
 *    utiliser `EmptyState` pour une erreur — le ton visuel et le CTA
 *    sont différents.
 *
 * ⚠️ **`icon` — composant hugeicons** — passer le composant directement
 *    (`icon={InboxIcon}`), pas le nom. Un import explicite par page
 *    évite de bundler 20 icônes inutiles. `icon` est optionnel : sans
 *    icône, le message reste lisible (utile pour les EmptyState
 *    dense dans un tableau).
 *
 * ⚠️ **`action` vs `actionLabel`+`onAction`** — deux APIs coexistent :
 *      - **`action`** — nœud React complet. Contrôle total (ex.
 *        `<Button asChild><Link href="/new">Créer</Link></Button>`,
 *        plusieurs boutons, un lien, une icône custom).
 *      - **`actionLabel` + `onAction`** — raccourci pour un `<Button
 *        variant="default">` simple. Génère le bouton automatiquement.
 *    Si les DEUX sont fournis, `action` gagne (précédence explicite).
 *
 * ⚠️ **Accessibilité** — `role="status"` + `aria-live="polite"` sur le
 *    conteneur. Quand le message apparaît (après une recherche qui ne
 *    donne rien), les lecteurs d'écran l'annoncent. Le titre est
 *    `role="heading"` implicite (`<h2>` ou `<h3>` selon la variante).
 *
 * Dépend de :
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@hugeicons/core-free-icons` (`InboxIcon` par défaut)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/_/tables/*-table.tsx` — table vide après filtre
 *   - `features/_/flows/*-flow.tsx` — liste vide
 *   - `app/[locale]/(app)/me/sessions/page.tsx` — 0 session active
 *   - `app/[locale]/(app)/me/devices/page.tsx` — 0 device
 *   - `app/[locale]/(app)/notifications/page.tsx` — 0 notification
 *   - `app/[locale]/not-found.tsx` — 404 (`variant="hero"`)
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { InboxIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { ReactNode } from 'react';

import { Button } from '@workspace/ui/components/button';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante de taille de l'état vide.
 */
export type EmptyStateVariant = 'compact' | 'default' | 'hero';

/**
 * Props du `<EmptyState>`.
 */
export interface EmptyStateProps {
  /** Titre principal (obligatoire). */
  title: string;
  /** Description optionnelle — contexte, suggestion. */
  description?: string;
  /** Icône hugeicons (défaut `InboxIcon`). */
  icon?: IconSvgElement;
  /**
   * Nœud action libre (bouton, lien, plusieurs boutons). Gagne sur
   * `actionLabel` si les deux sont fournis.
   */
  action?: ReactNode;
  /** Raccourci — label du bouton d'action principal. */
  actionLabel?: string;
  /** Raccourci — callback du bouton (avec `actionLabel`). */
  onAction?: () => void;
  /** Variante de taille (défaut `'default'`). */
  variant?: EmptyStateVariant;
  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Classes par variante — pilote le padding, la taille du titre et la
 * taille de l'icône.
 */
const VARIANT_STYLES: Record<
  EmptyStateVariant,
  {
    container: string;
    icon: string;
    title: string;
    description: string;
    gap: string;
  }
> = {
  compact: {
    container: 'py-8 px-4',
    icon: 'size-8',
    title: 'text-sm font-semibold',
    description: 'text-xs',
    gap: 'gap-2',
  },
  default: {
    container: 'py-16 px-6',
    icon: 'size-12',
    title: 'text-base font-semibold',
    description: 'text-sm',
    gap: 'gap-3',
  },
  hero: {
    container: 'py-24 px-8',
    icon: 'size-16',
    title: 'text-2xl font-bold tracking-tight',
    description: 'text-base',
    gap: 'gap-4',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * État vide — icône + titre + description + action.
 *
 * @example Aucun résultat de recherche (tableau)
 *   ```tsx
 *   <EmptyState
 *     variant="compact"
 *     title="Aucun résultat"
 *     description="Essayez de modifier vos filtres."
 *   />
 *   ```
 *
 * @example Liste vide avec CTA
 *   ```tsx
 *   <EmptyState
 *     title="Aucune session active"
 *     description="Vous n'êtes connecté que sur cet appareil."
 *     icon={ComputerIcon}
 *     actionLabel="Rafraîchir"
 *     onAction={() => refetch()}
 *   />
 *   ```
 *
 * @example Page 404 (hero)
 *   ```tsx
 *   <EmptyState
 *     variant="hero"
 *     icon={SearchXIcon}
 *     title="Page introuvable"
 *     description="La page que vous cherchez n'existe pas ou a été déplacée."
 *     action={
 *       <Button asChild>
 *         <Link href="/">Retour à l'accueil</Link>
 *       </Button>
 *     }
 *   />
 *   ```
 */
export function EmptyState({
  title,
  description,
  icon = InboxIcon,
  action,
  actionLabel,
  onAction,
  variant = 'default',
  className,
}: EmptyStateProps) {
  const styles = VARIANT_STYLES[variant];
  const Icon = icon;

  // ── Action : `action` prioritaire, sinon `actionLabel`+`onAction` ──
  const finalAction =
    action ??
    (actionLabel ? (
      <Button onClick={onAction} variant="default">
        {actionLabel}
      </Button>
    ) : null);

  const TitleTag = variant === 'hero' ? 'h1' : 'h2';

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'mx-auto flex max-w-md flex-col items-center text-center',
        styles.gap,
        styles.container,
        className,
      )}
    >
      {Icon && (
        <div
          className={cn(
            'text-muted-foreground/60 flex items-center justify-center',
            variant === 'hero' && 'bg-muted/50 size-20 rounded-full',
            variant === 'default' && 'bg-muted/40 size-14 rounded-full',
            variant === 'compact' && 'size-10',
          )}
          aria-hidden="true"
        >
          <HugeiconsIcon
            icon={Icon}
            className={cn(styles.icon, variant === 'compact' && 'size-5')}
          />
        </div>
      )}

      <div className="space-y-1">
        <TitleTag className={styles.title}>{title}</TitleTag>
        {description && (
          <p className={cn('text-muted-foreground', styles.description)}>{description}</p>
        )}
      </div>

      {finalAction && <div className="mt-2">{finalAction}</div>}
    </div>
  );
}

EmptyState.displayName = 'EmptyState';
