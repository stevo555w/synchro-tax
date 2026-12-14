/**
 * @module format/money
 * @description **Formatage monétaire** — convertit un montant NUMERIC
 * PostgreSQL (`string` renvoyé par l'API) en représentation localisée
 * avec symbole, grouping et décimales correctes par devise.
 *
 * 2 exports publics :
 *
 *   - **`formatMoney(amount, currency?, locale?)`** — montant complet
 *     avec symbole : `'1234.56'` + XAF → `'1 235 FCFA'`.
 *
 *   - **`formatMoneyCompact(amount, currency?, locale?)`** — montant
 *     compact pour KPI : `'1234567'` + XAF → `'1,2 M FCFA'`.
 *
 * ⚠️ **Utilisé en priorité via `<MoneyAmount>`** — le composant
 *    `components/common/money-amount.tsx` encapsule `formatMoney` avec
 *    un `<span className="tabular-nums">`. **Toujours préférer
 *    `<MoneyAmount value={...} currency={...} />` dans le JSX** plutôt
 *    qu'appeler `formatMoney` directement. Réservez `formatMoney` aux
 *    cas suivants :
 *      - concaténation avec d'autres chaînes (titre PDF, `aria-label`) ;
 *      - KPI (`formatMoneyCompact`) ;
 *      - colonnes de table sans composant dédié (cas rare).
 *
 * ⚠️ **`Number(amount)` — display uniquement, jamais arithmétique** —
 *    les montants GUC sont < `Number.MAX_SAFE_INTEGER` (9 quadrillions
 *    FCFA ≈ 13 trillions €), donc pas de perte de précision à
 *    l'affichage. **Pour l'arithmétique** (somme, TVA, conversion FX),
 *    utiliser `BigInt` ou `decimal.js` — JAMAIS `Number() +`, qui
 *    introduit des erreurs d'arrondi (`0.1 + 0.2 = 0.30000000000000004`).
 *
 * ⚠️ **Décimales par devise** — lues depuis `SUPPORTED_CURRENCIES`
 *    (`minorUnit`) : XAF/XOF → 0, EUR/USD → 2. Source de vérité unique :
 *    `apps/web/lib/constants/config.ts`.
 *
 * ⚠️ **`CurrencyCode` typé** — `'XAF' | 'XOF' | 'EUR' | 'USD'`. Refus
 *    compile-time d'une devise inconnue. Si le backend ajoute une
 *    devise, `SUPPORTED_CURRENCIES` + `CurrencyCode` (dans `config.ts`)
 *    doivent être mis à jour ensemble.
 *
 * ⚠️ **`'—'` pour les invalides** — `undefined`, `null`, `''`, `'abc'`,
 *    `NaN`, `Infinity` produisent tous `'—'` (em-dash Unicode) au lieu
 *    de `'NaN'` ou de crash. Le caller doit gérer les `null/undefined`
 *    AVANT l'appel (typage `amount: string`).
 *
 * Dépend de :
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *   - `@/lib/constants/config` (`CurrencyCode`, `DEFAULT_CURRENCY`,
 *     `SUPPORTED_CURRENCIES`)
 *   - `./number` (`formatCompact`)
 *
 * Utilisé par :
 *   - `components/common/money-amount.tsx` (`<MoneyAmount>` — le
 *     composant de référence, préféré dans le JSX)
 *   - `components/common/metric-card.tsx` — `formatMoneyCompact` pour KPI
 *   - `features/reference/flows/convert-amount-flow.tsx` — conversion FX
 *   - `features/__/tables/*.tsx` — colonnes de montants
 *   - `features/__/pdf/*.tsx` — factures, reçus
 *
 * Migrations d'origine : aucune (formatage frontend — les PKs/montants
 * viennent de `accounting_entries.amount`, `invoices.total`, etc.).
 */

import { routing, type Locale } from '@/i18n/routing';
import { DEFAULT_CURRENCY, SUPPORTED_CURRENCIES, type CurrencyCode } from '@/lib/constants/config';

// ════════════════════════════════════════════════════════════════════════════
// INTERNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Map dérivé `CurrencyCode → minorUnit`, calculé UNE FOIS au chargement
 * du module depuis `SUPPORTED_CURRENCIES`.
 *
 * ⚠️ **Source unique de vérité** — `config.ts`. Si une devise est
 *    ajoutée à `SUPPORTED_CURRENCIES`, son `minorUnit` est
 *    automatiquement pris en compte.
 */
