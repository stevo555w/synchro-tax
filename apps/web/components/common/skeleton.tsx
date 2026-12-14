/**
 * Rôle : **Squelettes de chargement universels** — ensemble de primitives
 * et de composés pour signaler un contenu en cours de chargement, avec
 * la même esthétique pulse que `@workspace/ui/components/skeleton`
 * (shadcn) mais une API plus riche couvrant les patterns récurrents du
 * projet (texte, avatar, carte, formulaire, tableau).
 *
 * **6 exports** :
 *
 *   1. **`<Skeleton className? />`** — primitive de base (rectangle
 *      pulse). Re-export direct du shadcn. À utiliser pour tout
 *      placeholder ad-hoc (`<Skeleton className="h-8 w-32" />`).
 *
 *   2. **`<SkeletonText lines? lastLineWidth? />`** — N lignes de texte
 *      (3 par défaut). Dernière ligne rétrécie (`75 %`) pour un rendu
 *      naturel (un paragraphe ne se termine pas par un bord droit).
 *
 *   3. **`<SkeletonAvatar size? />`** — cercle (avatar) aux tailles
 *      shadcn (`sm: 24px`, `md: 32px`, `lg: 40px`, `xl: 48px`).
 *
 *   4. **`<SkeletonCard rows? />`** — carte complète (titre + sous-titre
 *      + contenu). **Compat shim** pour l'ancien `feedback/skeleton-card.tsx`
 *      (même nom, meilleure implémentation).
 *
 *   5. **`<SkeletonForm fields? />`** — formulaire (label + input, ×N).
 *
 *   6. **`<SkeletonTable rows? cols? />`** — tableau (N lignes × M
 *      colonnes de rectangles pulse).
 *
 * ⚠️ **Accessibilité WCAG** — chaque composé porte un `role="status"`
 *    + `aria-live="polite"` + `<span className="sr-only">Chargement…</span>`.
 *    Un utilisateur de lecteur d'écran perçoit qu'il y a une attente,
 *    pas juste du vide. La primitive `<Skeleton>` seule n'a PAS ce
 *    rôle — c'est un placeholder visuel, le contexte (parent) doit
 *    annoncer le chargement.
 *
 * ⚠️ **`motion-safe:animate-pulse`** — l'animation respecte
 *    `prefers-reduced-motion` : un utilisateur qui a désactivé les
 *    animations OS voit un rectangle statique (muted), pas de
 *    pulsation. Cohérent avec la politique d'accessibilité du projet.
 *
 * ⚠️ **SSR-safe** — pas de `'use client'` (pas de state, pas de hooks).
 *    Utilisable dans un Server Component (`<Suspense fallback>`).
 *    Attention : si le parent utilise `<Suspense>`, le skeleton DOIT
 *    être rendu côté serveur pour éviter le flash de page vide.
 *
 * ⚠️ **Différence avec `loading.tsx`** — `loading.tsx` fournit des
 *    spinners / points pulsés (indicateurs d'ACTIVITÉ). `skeleton.tsx`
 *    fournit des FORMES de contenu en attente (indicateurs de STRUCTURE).
 *    Utiliser `<Skeleton>` quand la forme du contenu final est connue
 *    (un tableau de données), `<Spinner>` quand elle ne l'est pas (une
 *    action en cours).
 *
 * Dépend de :
 *   - `@workspace/ui/components/skeleton` (`Skeleton` primitif shadcn)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/common/data-table.tsx` — premier fetch (`SkeletonTable`)
 *   - `features/_/flows/*-flow.tsx` — avant hydratation (`SkeletonForm`)
 *   - `app/[locale]/(app)/me/profile/page.tsx` — SSR fallback
 *   - `components/layout/organization-switcher.tsx` — loading state
 *   - Tout Server Component avec `<Suspense>`
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

import { cn } from '@workspace/ui/lib/utils';
import { Skeleton as SkeletonPrimitive } from '@workspace/ui/components/skeleton';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/** Taille canonique pour `SkeletonAvatar`. */
export type SkeletonAvatarSize = 'sm' | 'md' | 'lg' | 'xl';

/**
 * Props de `<Skeleton>` (primitive).
 *
 * ⚠️ **Identique à `React.ComponentProps<'div'>`** — accepte `className`,
 *    `style`, `id`, etc. Passer la largeur/hauteur/radius via `className`
 *    (`h-8 w-32 rounded-full`). Pas de prop `width`/`height` — les
 *    classes Tailwind suffisent et restent responsive.
 */
export type SkeletonProps = React.ComponentProps<typeof SkeletonPrimitive>;

/**
 * Props de `<SkeletonText>`.
 */
export interface SkeletonTextProps {
  /** Nombre de lignes (défaut `3`). */
  lines?: number;
  /** Largeur de la dernière ligne (défaut `'75%'`). */
  lastLineWidth?: string;
  /** Classe CSS additionnelle sur le conteneur. */
  className?: string;
}

