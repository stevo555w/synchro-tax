/**
 * Rôle : **Wrapper de contenu page-level** — standardise le `max-width`
 * + le `padding` horizontal/vertical sur toutes les pages (publiques,
 * app, platform). Remplace les `div className="mx-auto max-w-5xl px-4
 * py-6"` copiés-collés partout par une API stable et documentée.
 *
 * **4 tailles (`size`)** :
 *
 *   1. **`narrow`** — `max-w-3xl` (768px) — pages de contenu court
 *      (détail d'une session, formulaire de préférences).
 *
 *   2. **`default`** — `max-w-5xl` (1024px) — majorité des pages app
 *      (`/me/profile`, `/o/:id/invoices`, `/admin/users`).
 *
 *   3. **`wide`** — `max-w-[1440px]` (custom) — landing page, dashboard
 *      multi-colonnes, pages marketplace. Aligné sur le `landing-page`
 *      collègue (`max-w-[1440px]`).
 *
 *   4. **`full`** — pas de `max-width` (edge-to-edge avec padding
 *      uniquement). Pour les pages qui gèrent leur propre grid interne.
 *
 * **4 niveaux de padding (`paddingY` / `paddingX`)** :
 *
 *   - **`none`** — `p-0` (le caller gère ses marges) ;
 *   - **`sm`** — `py-4` / `px-4` (dense, tabulaire) ;
 *   - **`md`** (défaut) — `py-6 px-4 md:px-6` (standard app) ;
 *   - **`lg`** — `py-12 px-4 md:px-6` (marketing, sections aérées).
 *
 * ⚠️ **`paddingY` et `paddingX` séparés** — permet d'avoir `px-4 py-0`
 *    (section à fond plein largeur mais contenu padded) ou `px-0
 *    py-12` (wrapper pour une section `w-full`).
 *
 * ⚠️ **`as` polymorphique** — `div` par défaut, mais peut être `main`
 *    (une seule fois par page), `section`, `article`, `header`,
 *    `footer`, `nav`. Ne PAS passer `as="main"` sur deux conteneurs
 *    frères — HTML invalide.
 *
 * ⚠️ **Aucun background / border** — le conteneur est volontairement
 *    transparent. Les fonds de section (blanc, `bg-secondary`,
 *    `bg-sidebar-primary`) sont posés par les SECTIONS parentes, pas
 *    par le conteneur. Ça permet de combiner `PageContainer` +
 *    fond de section sans conflit de padding.
 *
 * ⚠️ **RSC-safe** — pas de `'use client'`, pas de state, pas d'effet.
 *    Utilisable dans un Server Component, un Client Component, un
 *    layout ou une page. Aucun coût bundle (juste un `<div>` + cn).
 *
 * Dépend de :
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/layout.tsx` — wrap principal
 *   - `app/[locale]/(app)/me/page.tsx` — `size="default"`
 *   - `app/[locale]/(app)/o/[organizationId]/dashboard/page.tsx` — `size="wide"`
 *   - `app/[locale]/page.tsx` (landing) — `size="wide"` par section
 *   - `app/[locale]/about/page.tsx` — `size="default"`
 *
 * Migrations d'origine : aucune (composant de présentation pur).
 */

import type { ReactNode } from 'react';

import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Largeur maximale du conteneur.
 */
export type PageContainerSize = 'narrow' | 'default' | 'wide' | 'full';

/**
 * Niveau de padding (indépendant pour Y et X).
 */
export type PageContainerPadding = 'none' | 'sm' | 'md' | 'lg';

/**
 * Élément HTML rendu (polymorphique).
 */
export type PageContainerElement =
  'div' | 'main' | 'section' | 'article' | 'header' | 'footer' | 'nav';

/**
 * Props du `<PageContainer>`.
 */
export interface PageContainerProps {
  /**
   * Largeur maximale (défaut `'default'`).
   *
   * ⚠️ `'wide'` utilise `max-w-[1440px]` — aligné sur la landing
   *    page collègue. `'narrow'` est pour les formulaires courts.
   */
  size?: PageContainerSize;

  /**
   * Padding vertical (défaut `'md'` → `py-6`).
   *
   * ⚠️ Passer `'none'` pour une section `w-full` dont le fond doit
   *    aller jusqu'aux bords (le padding horizontal reste géré par
   *    `paddingX` ou par la section parente).
   */
  paddingY?: PageContainerPadding;

  /**
   * Padding horizontal (défaut `'md'` → `px-4 md:px-6`).
   *
   * ⚠️ Le responsive `md:px-6` est appliqué par `'md'` et `'lg'` —
   *    `'sm'` reste `px-4` uniquement.
   */
  paddingX?: PageContainerPadding;

  /**
   * Élément HTML rendu (défaut `'div'`).
   *
   * ⚠️ Un seul `<main>` par page — les autres conteneurs doivent
   *    être `div`/`section`/`article`.
   */
  as?: PageContainerElement;

  /**
   * Classe CSS additionnelle (utile pour un `mb-6` de section,
   * un `bg-*` de section, etc. — voir la note "Aucun background").
   */
  className?: string;

  /** Contenu enfant. */
  children: ReactNode;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Classes de `max-width` par taille.
 */
const SIZE_CLASSES: Record<PageContainerSize, string> = {
  narrow: 'max-w-3xl',
  default: 'max-w-5xl',
  wide: 'max-w-[1440px]',
  full: 'max-w-none',
};

/**
 * Classes de padding vertical.
 */
const PADDING_Y_CLASSES: Record<PageContainerPadding, string> = {
  none: '',
  sm: 'py-4',
  md: 'py-6',
  lg: 'py-12',
};

/**
 * Classes de padding horizontal.
 */
const PADDING_X_CLASSES: Record<PageContainerPadding, string> = {
  none: '',
  sm: 'px-4',
  md: 'px-4 md:px-6',
  lg: 'px-4 md:px-8',
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Wrapper de contenu page-level — max-width + padding standardisés.
 *
 * @example Page app standard
 *   ```tsx
 *   <PageContainer size="default">
 *     <PageHeader title="Mes sessions" />
 *     <SessionsTable />
 *   </PageContainer>
 *   ```
 *
 * @example Section landing (fond plein + contenu padded)
 *   ```tsx
 *   <section className="bg-secondary">
 *     <PageContainer size="wide" paddingY="lg" as="div">
 *       <SectionHeading … />
 *       <FeaturesGrid />
 *     </PageContainer>
 *   </section>
 *   ```
 *
 * @example Layout root (une seule fois par page)
 *   ```tsx
 *   <PageContainer as="main" size="default">
 *     {children}
 *   </PageContainer>
 *   ```
 */
export function PageContainer({
  size = 'default',
  paddingY = 'md',
  paddingX = 'md',
  as = 'div',
  className,
  children,
}: PageContainerProps) {
  const Component = as;

  return (
    <Component
      className={cn(
        'mx-auto w-full',
        SIZE_CLASSES[size],
        PADDING_Y_CLASSES[paddingY],
        PADDING_X_CLASSES[paddingX],
        className,
      )}
    >
      {children}
    </Component>
  );
}

PageContainer.displayName = 'PageContainer';
