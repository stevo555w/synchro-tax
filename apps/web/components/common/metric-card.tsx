/**
 * Rôle : **Carte KPI / métrique** — affiche une valeur numérique
 * (montant, compteur, pourcentage, durée) avec titre, tendance
 * optionnelle (variation vs période précédente), icône et description.
 * Composant clé des dashboards (`/o/:id/dashboard`, `/admin`,
 * `/me/preferences`).
 *
 * **4 modes de rendu de la valeur** :
 *
 *   1. **`valueType="number"`** (défaut) — nombre formaté via
 *      `formatNumber` (grouping + décimales préservées).
 *   2. **`valueType="money"`** — montant NUMERIC PostgreSQL (string)
 *      rendu via `<MoneyAmount size="xl" />` (symbole + devise).
 *   3. **`valueType="percent"`** — ratio 0–1 rendu via `formatPercent`
 *      (`0.123` → `12,3 %`).
 *   4. **`valueType="custom"`** — `children` (ReactNode libre) rendu
 *      à la place de la valeur. Pour les KPI non-numériques (badge,
 *      avatar, liste de tags).
 *
 * **3 variantes de tendance** (`trend`) :
 *
 *   - **`trend.value`** — variation numérique en pourcentage (`+12.5`
 *     affiche `+12,5 %`).
 *   - **`trend.direction`** — `'up' | 'down' | 'flat'` (flèche + couleur).
 *   - **`trend.colorMode`** — `'semantic'` (défaut : up=vert,
 *     down=rouge, flat=neutre) ou `'inverted'` (up=rouge, down=vert
 *     pour les métriques « moins c'est mieux » comme les erreurs,
 *     la latence).
 *
 * ⚠️ **`inverted` — critique pour les métriques négatives** — une KPI
 *    « taux d'erreur » qui passe de 5 % à 3 % (baisse) est une BONNE
 *    nouvelle → doit être affichée en VERT avec une flèche vers le bas.
 *    Sans `colorMode="inverted"`, la flèche vers le bas serait rouge
 *    (faux signal). Toujours choisir `inverted` pour :
 *    - erreurs, échecs, latence, coûts ;
 *    - dettes, tickets ouverts, churn.
 *
 * ⚠️ **`loading` — affiche un skeleton** — pendant le fetch initial,
 *    afficher `<Skeleton>` à la place de la valeur éviterait un
 *    « 0 » trompeur. Le composant gère ce cas : `loading` rend un
 *    `<Skeleton>` de la même taille que la valeur (pas de saut de
 *    layout).
 *
 * ⚠️ **`icon` — nom canonique (lucide-style)** — passer `'Chart'`,
 *    `'Users'`, `'Wallet'`… Le composant résout via `<Icon />` (mapping
 *    hugeicons). Un nom inconnu tombe sur `CircleIcon` (fallback safe).
 *
 * ⚠️ **Pas de graphique** — ce composant affiche un NOMBRE + une
 *    TENDANCE textuelle. Pour un sparkline / graphique, utiliser
 *    `components/charts/*` (recharts à venir). La tendance ici est
 *    une flèche + pourcentage, pas une courbe.
 *
 * Dépend de :
 *   - `@/components/common/icon` (`Icon`)
 *   - `@/components/common/money-amount` (`MoneyAmount`)
 *   - `@/components/common/skeleton` (`Skeleton`)
 *   - `@/lib/format/number` (`formatNumber`, `formatPercent`)
 *   - `@/lib/constants/config` (`CurrencyCode`, `DEFAULT_CURRENCY`)
 *   - `@hugeicons/core-free-icons` (`ArrowUp01Icon`, `ArrowDown01Icon`,
 *     `MinusSignIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/o/[organizationId]/dashboard/page.tsx` — 4 KPI
 *     (CA, factures, clients, marge)
 *   - `app/[locale]/(app)/admin/page.tsx` — KPI plateforme (users,
 *     orgs, anomalies)
 *   - `app/[locale]/(app)/o/[organizationId]/marketplace/page.tsx` —
 *     KPI catalogue (produits, vues, clics)
 *   - `features/invoicing/components/invoice-stats.tsx` — 3 KPI factures
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { ArrowDown01Icon, ArrowUp01Icon, MinusSignIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ReactNode } from 'react';

import { cn } from '@workspace/ui/lib/utils';

import { DEFAULT_CURRENCY, type CurrencyCode } from '@/lib/constants/config';
import { formatNumber, formatPercent } from '@/lib/format/number';

import { Icon } from './icon';
import { MoneyAmount } from './money-amount';
import { Skeleton } from './skeleton';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mode de rendu de la valeur.
 */
