/**
 * Rôle : **Formatage des dates et dates-heures** — localisé (via
 * `Intl.DateTimeFormat`) et fuseau-aware (`Africa/Douala` par défaut,
 * CEMAC = UTC+1). Supporte : formats court / long / date-heure / time /
 * mois-année / relatif / ISO.
 *
 * 7 exports :
 *
 *   1. **`formatDate(date, locale?, tz?)`** — `02/11/2026`
 *   2. **`formatDateLong(date, locale?, tz?)`** — `2 novembre 2026`
 *   3. **`formatDateTime(date, locale?, tz?)`** — `02/11/2026 14:30`
 *   4. **`formatTime(date, locale?, tz?)`** — `14:30`
 *   5. **`formatMonthYear(date, locale?, tz?)`** — `novembre 2026`
 *   6. **`formatRelative(date, locale?)`** — `il y a 2 min` /
 *      `dans 3 h` / `hier`
 *   7. **`formatIsoDate(date)`** — `2026-11-02` (pour `<input type="date">`)
 *
 * ⚠️ **Timezone par défaut `Africa/Douala`** — tous les pays CEMAC
 *    sont en WAT (UTC+1 sans DST). Source de vérité :
 *    `DEFAULT_TIMEZONE` de `@/lib/constants/config`.
 *
 * ⚠️ **Dates invalides** — `null`, `''`, `'abc'`, `NaN`, `Infinity`
 *    produisent `'—'` (em-dash Unicode) plutôt que `'Invalid Date'`
 *    ou `RangeError: Invalid time value`.
 *
 * ⚠️ **`formatRelative` — granularité** :
 *      - `< 1 min` → secondes (`il y a 45 secondes`) ;
 *      - `< 1 h` → minutes (`il y a 5 minutes`) ;
 *      - `< 24 h` → heures (`il y a 3 heures`) ;
 *      - `< 7 j` → jours (`hier`, `il y a 3 jours`) ;
 *      - `< 30 j` → semaines (`il y a 2 semaines`) ;
 *      - `< 12 mois` → mois (`il y a 3 mois`) ;
 *      - sinon → années (`il y a 2 ans`).
 *    `numeric: 'auto'` permet `hier`/`aujourd'hui`/`demain` en français.
 *
 * ⚠️ **Signe de `diffMs`** — `formatRelative` accepte les dates
 *    FUTURES (affiche `dans 3 h`) et PASSÉES (`il y a 2 min`). Le
 *    signe est calculé côté `Intl.RelativeTimeFormat` (négatif =
 *    passé, positif = futur).
 *
 * ⚠️ **`formatIsoDate`** — `YYYY-MM-DD` (pas d'heure, pas de fuseau).
 *    Utilisé pour `<input type="date">` dont la `value` doit être
 *    une string ISO sans heure (sinon interprétation comme UTC).
 *
 * Dépend de :
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *   - `@/lib/constants/config` (`DEFAULT_TIMEZONE`)
 *
 * Utilisé par :
 *   - `components/__/date-display.tsx` — `formatDate` / `formatRelative`
 *   - `features/__/tables/*.tsx` — `formatDate` / `formatDateTime`
 *   - `features/__/pdf/*.tsx` — `formatDateLong` pour les factures
 *   - `components/__/form/date-picker.tsx` — `formatIsoDate`
 *   - `hooks/use-relative-time.ts` — `formatRelative` (potentiel)
 *
 * Migrations d'origine : aucune (formatage pur — les timestamps viennent
 * des colonnes `timestamptz` PostgreSQL).
 */

import { routing, type Locale } from '@/i18n/routing';
import { DEFAULT_TIMEZONE } from '@/lib/constants/config';

// ════════════════════════════════════════════════════════════════════════════
// INTERNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Parse une entrée `Date | string | number` en `Date` valide.
 * Retourne `null` si la valeur est invalide (NaN, '', 'abc', null).
 */
function parseDate(input: Date | string | number | null | undefined): Date | null {
  if (input == null) return null;
  const d = input instanceof Date ? input : new Date(input);
  return Number.isFinite(d.getTime()) ? d : null;
}

// ════════════════════════════════════════════════════════════════════════════
// FORMATS STANDARDS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate une date au format court (`02/11/2026`).
 *
 * @example
 *   formatDate('2026-11-02T14:30:00Z', 'fr')  // '02/11/2026'
 *   formatDate(null)                           // '—'
 */
