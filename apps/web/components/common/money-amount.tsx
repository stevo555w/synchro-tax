/**
 * Rôle : **Affichage monétaire universel** — rend un montant NUMERIC
 * PostgreSQL (`string`) dans sa forme localisée (symbole de devise +
 * séparateurs + décimales correctes par devise) via `lib/format/money.ts`
 * (**source de vérité UNIQUE** pour le formatage monétaire).
 *
 * **4 modes de présentation** :
 *
 *   1. **`variant="inline"`** (défaut) — `<span>` inline, tabular-nums.
 *      Pour les paragraphes, phrases, descriptions (« Total : 12 500
 *      FCFA »).
 *
 *   2. **`variant="block"`** — `<div>` avec taille augmentée. Pour les
 *      KPI cards, soldes, totaux de facture.
 *
 *   3. **`variant="pill"`** — fond coloré + bordure, style badge. Pour
 *      les montants dans des badges de statut, filtres actifs, chips
 *      de sélection.
 *
 *   4. **`variant="data"`** — monospace, tabular-nums. Pour les
 *      colonnes de tableau de montants, où l'alignement vertical est
 *      critique.
 *
 * **3 colorisations optionnelles** :
 *
 *   - **`colorize=false`** (défaut) — couleur neutre (`foreground`),
 *     comme un montant standard.
 *   - **`colorize="sign"`** — vert si positif, rouge si négatif. Pour
 *     les transactions, mouvements de trésorerie, extournes.
 *   - **`colorize="ledger"`** — rouge pour les débits (entrées `amount`
 *     positives en comptabilité), vert pour les crédits (négatifs).
 *     **Convention comptable GUC** : débit = +, crédit = −.
 *
 * ⚠️ **`amount` string NUMERIC** — le backend sérialise les montants
 *    `NUMERIC(18, 2)` en string pour préserver la précision (pas de
 *    perte float). Le caller DOIT passer le string brut du backend —
 *    PAS un `Number(amount)` préalablement converti. Le helper
 *    `formatMoney` fait le parsing avec garde-fou `NaN`/`Infinity`.
 *
 * ⚠️ **`currency` — `CurrencyCode` typé** — union stricte `'XAF' | 'XOF'
 *    | 'EUR' | 'USD'` (définie dans `lib/constants/config`). Refus
 *    compile-time d'une devise inconnue. Si le backend ajoute une
 *    devise, mettre à jour `SUPPORTED_CURRENCIES` **ET** `CurrencyCode`.
 *
 * ⚠️ **`sign` (défaut `'auto'`)** — affichage du `+` devant les
 *    montants positifs. Le `−` est TOUJOURS affiché pour les négatifs
 *    (via `Intl.NumberFormat`). `'auto'` = n'affiche le `+` que si le
 *    montant est positif ET `colorize !== false`. `'always'` = toujours
 *    `+` pour les positifs. `'never'` = jamais de `+`.
 *
 * ⚠️ **`size` — 4 tailles** — `'sm'` (12–13 px), `'md'` (14 px,
 *    défaut), `'lg'` (16–18 px), `'xl'` (24–32 px, KPI hero). Les
 *    tailles `xl` utilisent `font-semibold` + `tracking-tight` pour
 *    un rendu « dashboard ».
 *
 * ⚠️ **`<data value={amount}>` HTML** — le montant est rendu dans un
 *    élément `<data>` avec `value={rawString}` (machine-readable).
 *    Important pour les PDFs (extraction), les crawlers (SEO), les
 *    tests E2E (Playwright peut lire `data[value]`).
 *
 * Dépend de :
 *   - `@/lib/format/money` (`formatMoney`)
 *   - `@/lib/constants/config` (`CurrencyCode`, `DEFAULT_CURRENCY`)
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/_/tables/*.columns.tsx` — colonnes de montants
 *     (`variant="data"`, `colorize="sign"`)
 *   - `features/_/pdf/*.tsx` — factures, reçus (`variant="block"`,
 *     `size="lg"`)
 *   - `components/common/metric-card.tsx` — KPI (`size="xl"`)
 *   - `components/layout/user-menu.tsx` — solde affiché dans le menu
 *   - `features/invoicing/components/invoice-detail.tsx` — totaux
 *   - Toute page affichant un montant monétaire
 *
 * Migrations d'origine : aucune (formatage pur).
 */