export type MetricValueType = 'number' | 'money' | 'percent' | 'custom';

/**
 * Direction de la tendance.
 */
export type MetricTrendDirection = 'up' | 'down' | 'flat';

/**
 * Mode de colorisation de la tendance.
 *
 *   - `'semantic'` (défaut) — `up` = vert, `down` = rouge, `flat` = neutre ;
 *   - `'inverted'` — `up` = rouge, `down` = vert, `flat` = neutre. Pour
 *     les métriques où « moins c'est mieux » (erreurs, latence, coûts).
 */
export type MetricTrendColorMode = 'semantic' | 'inverted';

/**
 * Configuration de la tendance.
 */
export interface MetricTrend {
  /** Variation numérique (ex. `12.5` → `+12,5 %`). */
  value?: number;
  /** Direction (défaut déduite de `value` si fourni, sinon `'flat'`). */
  direction?: MetricTrendDirection;
  /** Mode de colorisation (défaut `'semantic'`). */
  colorMode?: MetricTrendColorMode;
  /** Label custom (override `+12,5 %`). */
  label?: string;
}

/**
 * Props du `<MetricCard>`.
 */
export interface MetricCardProps {
  /** Titre de la carte (`'Chiffre d'affaires'`). */
  title: string;
  /** Description optionnelle sous le titre. */
  description?: string;
  /**
   * Valeur — `number` (rendu via `formatNumber`), `string` (rendu via
   * `MoneyAmount` si `valueType="money"`, sinon tel quel), ou `null`
   * (affiche `—`).
   */
  value?: number | string | null;
  /** Mode de rendu de la valeur (défaut `'number'`). */
  valueType?: MetricValueType;
  /** Devise (uniquement pour `valueType="money"`, défaut `XAF`). */
  currency?: CurrencyCode;
  /** Contenu custom (uniquement pour `valueType="custom"`). */
  children?: ReactNode;
  /** Tendance optionnelle. */
  trend?: MetricTrend;
  /** Icône canonique (lucide-style) affichée en haut à droite. */
  icon?: string;
  /** Skeleton pendant le chargement (défaut `false`). */
  loading?: boolean;
  /** Classe CSS additionnelle. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Résout la direction de la tendance — priorité à `trend.direction`,
 * sinon déduite de `trend.value`.
 */
function resolveDirection(trend?: MetricTrend): MetricTrendDirection {
  if (!trend) return 'flat';
  if (trend.direction) return trend.direction;
  if (trend.value === undefined) return 'flat';
  if (trend.value > 0) return 'up';
  if (trend.value < 0) return 'down';
  return 'flat';
}

/**
 * Retourne les classes couleur pour la tendance selon `direction` et
 * `colorMode`.
 */
function trendColorClasses(
  direction: MetricTrendDirection,
  colorMode: MetricTrendColorMode,
): string {
  if (direction === 'flat') return 'text-muted-foreground';
  const isPositive = colorMode === 'semantic' ? direction === 'up' : direction === 'down';
  return isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400';
}

/**
 * Composant icône de tendance selon `direction`.
 */
function trendIcon(direction: MetricTrendDirection) {
  if (direction === 'up') return ArrowUp01Icon;
  if (direction === 'down') return ArrowDown01Icon;
  return MinusSignIcon;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Carte KPI / métrique.
 *
 * @example KPI chiffre d'affaires (money + tendance positive)
 *   ```tsx
 *   <MetricCard
 *     title="Chiffre d'affaires"
 *     value="12500000.00"
 *     valueType="money"
 *     currency="XAF"
 *     icon="Chart"
 *     trend={{ value: 12.5, direction: 'up' }}
 *   />
 *   ```
 *
 * @example KPI taux d'erreur (inverted — baisse = vert)
 *   ```tsx
 *   <MetricCard
 *     title="Taux d'erreur"
 *     value={0.03}
 *     valueType="percent"
 *     icon="Alert"
 *     trend={{ value: -40, direction: 'down', colorMode: 'inverted' }}
 *   />
 *   // → '3 %' avec flèche vers le bas, en VERT
 *   ```
 *
 * @example KPI custom (badge / avatar)
 *   ```tsx
 *   <MetricCard title="Statut" valueType="custom" icon="ShieldCheck">
 *     <StatusBadge status="active" />
 *   </MetricCard>
 *   ```
 *
 * @example Loading (skeleton)
 *   ```tsx
 *   <MetricCard title="CA" loading valueType="money" />
 *   ```
 */
export function MetricCard({
  title,
  description,
  value,
  valueType = 'number',
  currency = DEFAULT_CURRENCY,
  children,
  trend,
  icon,
  loading = false,
  className,
}: MetricCardProps) {
  // ── Valeur ─────────────────────────────────────────────────────────
  let valueContent: ReactNode;

  if (loading) {
    // Skeleton de la taille de la valeur (24px pour xl)
    valueContent = <Skeleton className="h-8 w-32" />;
  } else if (valueType === 'custom') {
    valueContent = children ?? <span className="text-muted-foreground">—</span>;
  } else if (valueType === 'money') {
    if (value === null || value === undefined) {
      valueContent = <span className="text-muted-foreground text-2xl sm:text-3xl">—</span>;
    } else {
      valueContent = (
        <MoneyAmount
          amount={String(value)}
          currency={currency}
          variant="block"
          size="xl"
          compact={false}
        />
      );
    }
  } else if (valueType === 'percent') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      valueContent = <span className="text-muted-foreground text-2xl sm:text-3xl">—</span>;
    } else {
      valueContent = (
        <span className="text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
          {formatPercent(value)}
        </span>
      );
    }
  } else {
    // number
    if (value === null || value === undefined) {
      valueContent = <span className="text-muted-foreground text-2xl sm:text-3xl">—</span>;
    } else {
      valueContent = (
        <span className="text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
          {formatNumber(value)}
        </span>
      );
    }
  }