/**
 * Props de `<SkeletonAvatar>`.
 */
export interface SkeletonAvatarProps {
  /** Taille (défaut `'md'`). */
  size?: SkeletonAvatarSize;
  /** Classe CSS additionnelle. */
  className?: string;
}

/**
 * Props de `<SkeletonCard>`.
 */
export interface SkeletonCardProps {
  /** Nombre de lignes dans le corps (défaut `2`). */
  rows?: number;
  /** Classe CSS additionnelle. */
  className?: string;
}

/**
 * Props de `<SkeletonForm>`.
 */
export interface SkeletonFormProps {
  /** Nombre de champs (défaut `3`). */
  fields?: number;
  /** Classe CSS additionnelle. */
  className?: string;
}

/**
 * Props de `<SkeletonTable>`.
 */
export interface SkeletonTableProps {
  /** Nombre de lignes (défaut `5`). */
  rows?: number;
  /** Nombre de colonnes (défaut `4`). */
  cols?: number;
  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mapping taille → classes Tailwind pour l'avatar.
 * Aligné sur les tailles shadcn (`size-6`, `size-8`, `size-10`, `size-12`).
 */
const AVATAR_SIZE_CLASSES: Record<SkeletonAvatarSize, string> = {
  sm: 'size-6',
  md: 'size-8',
  lg: 'size-10',
  xl: 'size-12',
};

/**
 * Label par défaut — traduit plus tard par next-intl si nécessaire.
 */
const DEFAULT_ARIA_LABEL = 'Chargement…';

// ════════════════════════════════════════════════════════════════════════════
// <Skeleton /> — primitive (re-export + motion-safe)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Primitive skeleton — rectangle pulse avec la couleur `muted`.
 *
 * ⚠️ **`motion-safe:animate-pulse`** — override l'animation shadcn
 *    (`animate-pulse` brut) pour respecter `prefers-reduced-motion`.
 *    Un utilisateur avec motion-reduce voit un rectangle statique.
 *
 * @example Placeholder inline
 *   ```tsx
 *   <Skeleton className="h-4 w-32" />
 *   ```
 *
 * @example Placeholder circulaire
 *   ```tsx
 *   <Skeleton className="size-12 rounded-full" />
 *   ```
 */
export function Skeleton({ className, ...props }: SkeletonProps) {
  return <SkeletonPrimitive className={cn('motion-safe:animate-pulse', className)} {...props} />;
}

Skeleton.displayName = 'Skeleton';

// ════════════════════════════════════════════════════════════════════════════
// <SkeletonText /> — N lignes de texte
// ════════════════════════════════════════════════════════════════════════════

/**
 * Squelette de texte multi-lignes — N lignes de rectangles pulse, la
 * dernière rétrécie pour un rendu naturel.
 *
 * ⚠️ **`lastLineWidth` (défaut `'75%'`)** — un paragraphe ne se termine
 *    PAS par un bord droit. Rétrécir la dernière ligne à 60–80 % casse
 *    la monotonie visuelle et imite un vrai texte.
 *
 * @example Paragraphe 3 lignes
 *   ```tsx
 *   <SkeletonText />
 *   ```
 *
 * @example Bio courte (2 lignes)
 *   ```tsx
 *   <SkeletonText lines={2} lastLineWidth="60%" />
 *   ```
 */
export function SkeletonText({ lines = 3, lastLineWidth = '75%', className }: SkeletonTextProps) {
  return (
    <div role="status" aria-live="polite" className={cn('space-y-2', className)}>
      {Array.from({ length: lines }).map((_, i) => {
        const isLast = i === lines - 1;
        return (
          <Skeleton
            key={i}
            className={cn('h-4', isLast ? '' : 'w-full')}
            style={isLast ? { width: lastLineWidth } : undefined}
            aria-hidden="true"
          />
        );
      })}
      <span className="sr-only">{DEFAULT_ARIA_LABEL}</span>
    </div>
  );
}

SkeletonText.displayName = 'SkeletonText';

// ════════════════════════════════════════════════════════════════════════════
// <SkeletonAvatar /> — cercle avatar
// ════════════════════════════════════════════════════════════════════════════

/**
 * Squelette d'avatar — cercle pulse aux tailles shadcn.
 *
 * @example Avatar de liste
 *   ```tsx
 *   <SkeletonAvatar size="md" />
 *   ```
 *
 * @example Avatar XL (profil détail)
 *   ```tsx
 *   <SkeletonAvatar size="xl" />
 *   ```
 */
export function SkeletonAvatar({ size = 'md', className }: SkeletonAvatarProps) {
  return (
    <Skeleton
      className={cn('rounded-full', AVATAR_SIZE_CLASSES[size], className)}
      role="status"
      aria-live="polite"
      aria-label={DEFAULT_ARIA_LABEL}
    />
  );
}

SkeletonAvatar.displayName = 'SkeletonAvatar';

// ════════════════════════════════════════════════════════════════════════════
// <SkeletonCard /> — carte complète
// ════════════════════════════════════════════════════════════════════════════

/**
 * Squelette de carte — header (titre + sous-titre) + corps (N lignes).
 *
 * ⚠️ **Compat shim** — remplace l'ancien `feedback/skeleton-card.tsx`
 *    (même nom `SkeletonCard`, implémentation plus complète). Les
 *    usages existants continuent de fonctionner ; passer à `<Skeleton>`
 *    pour une personnalisation complète.
 *
 * @example Carte de statistiques
 *   ```tsx
 *   <SkeletonCard rows={2} />
 *   ```
 *
 * @example Carte d'article (5 lignes de contenu)
 *   ```tsx
 *   <SkeletonCard rows={5} />
 *   ```
 */
export function SkeletonCard({ rows = 2, className }: SkeletonCardProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('bg-card space-y-4 rounded-xl border p-6', className)}
    >
      {/* Header */}
      <div className="space-y-2">
        <Skeleton className="h-5 w-2/3" aria-hidden="true" />
        <Skeleton className="h-4 w-1/2" aria-hidden="true" />
      </div>
      {/* Body */}
      <div className="space-y-2">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="h-4 w-full" aria-hidden="true" />
        ))}
      </div>
      <span className="sr-only">{DEFAULT_ARIA_LABEL}</span>
    </div>
  );
}