export function formatDate(
  date: Date | string | number | null | undefined,
  locale: Locale = routing.defaultLocale,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  const d = parseDate(date);
  if (!d) return '—';
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Formate une date au format long (`2 novembre 2026`).
 *
 * @example
 *   formatDateLong('2026-11-02T14:30:00Z', 'fr')  // '2 novembre 2026'
 */
export function formatDateLong(
  date: Date | string | number | null | undefined,
  locale: Locale = routing.defaultLocale,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  const d = parseDate(date);
  if (!d) return '—';
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(d);
}

/**
 * Formate une date + heure (`02/11/2026 14:30`).
 *
 * @example
 *   formatDateTime('2026-11-02T14:30:00Z', 'fr')  // '02/11/2026 14:30'
 */
export function formatDateTime(
  date: Date | string | number | null | undefined,
  locale: Locale = routing.defaultLocale,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  const d = parseDate(date);
  if (!d) return '—';
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/**
 * Formate uniquement l'heure (`14:30`).
 *
 * @example
 *   formatTime('2026-11-02T14:30:00Z', 'fr')  // '14:30'
 */
export function formatTime(
  date: Date | string | number | null | undefined,
  locale: Locale = routing.defaultLocale,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  const d = parseDate(date);
  if (!d) return '—';
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

/**
 * Formate un nombre de secondes en `MM:SS` (padding 2 chiffres).
 *
 * @example
 *   formatTime(90)   // → '1:30'
 *   formatTime(5)    // → '0:05'
 *   formatTime(600)  // → '10:00'
 */
export function formatTimeSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Formate mois + année (`novembre 2026`).
 *
 * @example
 *   formatMonthYear('2026-11-02T14:30:00Z', 'fr')  // 'novembre 2026'
 */
export function formatMonthYear(
  date: Date | string | number | null | undefined,
  locale: Locale = routing.defaultLocale,
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  const d = parseDate(date);
  if (!d) return '—';
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    year: 'numeric',
    month: 'long',
  }).format(d);
}

// ════════════════════════════════════════════════════════════════════════════
// FORMAT RELATIF
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate une date en relatif (`il y a 2 min`, `dans 3 h`, `hier`).
 *
 * @example
 *   formatRelative(Date.now() - 90_000, 'fr')   // 'il y a 2 minutes'
 *   formatRelative(Date.now() + 3_600_000, 'fr') // 'dans 1 heure'
 *   formatRelative(Date.now() - 86_400_000, 'fr') // 'hier'
 *   formatRelative(null, 'fr')                    // '—'
 */
export function formatRelative(
  date: Date | string | number | null | undefined,
  locale: Locale = routing.defaultLocale,
): string {
  const d = parseDate(date);
  if (!d) return '—';

  const diffMs = d.getTime() - Date.now();
  const absMs = Math.abs(diffMs);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const week = 7 * day;
  const month = 30 * day;
  const year = 365 * day;

  if (absMs < minute) {
    return rtf.format(Math.round(diffMs / 1000), 'second');
  }
  if (absMs < hour) {
    return rtf.format(Math.round(diffMs / minute), 'minute');
  }
  if (absMs < day) {
    return rtf.format(Math.round(diffMs / hour), 'hour');
  }
  if (absMs < week) {
    return rtf.format(Math.round(diffMs / day), 'day');
  }
  if (absMs < month) {
    return rtf.format(Math.round(diffMs / week), 'week');
  }
  if (absMs < year) {
    return rtf.format(Math.round(diffMs / month), 'month');
  }
  return rtf.format(Math.round(diffMs / year), 'year');
}

// ════════════════════════════════════════════════════════════════════════════
// FORMAT ISO (input HTML)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Formate une date en ISO `YYYY-MM-DD` (fuseau LOCAL — pas UTC).
 *
 * ⚠️ **Pour `<input type="date">`** — la `value` doit être une string
 *    ISO sans heure (`'2026-11-02'`), sinon le navigateur interprète
 *    comme UTC et peut décaler d'un jour.
 *
 * ⚠️ **Pas de `toISOString()`** — `new Date().toISOString()` retourne
 *    UTC (`'2026-11-02T23:00:00Z'` peut être le 3 novembre en WAT).
 *    Cette fonction utilise les getters locaux (`getFullYear`,
 *    `getMonth`, `getDate`) pour produire la date de l'utilisateur.
 *
 * @example
 *   formatIsoDate(new Date(2026, 10, 2))  // '2026-11-02'
 *   formatIsoDate('2026-11-02T14:30:00Z') // '2026-11-02'
 */
export function formatIsoDate(date: Date | string | number | null | undefined): string {
  const d = parseDate(date);
  if (!d) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
