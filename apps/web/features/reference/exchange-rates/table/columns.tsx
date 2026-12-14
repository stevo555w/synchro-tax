'use client';

/**
 * Rôle : **Fabrique de colonnes de la table des taux de change** —
 * append-only, lecture prioritaire, édition préparée pour le futur.
 *
 * **Structure** — 10 colonnes possibles :
 *
 *   1. `baseCurrency`    — code monospace et nom résolu (lecture seule)
 *   2. `quoteCurrency`   — code monospace et nom résolu (lecture seule)
 *   3. `rate`            — décimal exact, monospace (éditable *préparé*)
 *   4. `rateDate`        — date localisée (lecture seule)
 *   5. `source`          — badge sémantique (lecture seule, immuable)
 *   6. `sourceReference` — texte tronqué (éditable *préparé*)
 *   7. `isFixed`         — badge avec icône (lecture seule — invariant
 *                          `is_fixed = (source = 'fixed_parity')`)
 *   8. `recordedBy`      — utilisateur + avatar ou « Automatique »
 *   9. `recordedAt`      — datetime
 *  10. `actions`         — menu (consulter uniquement)
 *
 * **Deux modes** (`variant`) :
 *
 *   - `'simple'` (défaut) — toutes colonnes en lecture seule.
 *     Badges via `createBadgeColumn`, devises via `ReferenceLink`,
 *     dates via `DateDisplay`.
 *
 *   - `'editable'` — **préparation uniquement** :
 *     - `rate` et `sourceReference` utilisent `createEditableColumn`
 *       avec `renderRead` séparé (chip monospace / texte tronqué) ;
 *     - **`id`, `baseCurrency`, `quoteCurrency`, `rateDate`, `source`,
 *       `isFixed`, `recordedBy`, `recordedAt`** restent en lecture
 *       (sémantiquement immuables) ;
 *     - **aucune écriture ne passera** — le trigger
 *       `exchange_rates_append_only` rejette toute mutation.
 *
 * **Factories réutilisées** — `createBadgeColumn` et
 * `createEditableColumn` viennent du module partagé
 * `@/components/tables/factory`. La seule factory locale est
 * `createRateColumn` (affiche un décimal NUMERIC, différent d'un code
 * ISO). Les devises utilisent `ReferenceLink` pour conserver le code
 * cliquable et afficher le nom fourni par le parent.
 *
 * ⚠️ **`rate` — affichage SANS fond `bg-muted`** — le taux est un
 *    coefficient de conversion, pas un montant monétaire. Un chip
 *    `bg-muted` serait visuellement trompeur (ressemble à un badge
 *    de statut). On garde un `font-mono text-sm tabular-nums` sur fond
 *    transparent — le contraste typographique suffit.
 *
 * ⚠️ **`source` — immuable** — `is_fixed = (source = 'fixed_parity')`
 *    est un CHECK PostgreSQL. Éditer `source` sans ajuster `isFixed`
 *    (ou inversement) violerait l'invariant. Les deux restent en
 *    lecture seule, même en variante `'editable'`.
 *
 * ⚠️ **Traçabilité** — `recordedBy` et `recordedAt` sont visibles par
 *    défaut. Chaque colonne peut être retirée via `columnConfig`.
 *
 * ⚠️ **`actions` — `onViewDetails` uniquement** — pas d'edit, pas de
 *    delete. Menu à une seule entrée si `onViewDetails` fourni, rien
 *    sinon.
 *
 * ⚠️ **Tri — `enableSorting`** — `rate` et `source` ont
 *    `enableSorting: false` : le backend trie déjà par
 *    `rateDate DESC, id DESC` et l'API n'expose pas d'alternatives.
 *    `rateDate`, `baseCurrency`, `quoteCurrency` sont triables
 *    (`enableSorting: true`) — le tri est **client-side** (TanStack
 *    Table) sur la page courante uniquement.
 *
 * Dépend de :
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `zod` (`z`)
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `@hugeicons/core-free-icons` (`CheckmarkCircle02Icon`,
 *     `CancelCircleIcon`, `InformationCircleIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@/components/common/unavailable-value` (`UnavailableValue`)
 *   - `@/components/tables/data-table-column-header` (`DataTableColumnHeader`)
 *   - `@/components/tables/data-table-row-actions` (`DataTableRowActions`)
 *   - `@/components/tables/factory`
 *     (`createBadgeColumn`, `createEditableColumn`, `ReferenceLink`)
 *   - `./types` (`ExchangeRateColumnsOptions`, `ExchangeRateRow`,
 *     `ExchangeRateSource`)
 *
 * Utilisé par :
 *   - `apps/web/features/reference/exchange-rates/table/table.tsx`
 */