'use client';

import { cn } from '@workspace/ui/lib/utils';

import { routing, type Locale } from '@/i18n/routing';
import { DEFAULT_CURRENCY, type CurrencyCode } from '@/lib/constants/config';
import { formatMoney } from '@/lib/format/money';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mode de présentation du montant.
 */
export type MoneyAmountVariant = 'inline' | 'block' | 'pill' | 'data';

/**
 * Mode de colorisation.
 *
 *   - `false` — pas de colorisation (couleur neutre `foreground`) ;
 *   - `'sign'` — vert si positif, rouge si négatif ;
 *   - `'ledger'` — rouge pour débits (positif), vert pour crédits
 *     (négatif) — convention comptable GUC.
 */
export type MoneyAmountColorize = false | 'sign' | 'ledger';

/**
 * Taille de la typographie.
 */
export type MoneyAmountSize = 'sm' | 'md' | 'lg' | 'xl';

/**
 * Affichage du signe `+` sur les positifs.
 */
export type MoneyAmountSign = 'auto' | 'always' | 'never';

/**
 * Props du `<MoneyAmount>`.
 */
export interface MoneyAmountProps {
  /**
   * Montant NUMERIC PostgreSQL — STRING BRUT du backend (pas de
   * `Number()` préalable).
   */
  amount: string;
  /** Devise (défaut `DEFAULT_CURRENCY` = `'XAF'`). */
  currency?: CurrencyCode;
  /** Locale d'affichage (défaut `routing.defaultLocale` = `'fr'`). */
  locale?: Locale;
  /** Variante de présentation (défaut `'inline'`). */
  variant?: MoneyAmountVariant;
  /** Colorisation (défaut `false`). */
  colorize?: MoneyAmountColorize;
  /** Taille de typographie (défaut `'md'`). */
  size?: MoneyAmountSize;
  /** Affichage du `+` sur positifs (défaut `'auto'`). */
  sign?: MoneyAmountSign;
  /**
   * Afficher le montant en forme compacte (`1,2 M FCFA`). Défaut
   * `false`. À réserver aux KPI dashboard, PAS aux fiches factures.
   */
  compact?: boolean;
  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Classes de taille pour chaque mode de présentation.
 */
const SIZE_CLASSES: Record<MoneyAmountSize, string> = {
  sm: 'text-xs',
  md: 'text-sm',
  lg: 'text-base font-medium',
  xl: 'text-2xl font-semibold tracking-tight sm:text-3xl',
};

/**
 * Classes de colorisation pour chaque mode.
 */
const COLORIZE_CLASSES: Record<'positive' | 'negative' | 'neutral', string> = {
  positive: 'text-emerald-600 dark:text-emerald-400',
  negative: 'text-red-600 dark:text-red-400',
  neutral: 'text-foreground',
};

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Détermine la classe de couleur à appliquer selon `amount` + `colorize`.
 *
 * ⚠️ **Parse `Number()` UNIQUEMENT pour la comparaison de signe** — le
 *    montant lui-même est affiché via `formatMoney(amount)` (string).
 *    Un montant `'0.00'` est neutre (ni positif, ni négatif).
 */
function resolveColorClass(amount: string, colorize: MoneyAmountColorize): string {
  if (colorize === false) return COLORIZE_CLASSES.neutral;

  const numeric = Number(amount);
  if (!Number.isFinite(numeric) || numeric === 0) {
    return COLORIZE_CLASSES.neutral;
  }

  if (colorize === 'sign') {
    return numeric > 0 ? COLORIZE_CLASSES.positive : COLORIZE_CLASSES.negative;
  }

  // colorize === 'ledger' — débit (positif) = rouge, crédit (négatif) = vert
  return numeric > 0 ? COLORIZE_CLASSES.negative : COLORIZE_CLASSES.positive;
}

/**
 * Détermine si le préfixe `+` doit être affiché.
 *
 * ⚠️ **`sign='auto'`** — `+` affiché UNIQUEMENT si `colorize !== false`
 *    ET montant strictement positif. Sinon, couleur neutre = pas de
 *    `+` (un montant neutre n'a pas besoin de signe explicite).
 */
function shouldShowPlus(
  amount: string,
  colorize: MoneyAmountColorize,
  sign: MoneyAmountSign,
): boolean {
  if (sign === 'never') return false;
  const numeric = Number(amount);
  if (!Number.isFinite(numeric) || numeric <= 0) return false;
  if (sign === 'always') return true;
  // sign === 'auto'
  return colorize !== false;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Affichage monétaire universel — symbole + séparateurs + décimales.
 *
 * @example Montant neutre inline
 *   ```tsx
 *   <MoneyAmount amount="12500.00" currency="XAF" />
 *   // → '12 500 FCFA'
 *   ```
 *
 * @example Colonne de tableau alignée
 *   ```tsx
 *   <MoneyAmount
 *     amount="12500.00"
 *     variant="data"
 *     colorize="sign"
 *   />
 *   // → <data value="12500.00">+12 500 FCFA</data>  (vert)
 *   ```
 *
 * @example KPI dashboard (compact, XL)
 *   ```tsx
 *   <MoneyAmount
 *     amount="1234567.00"
 *     variant="block"
 *     size="xl"
 *     compact
 *   />
 *   // → '1,2 M FCFA'
 *   ```
 *
 * @example Badge de statut avec montant
 *   ```tsx
 *   <MoneyAmount amount="25000.00" variant="pill" size="sm" />
 *   // → [12 500 FCFA]  (fond secondaire, bordure)
 *   ```
 *
 * @example Comptabilité — convention débit/crédit
 *   ```tsx
 *   <MoneyAmount amount="-50000.00" colorize="ledger" />
 *   // → '−50 000 FCFA'  (vert = crédit)
 *   ```
 */
export function MoneyAmount({
  amount,
  currency = DEFAULT_CURRENCY,
  locale = routing.defaultLocale,
  variant = 'inline',
  colorize = false,
  size = 'md',
  sign = 'auto',
  compact = false,
  className,
}: MoneyAmountProps) {
  // ── Formatage ──────────────────────────────────────────────────────
  const formatted = compact
    ? new Intl.NumberFormat(locale, {
        style: 'currency',
        currency,
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(Number(amount))
    : formatMoney(amount, currency, locale);

  // ── Couleur + signe ────────────────────────────────────────────────
  const colorClass = resolveColorClass(amount, colorize);
  const prefixPlus = shouldShowPlus(amount, colorize, sign) ? '+' : '';

  // ── Contenu commun ─────────────────────────────────────────────────
  const content = (
    <>
      {prefixPlus}
      {formatted}
    </>
  );

  // ── Classes communes ───────────────────────────────────────────────
  const baseClasses = cn('tabular-nums', SIZE_CLASSES[size], colorClass);

  // ── Variante pill ──────────────────────────────────────────────────
  if (variant === 'pill') {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full border px-2 py-0.5',
          'border-border bg-secondary text-secondary-foreground',
          colorClass,
          SIZE_CLASSES[size],
          'tabular-nums',
          className,
        )}
      >
        <data value={amount}>{content}</data>
      </span>
    );
  }

  // ── Variante data (monospace, tabular) ─────────────────────────────
  if (variant === 'data') {
    return (
      <data value={amount} className={cn('font-mono', baseClasses, className)}>
        {content}
      </data>
    );
  }

  // ── Variante block (div) ───────────────────────────────────────────
  if (variant === 'block') {
    return (
      <div className={cn(baseClasses, className)}>
        <data value={amount}>{content}</data>
      </div>
    );
  }

  // ── Variante inline (défaut) ───────────────────────────────────────
  return (
    <span className={cn(baseClasses, className)}>
      <data value={amount}>{content}</data>
    </span>
  );
}

MoneyAmount.displayName = 'MoneyAmount';
