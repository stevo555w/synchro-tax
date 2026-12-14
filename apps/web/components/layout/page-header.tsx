/**
 * Rôle : **Header de page app** — bloc titre + description + eyebrow badge +
 * slot `actions` (à droite ou sous le contenu). Pattern réutilisé sur
 * toutes les pages internes (`/me/*`, `/o/:id/*`, `/admin/*`).
 * Standardise le `border-b` de séparation, le `mb-6`, et l'espacement
 * eyebrow/title/description.
 *
 * **2 variantes** :
 *
 *   1. **`variant="default"`** — border-b séparation, mb-6 pb-6.
 *      Usage : page avec tableau/contenu dense en dessous.
 *
 *   2. **`variant="compact"`** — pas de border-b, mb-4. Usage : page
 *      avec sections déjà séparées, ou dialog/sheet header.
 *
 *
 * ⚠️ **`actions` — slot ReactNode** — le caller construit le contenu
 *    (badge, bouton, groupe de boutons). Voir `reset-password/page.tsx`
 *    collègue : `actions` = un badge « Protection des données » avec
 *    icône `LockKeyholeIcon` + 2 lignes de texte. Le composant ne
 *    présuppose RIEN sur la forme de `actions`.
 *
 * ⚠️ **`eyebrow` — badge de contexte** — rendu comme un badge compact
 *    avec son icône optionnelle, au-dessus du titre.
 *
 * ⚠️ **`eyebrowIcon`** — icône optionnelle à gauche de l'eyebrow.
 *    Typiquement `ShieldCheckIcon` (auth), `Settings01Icon` (settings),
 *    `Analytics01Icon` (dashboard).
 *
 * ⚠️ **`badges`** — liste optionnelle de badges affichés SOUS le
 *    titre (chips `bg-secondary`). Usage : « 3 sessions actives »,
 *    « Compte vérifié », etc.
 *
 * ⚠️ **Pas de `'use client'`** — pure présentation, aucun state,
 *    aucun handler interne. RSC-compatible. Les `actions` peuvent
 *    contenir des composants client (Button avec onClick), ça ne
 *    casse rien — Next.js gère le boundary automatiquement.
 *
 * ⚠️ **Responsive `lg:flex-row`** — sur mobile, titre et actions
 *    s'empilent (actions en dessous). Sur `lg+`, ils sont côte à
 *    côte avec `justify-between`.
 *
 * Dépend de :
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/me/page.tsx`
 *   - `app/[locale]/(app)/me/sessions/page.tsx`
 *   - `app/[locale]/(app)/o/[organizationId]/invoices/page.tsx`
 *   - `app/[locale]/(app)/admin/users/page.tsx`
 *   - `app/[locale]/(auth)/reset-password/page.tsx`
 *   - `app/[locale]/(auth)/forgot-password/page.tsx`
 *   - Toute page avec un titre + description + actions
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

import type { ReactNode } from 'react';

import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante visuelle du header de page.
 *
 *   - `'default'` — border-b séparation, mb-6 pb-6 ;
 *   - `'compact'` — pas de border-b, mb-4.
 */
export type PageHeaderVariant = 'default' | 'compact';

/**
 * Alignement du contenu.
 *
 *   - `'left'` (défaut) — texte à gauche, actions à droite ;
 *   - `'center'` — tout centré (hero-like, confirmations).
 */
export type PageHeaderAlign = 'left' | 'center';

/**
 * Badge inline affiché sous le titre.
 */
export interface PageHeaderBadge {
  /** Texte du badge. */
  label: string;
  /** Icône optionnelle à gauche du texte. */
  icon?: IconSvgElement;
}

/**
 * Props du `<PageHeader>`.
 */
export interface PageHeaderProps {
  /**
   * Titre principal (obligatoire, rendu en `<h1>`).
   *
   * ⚠️ Un seul `<h1>` par page — utiliser un seul `PageHeader` par
   *    page, ou passer `as` pour rendre un autre niveau. Par défaut,
   *    rendu en `<h1>` (donc hiérarchie correcte si un seul par page).
   */
  title: ReactNode;

  /**
   * Description optionnelle (rendue en `<p>` sous le titre).
   * Tronquée par défaut à 2 lignes (`max-w-2xl`).
   */
  description?: string;

  /**
   * Badge de contexte au-dessus du titre.
   * Ex. `"Récupération de compte"`, `"Sessions actives"`.
   */
  eyebrow?: string;

  /**
   * Icône à gauche de l'eyebrow (hugeicons).
   * Typiquement `ShieldCheckIcon`, `Settings01Icon`, `Analytics01Icon`.
   */
  eyebrowIcon?: IconSvgElement;