SkeletonCard.displayName = 'SkeletonCard';

// ════════════════════════════════════════════════════════════════════════════
// <SkeletonForm /> — formulaire (N champs)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Squelette de formulaire — N paires (label + input).
 *
 * ⚠️ **Label `w-20`/`w-24` alterné** — un label de 4–6 caractères fait
 *    ~80–100 px de large. Alterner `w-20` et `w-24` simule mieux la
 *    variabilité des vrais labels (`Email` vs `Mot de passe`).
 *
 * @example Form 3 champs (login typique)
 *   ```tsx
 *   <SkeletonForm fields={3} />
 *   ```
 *
 * @example Form 5 champs (register)
 *   ```tsx
 *   <SkeletonForm fields={5} />
 *   ```
 */
export function SkeletonForm({ fields = 3, className }: SkeletonFormProps) {
  return (
    <div role="status" aria-live="polite" className={cn('space-y-5', className)}>
      {Array.from({ length: fields }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className={cn('h-4', i % 2 === 0 ? 'w-20' : 'w-24')} aria-hidden="true" />
          <Skeleton className="h-10 w-full rounded-md" aria-hidden="true" />
        </div>
      ))}
      {/* Bouton submit */}
      <Skeleton className="mt-2 h-10 w-32 rounded-md" aria-hidden="true" />
      <span className="sr-only">{DEFAULT_ARIA_LABEL}</span>
    </div>
  );
}

SkeletonForm.displayName = 'SkeletonForm';

// ════════════════════════════════════════════════════════════════════════════
// <SkeletonTable /> — tableau (N × M)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Squelette de tableau — header + N lignes × M colonnes.
 *
 * ⚠️ **Largeurs déterministes** — chaque cellule a une largeur parmi
 *    `['w-3/5', 'w-4/5', 'w-full', 'w-2/3', 'w-3/4']`, choisie par
 *    `(row * cols + col) % 5`. Déterministe = pas de mismatch
 *    hydratation SSR/client. Ne PAS utiliser `Math.random()`.
 *
 * @example Tableau 8 lignes × 5 colonnes
 *   ```tsx
 *   <SkeletonTable rows={8} cols={5} />
 *   ```
 *
 * @example Tableau compact (mobile)
 *   ```tsx
 *   <SkeletonTable rows={3} cols={2} />
 *   ```
 */
export function SkeletonTable({ rows = 5, cols = 4, className }: SkeletonTableProps) {
  const widths = ['w-3/5', 'w-4/5', 'w-full', 'w-2/3', 'w-3/4'];

  return (
    <div role="status" aria-live="polite" className={cn('space-y-3', className)}>
      {/* Header */}
      <div className="border-border flex items-center gap-4 border-b pb-3">
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className={cn('h-3', widths[i % widths.length])} aria-hidden="true" />
        ))}
      </div>
      {/* Rows */}
      {Array.from({ length: rows }).map((_, row) => (
        <div key={row} className="flex items-center gap-4 py-2">
          {Array.from({ length: cols }).map((_, col) => {
            const widthClass = widths[(row * cols + col) % widths.length];
            return <Skeleton key={col} className={cn('h-4', widthClass)} aria-hidden="true" />;
          })}
        </div>
      ))}
      <span className="sr-only">{DEFAULT_ARIA_LABEL}</span>
    </div>
  );
}

SkeletonTable.displayName = 'SkeletonTable';
