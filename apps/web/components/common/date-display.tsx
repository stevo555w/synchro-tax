/**
 * Rôle : **Affichage de date/datetime** avec formats multiples,
 * tooltip optionnel (valeur absolue au survol), temps relatif, et
 * localisation CEMAC par défaut. Consomme `lib/format/date.ts` —
 * **source de vérité UNIQUE** pour le formatage des dates.
 *
 * **3 modes d'affichage** :
 *
 *   1. **`variant="short"`** (défaut) — `02/11/2026`. Compact pour les
 *      tableaux, listes, cellules de colonne.
 *
 *   2. **`variant="long"`** — `2 novembre 2026`. Pour les fiches détail,
 *      PDFs, en-têtes de document.
 *
 *   3. **`variant="datetime"`** — `02/11/2026 14:30`. Pour les logs,
 *      timelines, événements.
 *
 *   4. **`variant="relative"`** — `il y a 2 min`. Pour les activités
 *      récentes (notifications, audit trail). Le `title` (tooltip natif)
 *      porte la valeur absolue pour les curieux.
 *
 *   5. **`variant="time"`** — `14:30`. Pour les événements du jour.
 *
 * ⚠️ **`tooltip` (défaut `true` en mode relatif)** — un `<time>` HTML
 *    est toujours rendu avec `dateTime={iso}` (machine-readable) et
 *    `title={absolute}` (tooltip natif, pas de composant Popover).
 *    Utiliser le composant `Tooltip` shadcn uniquement si `showTooltip`
 *    est explicitement demandé — coûteux en DOM pour des listes.
 *
 * ⚠️ **`null` / `undefined` / `''` / invalide → `'—'`** (em-dash
 *    Unicode, pas un tiret). Jamais `'Invalid Date'`. Le helper
 *    `parseDate` de `lib/format/date.ts` garantit ce comportement —
 *    ne PAS réimplémenter.
 *
 * ⚠️ **`<time dateTime>` — SEO + accessibilité** — le `dateTime` porte
 *    l'ISO 8601 (`'2026-11-02T14:30:00Z'`) pour les crawlers et les
 *    lecteurs d'écran. Les humains voient la version localisée. Règle
 *    W3C `<time>` : `dateTime` est OBLIGATOIRE si le contenu textuel
 *    n'est pas une date machine-readable.
 *
 * ⚠️ **Timezone** — par défaut `Africa/Douala` (WAT, UTC+1, CEMAC).
 *    Configurable via `timeZone` prop si un contexte nécessite un
 *    autre fuseau (ex. audit trail international). La valeur par
 *    défaut est définie dans `DEFAULT_TIMEZONE` (`lib/constants/config`).
 *
 * ⚠️ **Locale** — par défaut `routing.defaultLocale` (fr). Passer
 *    `locale` explicitement pour forcer une autre langue. Utile pour
 *    les emails / PDFs multilingues.
 *
 * Dépend de :
 *   - `@/lib/format/date` (`formatDate`, `formatDateLong`,
 *     `formatDateTime`, `formatTime`, `formatRelative`)
 *   - `@/i18n/routing` (`routing`, `Locale`)
 *   - `@/lib/constants/config` (`DEFAULT_TIMEZONE`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/common/audit-timeline.tsx` — `variant="relative"`
 *   - `features/_/tables/*.columns.tsx` — `variant="short"` / `"datetime"`
 *   - `features/_/pdf/*.tsx` — `variant="long"`
 *   - `components/layout/notification-item.tsx` — `variant="relative"`
 *   - Toute page affichant un timestamp
 *
 * Migrations d'origine : aucune (formatage pur).
 */

'use client';

import { cn } from '@workspace/ui/lib/utils';

import { routing, type Locale } from '@/i18n/routing';
import { DEFAULT_TIMEZONE } from '@/lib/constants/config';
import {
  formatDate,
  formatDateLong,
  formatDateTime,
  formatRelative,
  formatTime,
} from '@/lib/format/date';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/** Variante de format. */
export type DateDisplayVariant = 'short' | 'long' | 'datetime' | 'relative' | 'time';

/**
 * Props du `<DateDisplay>`.
 */
export interface DateDisplayProps {
  /** Date ISO / Date / number (timestamp ms). */
  value: string | Date | number | null | undefined;
  /** Format d'affichage (défaut `'short'`). */
  variant?: DateDisplayVariant;
  /** Locale (défaut `routing.defaultLocale`). */
  locale?: Locale;
  /** Fuseau horaire (défaut `DEFAULT_TIMEZONE` = `Africa/Douala`). */
  timeZone?: string;
  /** Afficher la valeur absolue en tooltip (défaut `true` si relative). */
  showTooltip?: boolean;
  /** Classe CSS additionnelle. */
  className?: string;
  /** Rendu inline (`<span>`) ou bloc (`<div>`). */
  as?: 'span' | 'div' | 'time';
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Affiche une date formatée selon la variante.
 *
 * @example Tableau — date courte
 *   ```tsx
 *   <DateDisplay value={invoice.issuedAt} />
 *   // → '02/11/2026'
 *   ```
 *
 * @example Fiche détail — date longue
 *   ```tsx
 *   <DateDisplay value={invoice.issuedAt} variant="long" />
 *   // → '2 novembre 2026'
 *   ```
 *
 * @example Timeline — relatif avec tooltip absolu
 *   ```tsx
 *   <DateDisplay value={event.occurred_at} variant="relative" />
 *   // → 'il y a 2 min'  (hover → '02/11/2026 14:30')
 *   ```
 *
 * @example Forcer une locale
 *   ```tsx
 *   <DateDisplay value={date} variant="long" locale="en" />
 *   // → '2 November 2026'
 *   ```
 */
export function DateDisplay({
  value,
  variant = 'short',
  locale = routing.defaultLocale,
  timeZone = DEFAULT_TIMEZONE,
  showTooltip,
  className,
  as,
}: DateDisplayProps) {
  // ── Rendu selon la variante ─────────────────────────────────────────
  let text: string;
  switch (variant) {
    case 'long':
      text = formatDateLong(value, locale, timeZone);
      break;
    case 'datetime':
      text = formatDateTime(value, locale, timeZone);
      break;
    case 'relative':
      text = formatRelative(value, locale);
      break;
    case 'time':
      text = formatTime(value, locale, timeZone);
      break;
    case 'short':
    default:
      text = formatDate(value, locale, timeZone);
      break;
  }

  // ── ISO pour <time dateTime> ────────────────────────────────────────
  const isoValue =
    value instanceof Date
      ? value.toISOString()
      : typeof value === 'number'
        ? new Date(value).toISOString()
        : typeof value === 'string' && value
          ? value
          : undefined;

  // ── Tooltip — valeur absolue (défaut si relative) ───────────────────
  const shouldShowTooltip = showTooltip ?? variant === 'relative';
  const title = shouldShowTooltip && isoValue ? formatDateTime(value, locale, timeZone) : undefined;

  // ── Élément rendu ───────────────────────────────────────────────────
  const Element = as ?? (variant === 'relative' ? 'span' : 'time');

  const commonProps = {
    className: cn('tabular-nums', variant === 'relative' && 'text-muted-foreground', className),
    title,
  };

  if (Element === 'time') {
    return (
      <time {...commonProps} dateTime={isoValue}>
        {text}
      </time>
    );
  }

  if (Element === 'div') {
    return <div {...commonProps}>{text}</div>;
  }

  return <span {...commonProps}>{text}</span>;
}

DateDisplay.displayName = 'DateDisplay';