  /**
   * Slot actions à droite du header (sur `lg+`, en dessous sur mobile).
   *
   * ⚠️ Le composant ne présuppose RIEN sur la forme — passer un
   *    `<Button>`, un badge complexe, un groupe de boutons, un lien,
   *    etc.
   */
  actions?: ReactNode;

  /**
   * Badges affichés sous le titre (chips `bg-secondary`).
   * Utile pour des métadonnées rapides (« 3 sessions actives »,
   * « Compte vérifié »).
   */
  badges?: PageHeaderBadge[];

  /**
   * Variante visuelle (défaut `'default'`).
   */
  variant?: PageHeaderVariant;

  /**
   * Alignement (défaut `'left'`).
   *
   * ⚠️ `'center'` désactive le `justify-between` pour les actions —
   *    les actions passent EN DESSOUS du texte.
   */
  align?: PageHeaderAlign;

  /**
   * Classe CSS additionnelle sur le conteneur racine.
   */
  className?: string;
}

/**
 * Accentue une valeur personnalisée interpolée dans un titre de page.
 * Les couleurs suivent les tokens de thème, y compris en mode sombre.
 */
export function PageHeaderValue({ children }: { children: ReactNode }) {
  return (
    <span className="bg-primary/10 text-primary ring-primary/20 inline-flex max-w-full items-center rounded-md px-2 py-0.5 align-middle text-[0.85em] font-semibold ring-1 ring-inset">
      {children}
    </span>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Header de page — eyebrow + titre + description + actions + badges.
 *
 * @example Page app standard (défaut)
 *   ```tsx
 *   <PageHeader
 *     eyebrow="Mes sessions"
 *     eyebrowIcon={Shield01Icon}
 *     title="Sessions actives"
 *     description="Toutes les sessions ouvertes sur votre compte."
 *     actions={<Button>Déconnecter tout</Button>}
 *   />
 *   ```
 *
 * @example Page avec badges
 *   ```tsx
 *   <PageHeader
 *     title="Tableau de bord"
 *     badges={[
 *       { label: '3 sessions actives', icon: Shield01Icon },
 *       { label: 'Compte vérifié', icon: CheckmarkBadge01Icon },
 *     ]}
 *   />
 *   ```
 *
 * @example Page centrée (confirmation, not-found)
 *   ```tsx
 *   <PageHeader
 *     align="center"
 *     variant="compact"
 *     eyebrow="Erreur 404"
 *     title="Page introuvable"
 *     description="La page que vous cherchez n'existe pas."
 *   />
 *   ```
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  eyebrowIcon,
  actions,
  badges,
  variant = 'default',
  align = 'left',
  className,
}: PageHeaderProps) {
  const isCompact = variant === 'compact';
  const isCenter = align === 'center';
  const hasActions = Boolean(actions);
  const hasBadges = Boolean(badges && badges.length > 0);
  const hasSideActions = hasActions && !isCenter;

  return (
    <header
      className={cn(
        // Layout
        'flex flex-col gap-5',
        hasSideActions && 'lg:flex-row lg:items-end lg:justify-between',
        // Spacing
        isCompact ? 'mb-4' : 'mb-6 pb-6',
        // Border (défaut uniquement)
        !isCompact && 'border-border border-b',
        // Center
        isCenter && 'items-center text-center',
        className,
      )}
    >
      {/* ── Bloc texte (eyebrow + title + description + badges) ──────── */}
      <div className={cn('max-w-3xl space-y-2', isCenter && 'mx-auto')}>
        {/* Eyebrow */}
        {eyebrow && (
          <span
            className={cn(
              'bg-primary/10 text-primary inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
              isCenter && 'justify-center',
            )}
          >
            {eyebrowIcon && (
              <HugeiconsIcon icon={eyebrowIcon} className="size-3.5" aria-hidden="true" />
            )}
            {eyebrow}
          </span>
        )}

        {/* Title */}
        <h1 className="text-foreground text-xl font-bold tracking-tight sm:text-2xl md:text-3xl">
          {title}
        </h1>

        {/* Description */}
        {description && (
          <p className="text-muted-foreground max-w-2xl text-sm leading-6">{description}</p>
        )}

        {/* Badges */}
        {hasBadges && badges && (
          <div className={cn('flex flex-wrap gap-2 pt-1', isCenter && 'justify-center')}>
            {badges.map((badge, i) => (
              <span
                key={`${badge.label}-${i}`}
                className="bg-secondary text-secondary-foreground inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium"
              >
                {badge.icon && (
                  <HugeiconsIcon icon={badge.icon} className="size-3.5" aria-hidden="true" />
                )}
                {badge.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ── Slot actions ─────────────────────────────────────────────── */}
      {hasActions && (
        <div
          className={cn('shrink-0', hasSideActions && 'lg:self-auto', isCenter && 'self-center')}
        >
          {actions}
        </div>
      )}
    </header>
  );
}

PageHeader.displayName = 'PageHeader';
