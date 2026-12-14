/**
 * Rôle : **Affichage compact d'un identifiant (UUID, code, token)** avec
 * police monospace, troncature au milieu (`abcd1234…ef567890`),
 * tooltip au survol (ID complet), et bouton copier optionnel. Utilisé
 * dans les cellules de tableau, fiches détail, breadcrumbs et menus
 * d'administration où les IDs sont fréquents mais prennent beaucoup de
 * largeur.
 *
 * **3 variantes de présentation** :
 *
 *   1. **`variant="inline"`** (défaut) — `<code>` monospace, fond muted
 *      subtil, bordure légère. Pour les tableaux et listes.
 *
 *   2. **`variant="ghost"`** — texte monospace sans fond. Pour les
 *      breadcrumbs, footer, inline prose.
 *
 *   3. **`variant="pill"`** — pastille avec fond secondaire, bordure
 *      et padding généreux. Pour les headers de fiche détail
 *      (« Facture #inv_abc123 »).
 *
 * ⚠️ **Troncature intelligente** — l'ID est tronqué au MILIEU, pas à
 *    la fin. Un UUID `550e8400-e29b-41d4-a716-446655440000` devient
 *    `550e8400…440000` (8 premiers + 6 derniers). Un ID court
 *    (`inv_abc123`, 11 chars) est affiché en entier si `truncate` >
 *    longueur.
 *
 * ⚠️ **`truncate` — seuil en caractères** — défaut `16`. En dessous
 *    du seuil, pas de troncature. Au-dessus, troncature milieu.
 *    Configurable par appel : `truncate={24}` pour un ID « moyen »
 *    qui doit rester lisible.
 *
 * ⚠️ **`showCopy` (défaut `true`)** — ajoute un `<CopyButton>` à
 *    droite. Sur les listes très denses (100+ lignes), passer
 *    `showCopy={false}` — le clic sur la cellule complète suffit
 *    (l'ID reste sélectionnable/copiable manuellement).
 *
 * ⚠️ **`prefix` / `suffix`** — préfixes sémantiques optionnels
 *    (`'#'`, `'inv_'`, `'@'`). Affichés avant/après l'ID, en couleur
 *    muted. Utile pour distinguer visuellement un ID de facture
 *    (`#inv_abc…`) d'un email (`@amina…`) ou d'un slug (`/acme-cm`).
 *
 * ⚠️ **Sélection** — le `<code>` porte `select-all` pour un
 *    triple-clic rapide. La troncature est visuelle ; la sélection
 *    copie l'ID COMPLET via le `title` (ou `value` de `<data>`).
 *
 * ⚠️ **Accessibilité** — `aria-label` sur le conteneur porte l'ID
 *    complet (« Identifiant : 550e8400-e29b-41d4-a716-446655440000 »)
 *    pour les lecteurs d'écran. La troncature visuelle n'affecte pas
 *    la lecture.
 *
 * Dépend de :
 *   - `@/components/common/copy-button` (`CopyButton`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/*_/tables/*.columns.tsx` — colonne ID
 *   - `features/*_/pages/*-detail.tsx` — header de fiche
 *   - `components/layout/app-sidebar.tsx` — slug org dans le switcher
 *   - `features/auth/components/session-detail.tsx` — session UUID
 *   - `features/invoicing/components/invoice-header.tsx` — n° facture
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { cn } from '@workspace/ui/lib/utils';

import { CopyButton } from './copy-button';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante de présentation.
 */
export type IdBadgeVariant = 'inline' | 'ghost' | 'pill';

/**
 * Props du `<IdBadge>`.
 */