import {
  BankIcon,
  CalculatorIcon,
  CardExchangeIcon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Clock01Icon,
  Coins01Icon,
  File02Icon,
  InformationCircleIcon,
  UserIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useLocale, useTranslations } from 'next-intl';
import { z } from 'zod';

import type { CurrencyResponse } from '@workspace/contracts';

import { DateDisplay } from '@/components/common/date-display';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createBadgeColumn,
  createEditableColumn,
  ReferenceLink,
  UserReferenceCell,
} from '@/components/tables/factory';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

import type { ExchangeRateColumnsOptions, ExchangeRateRow, ExchangeRateSource } from './types';

// ════════════════════════════════════════════════════════════════════════════
// HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes de la table des taux de change.
 *
 * @param options — actions + config + variant + onUpdate.
 * @returns Tableau `ColumnDef<ExchangeRateRow>` prêt à consommer.
 *
 * @example Mode lecture seule (production actuelle)
 *   ```tsx
 *   const columns = useExchangeRateColumns({
 *     actions: { onViewDetails: setSelectedRate },
 *   });
 *   ```
 *
 * @example Mode édition (préparation — backend rejette les écritures)
 *   ```tsx
 *   const columns = useExchangeRateColumns({
 *     variant: 'editable',
 *     onUpdateExchangeRate: async (rate, body) => {
 *       // ⚠️ Échouera 409/405 — trigger append-only
 *       await updateRate.mutateAsync({ id: rate.id, body });
 *     },
 *   });
 *   ```
 */