const MINOR_UNIT_BY_CURRENCY: Record<CurrencyCode, number> = SUPPORTED_CURRENCIES.reduce(
  (acc, c) => ({ ...acc, [c.code]: c.minorUnit }),
  {} as Record<CurrencyCode, number>,
);

/**
 * Parse une chaîne NUMERIC en `number`, avec garde-fou `NaN` / `Infinity`.
 *
 * @param amount — chaîne NUMERIC PostgreSQL.
 * @returns Le nombre parsé, ou `null` si non numérique / vide / non fini.
 */
function parseAmount(amount: string): number | null {
  if (!amount || amount.trim() === '') return null;
  const n = Number(amount);
  return Number.isFinite(n) ? n : null;
}

// ════════════════════════════════════════════════════════════════════════════
// FORMAT MONTANT COMPLET
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate un montant NUMERIC PostgreSQL en chaîne localisée avec
 * symbole de devise.
 *
 * ⚠️ **Arrondi au `minorUnit`** — XAF/XOF → 0 décimale
 *    (`1234.56` → `1 235 FCFA`), EUR/USD → 2 décimales
 *    (`1234.567` → `1 234,57 €`). Le symbole est placé selon la locale
 *    (`1 235 FCFA` en fr, `FCFA 1,235` en en — géré par `Intl`).
 *
 * ⚠️ **`amount` vide / NaN / Infinity** → `'—'` (em-dash).
 *
 * ⚠️ **Cas d'usage privilégié : `<MoneyAmount>`** — préférer le
 *    composant dans le JSX. Utiliser `formatMoney` directement
 *    uniquement pour les chaînes composées (PDF, aria-label, etc.).
 *
 * @param amount   — montant NUMERIC PostgreSQL (`'1234.56'`).
 * @param currency — code ISO 4217. Défaut : `DEFAULT_CURRENCY` (XAF).
 * @param locale   — locale d'affichage. Défaut : `routing.defaultLocale`.
 * @returns Montant formaté ou `'—'` si invalide.
 *
 * @example
 *   formatMoney('12500.00', 'XAF', 'fr')  // '12 500 FCFA'
 *   formatMoney('1234.56', 'EUR', 'fr')   // '1 234,56 €'
 *   formatMoney('', 'XAF', 'fr')          // '—'
 */
export function formatMoney(
  amount: string,
  currency: CurrencyCode = DEFAULT_CURRENCY,
  locale: Locale = routing.defaultLocale,
): string {
  const value = parseAmount(amount);
  if (value === null) return '—';

  const minorUnit = MINOR_UNIT_BY_CURRENCY[currency] ?? 2;

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: minorUnit,
    maximumFractionDigits: minorUnit,
    useGrouping: true,
  }).format(value);
}

// ════════════════════════════════════════════════════════════════════════════
// FORMAT COMPACT (KPI)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate un montant en forme compacte pour KPI (`1,2 M FCFA`).
 *
 * ⚠️ **PAS pour les valeurs exactes** — un utilisateur qui consulte
 *    une facture ou un reçu DOIT voir la valeur exacte (`formatMoney`).
 *    Réservé aux métriques de dashboard (MRR, total facturé sur 30j).
 *
 * @param amount   — montant NUMERIC PostgreSQL.
 * @param currency — code ISO 4217. Défaut : XAF.
 * @param locale   — locale d'affichage. Défaut : `routing.defaultLocale`.
 * @returns Montant compact avec symbole ou `'—'`.
 *
 * @example
 *   formatMoneyCompact('1234', 'XAF', 'fr')     // '1,2 k FCFA'
 *   formatMoneyCompact('1234567', 'XAF', 'fr')  // '1,2 M FCFA'
 */
export function formatMoneyCompact(
  amount: string,
  currency: CurrencyCode = DEFAULT_CURRENCY,
  locale: Locale = routing.defaultLocale,
): string {
  const value = parseAmount(amount);
  if (value === null) return '—';

  // ⚠️ Une seule passe Intl (notation + style currency) — plus fiable
  //    que concaténer manuellement, gère l'ordre symbole/devise par locale.
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value);
}

export function formatConvertedAmount(amount: string, currency: string, locale: Locale): string {
  if (isSupportedCurrency(currency)) {
    return formatMoney(amount, currency, locale);
  }

  const value = Number(amount);
  if (!Number.isFinite(value)) return '—';

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
    }).format(value);
  } catch (error) {
    if (error instanceof RangeError) return `${amount} ${currency}`;
    throw error;
  }
}

export function isSupportedCurrency(value: string): value is CurrencyCode {
  return SUPPORTED_CURRENCIES.some((currency) => currency.code === value);
}