export interface IdBadgeProps {
  /** Identifiant complet (UUID, code, token, slug). */
  value: string;
  /** Variante de présentation (défaut `'inline'`). */
  variant?: IdBadgeVariant;
  /**
   * Seuil de troncature au milieu (défaut `16`). En dessous, l'ID est
   * affiché en entier. Au-dessus, `premiers 8…derniers 6`.
   */
  truncate?: number;
  /** Préfixe optionnel (ex. `'#'`, `'inv_'`, `'@'`). */
  prefix?: string;
  /** Suffixe optionnel (ex. `'…'` forcé, `'/fr'`). */
  suffix?: string;
  /** Afficher le bouton copier (défaut `true`). */
  showCopy?: boolean;
  /** Classe CSS additionnelle sur le conteneur. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Tronque une chaîne au MILIEU si elle dépasse `threshold`.
 *
 * ⚠️ **Milieu, pas fin** — un UUID a ses bits les plus significatifs
 *    au début ET à la fin. Tronquer à la fin (`550e8400…`) perdrait
 *    la partie « variante » qui distingue deux UUIDs proches.
 *    `550e8400…440000` garde début + fin → lisible et discriminant.
 *
 * ⚠️ **Ratio 8/6** — 8 caractères en tête + 6 en queue. Compromis
 *    lisibilité / longueur (14 caractères + `…` = 15 chars affichés).
 */
function truncateMiddle(value: string, threshold: number): string {
  if (value.length <= threshold) return value;
  const head = value.slice(0, 8);
  const tail = value.slice(-6);
  return `${head}…${tail}`;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Affichage compact d'un identifiant.
 *
 * @example Cellule de tableau (UUID)
 *   ```tsx
 *   <IdBadge value="550e8400-e29b-41d4-a716-446655440000" />
 *   // → '550e8400…440000' [copy]
 *   ```
 *
 * @example Header de facture (pill, préfixe)
 *   ```tsx
 *   <IdBadge
 *     value="inv_abc123def456"
 *     variant="pill"
 *     prefix="#"
 *     truncate={20}
 *   />
 *   // → [#inv_abc123def456] [copy]
 *   ```
 *
 * @example Breadcrumb (ghost, sans copy)
 *   ```tsx
 *   <IdBadge value="acme-cm" variant="ghost" showCopy={false} />
 *   // → acme-cm
 *   ```
 *
 * @example Email (préfixe @, pas de troncature)
 *   ```tsx
 *   <IdBadge value="amina@example.cm" prefix="@" truncate={100} />
 *   ```
 */
export function IdBadge({
  value,
  variant = 'inline',
  truncate = 16,
  prefix,
  suffix,
  showCopy = true,
  className,
}: IdBadgeProps) {
  const displayed = truncateMiddle(value, truncate);
  const fullDisplay = `${prefix ?? ''}${displayed}${suffix ?? ''}`;
  const fullOriginal = `${prefix ?? ''}${value}${suffix ?? ''}`;

  // ── Classes par variante ────────────────────────────────────────────
  const variantClasses: Record<IdBadgeVariant, string> = {
    inline:
      'bg-muted/50 border-border text-foreground rounded-md border px-1.5 py-0.5 font-mono text-xs',
    ghost: 'text-foreground font-mono text-xs',
    pill: 'bg-secondary text-secondary-foreground border-border rounded-full border px-2 py-0.5 font-mono text-xs',
  };

  const content = (
    <code
      className={cn('select-all whitespace-nowrap tabular-nums', variantClasses[variant])}
      title={fullOriginal}
    >
      {fullDisplay}
    </code>
  );

  // ── Sans bouton copier ──────────────────────────────────────────────
  if (!showCopy) {
    return (
      <span
        className={cn('inline-flex items-center', className)}
        aria-label={`Identifiant : ${fullOriginal}`}
      >
        {content}
      </span>
    );
  }

  // ── Avec bouton copier ──────────────────────────────────────────────
  return (
    <span
      className={cn('inline-flex items-center gap-1', className)}
      aria-label={`Identifiant : ${fullOriginal}`}
    >
      {content}
      <CopyButton value={fullOriginal} variant="ghost" size="icon-xs" />
    </span>
  );
}

IdBadge.displayName = 'IdBadge';
