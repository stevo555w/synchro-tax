/**
 * Rôle : **Formatage générique des nombres** — grouping, décimales
 * forcées, pourcentages, formes compactes. **Base réutilisable par
 * `money.ts`** — qui ne fait qu'ajouter le symbole de devise.
 *
 * 5 exports :
 *
 *   1. **`formatNumber(value, locale?, decimals?)`** — grouping natif
 *      (`1234.56` → `1 234,56`). Décimale préservée (pas d'arrondi forcé).
 *   2. **`formatInteger(value, locale?)`** — pas de décimales, arrondi
 *      à l'entier le plus proche.
 *   3. **`formatDecimal(value, decimals, locale?)`** — N décimales
 *      exactes (pad + arrondi).
 *   4. **`formatPercent(value, locale?, decimals?)`** — `0.123` →
 *      `12,3 %`. Le `value` est un ratio (0–1), PAS un pourcentage
 *      déjà multiplié.
 *   5. **`formatCompact(value, locale?)`** — `1234` → `1,2 k`,
 *      `1234567` → `1,2 M`. Basé sur `Intl.NumberFormat` avec
 *      `notation: 'compact'`.
 *
 * ⚠️ **Précision préservée** — pour les entiers (`string` sans `.`),
 *    on convertit en `BigInt` (pas de perte au-delà de `2^53`). Pour
 *    les décimaux (`string` avec `.`), on passe par `Number` — la
 *    perte est négligeable pour GUC (montants < 10^15).
 *
 * ⚠️ **`Number(amount)` — cohérent avec `money.ts`** — voir la note
 *    détaillée dans `money.ts` : `Number()` est acceptable pour le
 *    DISPLAY, jamais pour l'ARITHMÉTIQUE.
 *
 * ⚠️ **Locale `Locale` (routing)** — pas de BCP 47 arbitraire ici.
 *    `Intl` sait parfaitement formater `'fr'`, `'en'`, `'ar'` sans
 *    suffixe pays. Si un jour un cas spécifique nécessite `'fr-CM'`
 *    (rare), étendre le `Locale` union dans `routing.ts`.
 *
 * Dépend de :
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *
 * Utilisé par :
 *   - `lib/format/money.ts` — `formatNumber` pour le grouping
 *   - `lib/format/money.ts` — `formatCompact` pour `formatMoneyCompact`
 *   - `components/_/metric-card.tsx` — `formatCompact` pour les KPI
 *   - `components/__/table.tsx` — `formatInteger` pour les compteurs
 *
 */

import { routing, type Locale } from '@/i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// INTERNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Parse une valeur `string | number | bigint` en `number | bigint`.
 *
 * ⚠️ **Précision** — string sans `.` → `BigInt` (pas de perte au-delà
 *    de 2^53). string avec `.` → `Number` (perte négligeable pour GUC).
 *    Ne PAS utiliser pour l'arithmétique — juste pour `Intl.format`.
 */
function parseNumeric(value: string | number | bigint): number | bigint {
  if (typeof value === 'number' || typeof value === 'bigint') return value;
  const trimmed = value.trim();
  if (trimmed === '') return 0;
  if (trimmed.includes('.')) return Number(trimmed);
  try {
    return BigInt(trimmed);
  } catch {
    return Number(trimmed);
  }
}

// ════════════════════════════════════════════════════════════════════════════
// FORMATS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate un nombre avec grouping natif de la locale, sans forcer de
 * décimales (préservation de la précision d'origine).
 *
 * @example
 *   formatNumber(1234.56, 'fr')   // '1 234,56'
 *   formatNumber(1234.50, 'fr')   // '1 234,5'  (pas de pad)
 *   formatNumber(1234, 'fr')      // '1 234'
 *   formatNumber('1234', 'en')    // '1,234'
 *   formatNumber(1234567n, 'fr')  // '1 234 567'  (BigInt préservé)
 */
export function formatNumber(
  value: string | number | bigint,
  locale: Locale = routing.defaultLocale,
): string {
  const parsed = parseNumeric(value);
  if (typeof parsed === 'number' && !Number.isFinite(parsed)) return '—';
  return new Intl.NumberFormat(locale).format(parsed);
}

/**
 * Formate en entier — arrondi à l'entier le plus proche, pas de
 * décimales.
 *
 * @example
 *   formatInteger(1234.6, 'fr')  // '1 235'
 *   formatInteger('1234.4', 'fr') // '1 234'
 */
export function formatInteger(
  value: string | number | bigint,
  locale: Locale = routing.defaultLocale,
): string {
  const parsed = parseNumeric(value);
  if (typeof parsed === 'number' && !Number.isFinite(parsed)) return '—';
  // ⚠️ `BigInt` accepté par Intl, pas besoin de Math.round si déjà entier.
  if (typeof parsed === 'bigint') {
    return new Intl.NumberFormat(locale, {
      maximumFractionDigits: 0,
    }).format(parsed);
  }
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format(parsed);
}

/**
 * Formate avec un nombre EXACT de décimales (pad + arrondi).
 *
 * @example
 *   formatDecimal(1234.5, 2, 'fr')   // '1 234,50'
 *   formatDecimal(1234.567, 2, 'fr') // '1 234,57'
 *   formatDecimal(1234, 4, 'fr')     // '1 234,0000'
 */
export function formatDecimal(
  value: string | number | bigint,
  decimals: number,
  locale: Locale = routing.defaultLocale,
): string {
  const parsed = parseNumeric(value);
  if (typeof parsed === 'number' && !Number.isFinite(parsed)) return '—';
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(parsed);
}

/**
 * Formate un ratio (0–1) en pourcentage.
 *
 * ⚠️ **`value` est un RATIO** — `0.123` → `12,3 %`. PAS `12.3` → `1230 %`.
 *    Si le backend renvoie déjà `12.3` (pourcent), diviser par 100 avant.
 *
 * @example
 *   formatPercent(0.123, 'fr')    // '12,3 %'
 *   formatPercent(1, 'fr')        // '100 %'
 *   formatPercent(0.005, 'fr', 2) // '0,50 %'
 */
export function formatPercent(
  value: number,
  locale: Locale = routing.defaultLocale,
  decimals = 1,
): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/**
 * Formate un nombre en forme compacte (`1,2 k`, `1,2 M`, `1,2 Md`).
 *
 * ⚠️ **Utilisé pour les KPI dashboard** — jamais pour un montant
 *    affiché à un utilisateur qui doit voir la valeur exacte (facture,
 *    reçu). Préférer `formatMoney` / `formatNumber` dans ce cas.
 *
 * @example
 *   formatCompact(1234, 'fr')     // '1,2 k'
 *   formatCompact(1234567, 'fr')  // '1,2 M'
 *   formatCompact(999, 'fr')      // '999'
 */
export function formatCompact(
  value: string | number | bigint,
  locale: Locale = routing.defaultLocale,
): string {
  const parsed = parseNumeric(value);
  if (typeof parsed === 'number' && !Number.isFinite(parsed)) return '—';
  return new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(parsed);
}