export function useExchangeRateColumns(
  options: ExchangeRateColumnsOptions = {},
): ColumnDef<ExchangeRateRow>[] {
  const t = useTranslations('admin.reference.exchangeRates');
  const tTables = useTranslations('tables');
  const locale = useLocale();
  const config = options.columnConfig ?? {};
  const actions = options.actions;
  const currenciesByCode = new Map(
    (options.currencies ?? []).map((currency) => [currency.code, currency]),
  );
  const isEditable = options.variant === 'editable' && options.onUpdateExchangeRate !== undefined;
  const update = options.onUpdateExchangeRate;
  const columns: ColumnDef<ExchangeRateRow>[] = [];

  // ─────────────────────────────────────────────────────────────────────
  // 1. baseCurrency — chip monospace (lecture seule, immuable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showBaseCurrency !== false) {
    columns.push(
      createCurrencyColumn({
        accessorKey: 'baseCurrency',
        title: t('table.baseCurrency'),
        icon: Coins01Icon,
        currenciesByCode,
        unavailableLabel: tTables('notProvided'),
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 2. quoteCurrency — chip monospace (lecture seule, immuable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showQuoteCurrency !== false) {
    columns.push(
      createCurrencyColumn({
        accessorKey: 'quoteCurrency',
        title: t('table.quoteCurrency'),
        icon: CardExchangeIcon,
        currenciesByCode,
        unavailableLabel: tTables('notProvided'),
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 3. rate — décimal exact (éditable *préparé*)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showRate !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<ExchangeRateRow, string>({
          accessorKey: 'rate',
          title: t('table.rate'),
          icon: CalculatorIcon,
          editType: 'text',
          schema: z.string().regex(/^\d+(\.\d+)?$/, 'Taux décimal requis'),
          renderRead: (value) => <RateCell value={value} />,
          onSave: (rate, nextRate) => update(rate, { rate: nextRate }),
          size: 180,
        }),
      );
    } else {
      columns.push(createRateColumn(t));
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 4. rateDate — date localisée (lecture seule)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showRateDate !== false) {
    columns.push({
      accessorKey: 'rateDate',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.rateDate')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) => (
        <DateDisplay
          value={row.original.rateDate}
          locale={locale}
          className="text-sm tabular-nums"
        />
      ),
      enableSorting: true,
      enableHiding: true,
      size: 145,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 5. source — badge sémantique (lecture seule, immuable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showSource !== false) {
    columns.push(
      createBadgeColumn<ExchangeRateRow, ExchangeRateSource>({
        accessorKey: 'source',
        title: t('table.source'),
        icon: BankIcon,
        getColor: (source) =>
          source === 'fixed_parity' ? 'default' : source === 'manual' ? 'secondary' : 'outline',
        getLabel: (source) => t(`sources.${source}`),
        size: 170,
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 6. sourceReference — texte tronqué (éditable *préparé*)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showSourceReference !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<ExchangeRateRow, string>({
          accessorKey: 'sourceReference',
          title: t('table.sourceReference'),
          editType: 'text',
          schema: z.string().trim().min(1).max(200),
          renderRead: (value) => (
            <SourceReferenceCell value={value} unavailableLabel={tTables('notProvided')} />
          ),
          onSave: (rate, ref) => update(rate, { sourceReference: ref }),
          size: 240,
        }),
      );
    } else {
      columns.push({
        accessorKey: 'sourceReference',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('table.sourceReference')}
            icon={File02Icon}
          />
        ),
        cell: ({ row }) => (
          <SourceReferenceCell
            value={row.original.sourceReference}
            unavailableLabel={tTables('notProvided')}
          />
        ),
        enableSorting: false,
        enableHiding: true,
        size: 240,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 7. isFixed — badge avec icône (lecture seule — invariant source)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showFixed !== false) {
    columns.push(
      createBadgeColumn<ExchangeRateRow, boolean>({
        accessorKey: 'isFixed',
        title: t('table.fixed'),
        icon: CheckmarkCircle02Icon,
        getColor: (isFixed) => (isFixed ? 'secondary' : 'outline'),
        getLabel: (isFixed) => t(isFixed ? 'values.fixed' : 'values.variable'),
        getIcon: (isFixed) => (isFixed ? CheckmarkCircle02Icon : CancelCircleIcon),
        size: 140,
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 8. recordedBy — utilisateur + avatar ou "Automatique"
  // ─────────────────────────────────────────────────────────────────────
  if (config.showRecordedBy !== false) {
    columns.push({
      accessorKey: 'recordedBy',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.recordedBy')} icon={UserIcon} />
      ),
      cell: ({ row }) => (
        <UserReferenceCell
          userId={row.original.recordedBy}
          automatedLabel={t('values.automated')}
          unavailableLabel={t('values.userUnavailable')}
        />
      ),
      enableSorting: false,
      enableHiding: true,
      size: 220,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 9. recordedAt — datetime
  // ─────────────────────────────────────────────────────────────────────
  if (config.showRecordedAt !== false) {
    columns.push({
      accessorKey: 'recordedAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.recordedAt')} icon={Clock01Icon} />
      ),
      cell: ({ row }) => (
        <DateDisplay
          value={row.original.recordedAt}
          variant="datetime"
          locale={locale}
          className="text-muted-foreground text-xs tabular-nums"
        />
      ),
      enableSorting: false,
      enableHiding: true,
      size: 190,
    });
  }

  // ─────────────────────────────────────────────────────────────────────
  // 10. actions — menu (view uniquement)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showActions !== false && actions?.onViewDetails) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.actions')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) => (
        <DataTableRowActions
          row={row.original}
          actions={{
            customActions: [
              {
                label: t('actions.viewDetails'),
                icon: <HugeiconsIcon icon={InformationCircleIcon} className="size-4" aria-hidden />,
                onClick: actions.onViewDetails!,
              },
            ],
          }}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 56,
    });
  }

  return columns;
}

// ════════════════════════════════════════════════════════════════════════════
// FACTORY LOCALE — `rate`
// ════════════════════════════════════════════════════════════════════════════

/**
 * Factory locale — colonne `rate`.
 *
 * ⚠️ **Pourquoi pas `createCodeColumn`** ? — `createCodeColumn` rend un
 *    chip `bg-muted` (visuellement un badge). Un taux est un **nombre
 *    décimal**, pas un code. Rendu dédié : `font-mono tabular-nums`
 *    **sans** fond — la typographie porte la lisibilité.
 *
 * ⚠️ **Pas de tri client** — le backend trie déjà par `rateDate DESC,
 *    id DESC`. Un tri alternatif sur `rate` n'est pas exposé par l'API.
 */
function createRateColumn(t: (key: 'table.rate') => string): ColumnDef<ExchangeRateRow> {
  return {
    accessorKey: 'rate',
    header: ({ column }) => (
      <DataTableColumnHeader column={column} title={t('table.rate')} icon={CalculatorIcon} />
    ),
    cell: ({ row }) => <RateCell value={row.original.rate} />,
    enableSorting: false,
    enableHiding: true,
    size: 180,
  };
}

/**
 * Construit une cellule de devise qui conserve le code cliquable et
 * affiche le nom du référentiel sous celui-ci.
 */
function createCurrencyColumn({
  accessorKey,
  title,
  icon,
  currenciesByCode,
  unavailableLabel,
}: {
  accessorKey: 'baseCurrency' | 'quoteCurrency';
  title: string;
  icon: IconSvgElement;
  currenciesByCode: ReadonlyMap<string, CurrencyResponse>;
  unavailableLabel: string;
}): ColumnDef<ExchangeRateRow> {
  return {
    accessorKey,
    header: ({ column }) => <DataTableColumnHeader column={column} title={title} icon={icon} />,
    cell: ({ row }) => {
      const code = row.original[accessorKey];
      const currency = currenciesByCode.get(code);

      return (
        <div className="flex min-w-0 flex-col items-start gap-1">
          <ReferenceLink
            href={overlayPath(adminPaths.referenceCurrencies, { mode: 'view', id: code })}
            className="group inline-block max-w-full"
          >
            <code
              className="bg-muted text-foreground inline-block max-w-full truncate rounded px-2 py-1 font-mono text-sm group-hover:underline group-focus-visible:underline"
              title={currency ? `${code} — ${currency.name}` : code}
            >
              {code}
            </code>
          </ReferenceLink>
          {currency ? (
            <span className="text-muted-foreground max-w-40 truncate text-xs" title={currency.name}>
              {currency.name}
            </span>
          ) : (
            <UnavailableValue label={unavailableLabel} />
          )}
        </div>
      );
    },
    enableSorting: true,
    enableHiding: true,
    size: 185,
  };
}

/**
 * Rendu partagé d'un taux (lecture seule ET `renderRead` en édition).
 * Aucun fond, monospace, `tabular-nums` pour aligner les décimales.
 */
function RateCell({ value }: { value: string }) {
  return (
    <code
      className="text-foreground max-w-48 truncate font-mono text-sm tabular-nums"
      title={value}
    >
      {value}
    </code>
  );
}

/**
 * Rendu partagé d'une référence de source (lecture seule ET
 * `renderRead` en édition). Truncate + `title` pour l'accessibilité.
 */
function SourceReferenceCell({
  value,
  unavailableLabel,
}: {
  value: string;
  unavailableLabel: string;
}) {
  if (!value) {
    return <UnavailableValue label={unavailableLabel} />;
  }
  return (
    <span className="text-muted-foreground block max-w-64 truncate text-sm" title={value}>
      {value}
    </span>
  );
}