  // ── Tendance ───────────────────────────────────────────────────────
  let trendContent: ReactNode = null;
  if (trend && !loading) {
    const direction = resolveDirection(trend);
    const colorClasses = trendColorClasses(direction, trend.colorMode ?? 'semantic');
    const TrendIcon = trendIcon(direction);
    const trendLabel =
      trend.label ??
      (trend.value !== undefined
        ? `${trend.value > 0 ? '+' : ''}${formatNumber(trend.value)} %`
        : direction === 'up'
          ? 'Hausse'
          : direction === 'down'
            ? 'Baisse'
            : 'Stable');

    trendContent = (
      <div className={cn('flex items-center gap-1 text-xs', colorClasses)}>
        <HugeiconsIcon icon={TrendIcon} className="size-3.5" aria-hidden="true" />
        <span className="font-medium tabular-nums">{trendLabel}</span>
      </div>
    );
  }

  return (
    <div
      className={cn('bg-card flex flex-col gap-3 rounded-xl border p-5', className)}
      role="group"
      aria-label={`Métrique : ${title}`}
    >
      {/* Header : titre + icône */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-muted-foreground text-sm font-medium">{title}</h3>
          {description && <p className="text-muted-foreground/80 mt-0.5 text-xs">{description}</p>}
        </div>
        {icon && !loading && (
          <div
            className="bg-secondary text-secondary-foreground flex size-9 shrink-0 items-center justify-center rounded-full"
            aria-hidden="true"
          >
            <Icon name={icon} size={18} />
          </div>
        )}
      </div>

      {/* Valeur + tendance */}
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">{valueContent}</div>
        {trendContent}
      </div>
    </div>
  );
}

MetricCard.displayName = 'MetricCard';
