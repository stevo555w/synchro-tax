/**
 * Rôle : **Badge « source de preuve »** — indique si une confirmation
 * (déclaration fiscale, paiement, obligation) provient d'une **preuve
 * interne** uploadée dans GUC, ou d'une **confirmation externe**
 * fournie par un système tiers (opérateur de paiement, administration
 * fiscale, attestation notariale). Aide l'utilisateur et les auditeurs
 * à comprendre la **force probante** de chaque confirmation.
 *
 * **2 sources supportées** :
 *
 *   1. **`source="internal"`** — preuve uploadée manuellement dans
 *      GUC (PDF, capture, reçu scanné). L'utilisateur a téléversé un
 *      fichier. **Ne constitue PAS une validation automatique** — un
 *      agent peut la vérifier manuellement (workflow HITL).
 *      Ton : `info` (bleu), icône `File02Icon`, label « Preuve interne ».
 *
 *   2. **`source="external"`** — confirmation vérifiée par un système
 *      externe (webhook Stripe/Orange Money, API DGI, retour
 *      d'administration). **Force probante plus élevée** — signature
 *      cryptographique ou vérification bilatérale. Ton : `success`
 *      (vert), icône `Shield01Icon`, label « Confirmation externe ».
 *
 * ⚠️ **PAS un `StatusBadge`** — le `StatusBadge` affiche un STATUT
 *    (`paid`, `validated`), ce badge affiche la SOURCE de la preuve.
 *    Les deux coexistent sur la même ligne (ex. facture : statut
 *    « Payée » + preuve « Confirmation externe »).
 *
 * ⚠️ **Mapping `confirmation_source` DB → `ProofSource`** — le backend
 *    renvoie `declaration_cases.confirmation_source` avec des valeurs
 *    telles que `'manual_proof'` / `'verified_payment'` /
 *    `'external_attestation'`. Le caller DOIT mapper :
 *    ```ts
 *    const source: ProofSource =
 *      c.confirmation_source === 'manual_proof' ? 'internal' : 'external';
 *    ```
 *    Ce badge utilise un vocabulaire BINAIRE (`internal` | `external`)
 *    volontairement — plus simple à comprendre qu'une énumération de
 *    4–5 valeurs métier. Le mapping reste à la charge du caller (1 ligne).
 *
 * ⚠️ **i18n — clés stables** — `proofBadge.internal.label` /
 *    `proofBadge.external.label` + `.description`. Fallback FR inline.
 *    Un ajout de source nécessite 2 clés i18n + 1 entrée dans
 *    `PROOF_SOURCE_DEFINITIONS`.
 *
 * ⚠️ **`showDescription` (défaut `false`)** — une description courte
 *    sous le badge (`« Fichier téléversé par l'utilisateur »` /
 *    `« Vérifié automatiquement par un système externe »`). Utile
 *    dans une fiche détail (`InvoiceDetail`, `DeclarationDetail`).
 *    Sur une ligne de tableau, laisser `false` pour rester compact.
 *
 * ⚠️ **`variant="icon-only"` (défaut `'full'`)** — icône seule sans
 *    texte, tooltip natif via `title`. Utile en densité élevée
 *    (colonnes de tableau très étroites). Toujours accompagné d'un
 *    `aria-label` pour l'accessibilité.
 *
 * Dépend de :
 *   - `@hugeicons/react` (`HugeiconsIcon`) + `@hugeicons/core-free-icons`
 *     (`File02Icon`, `Shield01Icon`)
 *   - `next-intl` (`useTranslations`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/declarations/components/declaration-detail.tsx` — fiche
 *   - `features/invoicing/components/invoice-detail.tsx` — fiche
 *   - `features/payments/tables/attempts.columns.tsx` — colonne preuve
 *   - `features/compliance/components/obligation-detail.tsx` — fiche
 *
 * Migrations d'origine :
 *   - `0007_tax_declarations` (`declaration_cases.confirmation_source`)
 *   - `0008_payments_links` (`payment_attempts.verified_via`)
 */

'use client';

import { File02Icon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Source de la preuve — 2 valeurs binaires.
 *
 * ⚠️ **Mapping depuis le backend** :
 *      - `manual_proof` → `'internal'` ;
 *      - `verified_payment` / `external_attestation` → `'external'`.
 */
export type ProofSource = 'internal' | 'external';

/**
 * Variante visuelle du badge.
 *
 *   - `'full'` (défaut) — icône + label, padding standard ;
 *   - `'compact'` — icône + label, padding réduit (tableaux denses) ;
 *   - `'icon-only'` — icône seule avec `title` tooltip natif.
 */
export type ProofBadgeVariant = 'full' | 'compact' | 'icon-only';

/**
 * Props du `<ProofBadge>`.
 */
export interface ProofBadgeProps {
  /** Source de la preuve. */
  source: ProofSource;
  /** Variante visuelle (défaut `'full'`). */
  variant?: ProofBadgeVariant;
  /**
   * Afficher la description sous le badge (défaut `false`).
   * Utile dans les fiches détail, à laisser `false` en tableau.
   */
  showDescription?: boolean;
  /** Classe CSS additionnelle sur le conteneur. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// DÉFINITIONS PAR SOURCE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration visuelle et i18n par source.
 *
 * ⚠️ **`classes`** — palette Tailwind standard (emerald pour externe,
 *    sky pour interne). Contraste WCAG AA garanti (voir `status-tones.ts`
 *    pour les mêmes valeurs).
 *
 * ⚠️ **`labelKey` + `descriptionKey`** — clés i18n stables, préfixe
 *    `proofBadge.<source>`. Le fallback FR est inline.
 */
interface ProofSourceDefinition {
  /** Composant icône hugeicons. */
  icon: IconSvgElement;
  /** Classes Tailwind complètes (fond, texte, bordure, dark mode). */
  classes: string;
  /** Clé i18n du label. */
  labelKey: string;
  /** Fallback FR du label. */
  label: string;
  /** Clé i18n de la description. */
  descriptionKey: string;
  /** Fallback FR de la description. */
  description: string;
}

const PROOF_SOURCE_DEFINITIONS: Record<ProofSource, ProofSourceDefinition> = {
  internal: {
    icon: File02Icon,
    classes:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800',
    labelKey: 'proofBadge.internal.label',
    label: 'Preuve interne',
    descriptionKey: 'proofBadge.internal.description',
    description: 'Document téléversé par l’utilisateur, à vérifier manuellement.',
  },
  external: {
    icon: Shield01Icon,
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    labelKey: 'proofBadge.external.label',
    label: 'Confirmation externe',
    descriptionKey: 'proofBadge.external.description',
    description: 'Confirmé automatiquement par un système externe (vérifié).',
  },
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Badge « source de preuve » — interne vs externe.
 *
 * @example Usage standard (fiche détail)
 *   ```tsx
 *   <ProofBadge source="external" showDescription />
 *   // → ✓ 'Confirmation externe' + description sous le badge
 *   ```
 *
 * @example Colonne de tableau (compact)
 *   ```tsx
 *   <ProofBadge source="internal" variant="compact" />
 *   // → '📄 Preuve interne' (padding réduit)
 *   ```
 *
 * @example Icône seule (très dense)
 *   ```tsx
 *   <ProofBadge source="external" variant="icon-only" />
 *   // → 🛡 (hover = 'Confirmation externe')
 *   ```
 */
export function ProofBadge({
  source,
  variant = 'full',
  showDescription = false,
  className,
}: ProofBadgeProps) {
  const t = useTranslations();
  const def = PROOF_SOURCE_DEFINITIONS[source];
  const Icon = def.icon;
  const labelKey = def.labelKey as Parameters<typeof t>[0];
  const descriptionKey = def.descriptionKey as Parameters<typeof t>[0];
  const label = t.has(labelKey) ? t(labelKey) : def.label;
  const description = showDescription
    ? t.has(descriptionKey)
      ? t(descriptionKey)
      : def.description
    : null;

  // ── Variante icon-only ────────────────────────────────────────────
  if (variant === 'icon-only') {
    return (
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-full border p-1',
          def.classes,
          className,
        )}
        title={label}
        aria-label={label}
        role="img"
      >
        <HugeiconsIcon icon={Icon} className="size-3.5" aria-hidden="true" />
      </span>
    );
  }

  // ── Variantes full / compact ───────────────────────────────────────
  const isCompact = variant === 'compact';

  return (
    <span className={cn('inline-flex flex-col gap-1', className)}>
      <span
        className={cn(
          'inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full border font-medium',
          isCompact ? 'px-1.5 py-0.5 text-xs' : 'px-2 py-0.5 text-xs',
          def.classes,
        )}
        data-source={source}
      >
        <HugeiconsIcon
          icon={Icon}
          className={cn('shrink-0', isCompact ? 'size-3' : 'size-3.5')}
          aria-hidden="true"
        />
        <span>{label}</span>
      </span>
      {description && <p className="text-muted-foreground text-xs">{description}</p>}
    </span>
  );
}

ProofBadge.displayName = 'ProofBadge';
