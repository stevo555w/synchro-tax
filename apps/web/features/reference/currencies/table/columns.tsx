'use client';

/**
 * Rôle : **Fabrique de colonnes pour la table d'administration des
 * devises**. Retourne un `ColumnDef<CurrencyRow>[]` prêt à consommer
 * par `<DataTable>`.
 *
 * **Structure** — 5 colonnes, dans cet ordre :
 *
 *   1. `code`      — ISO 4217 (`XAF`, `EUR`…), **chip monospace
 *                    `textSize='md'`** en TÊTE de ligne (identifiant
 *                    visuellement proéminent, comme le `fullName`
 *                    avec avatar dans `users`) — `createCodeColumn`
 *   2. `name`      — nom localisé, éditable inline (simple : texte
 *                    seul) — `createEditableColumn` ou colonne brute
 *   3. `minorUnit` — nombre de décimales 0-4, éditable inline,
 *                    lecture monospace tabular-nums — `createEditableColumn`
 *   4. `isEnabled` — activation (StatusBadge ou switch éditable) —
 *                    `createStatusColumn` ou `createEditableColumn`
 *   5. `actions`   — menu contextuel (consulter / éditer / activer /
 *                    supprimer) — colonne brute
 *
 * **Deux modes de rendu** (via `options.variant`) :
 *
 *   - `'simple'` (défaut) — toutes les colonnes sont **lecture seule**.
 *     `isEnabled` rendu via `createStatusColumn` (badge sémantique).
 *     `code` via `createCodeColumn` (chip monospace).
 *
 *   - `'editable'` — `name`, `minorUnit`, `isEnabled` utilisent
 *     `createEditableColumn` avec `renderRead` séparé. En lecture :
 *     texte / mono / StatusBadge. En édition : input / input-number /
 *     switch **seul** (pas de décoration mixée).
 *
 * **Séparation lecture/édition** — la garantie UX fondamentale :
 * un utilisateur qui tape dans un champ ne voit JAMAIS de chip ou de
 * badge collé à côté. Le `renderRead` n'est appliqué qu'en lecture —
 * voir `editable-cell.tsx`.
 *
 * ⚠️ **`code` — JAMAIS éditable** — le code ISO 4217 est la clé
 *    primaire de la table `currencies`. Le modifier casserait toutes
 *    les FK (`organizations.base_currency`,
 *    `exchange_rates.base_currency`/`quote_currency`,
 *    `payment_providers.supported_currencies`…). L'API
 *    `UpdateCurrencyRequest` n'expose d'ailleurs pas `code`. Le
 *    factory `createCodeColumn` est **lecture seule par construction**.
 *
 * ⚠️ **`code` — chip `textSize='md'`** — pour que le code serve de
 *    "tête" visuelle de la ligne (comme `fullName` + avatar dans
 *    `users`), on utilise le palier `'md'` (text-base font-semibold
 *    px-2.5 py-1.5). Un chip `text-xs` serait trop discret pour
 *    assumer le rôle d'identifiant principal.
 *
 * ⚠️ **`minorUnit` — validation stricte 0-4** — les devises existent
 *    avec 0 décimales (XAF, XOF, JPY), 2 (EUR, USD), 3 (BHD, KWD,
 *    OMR) et 4 (CLF, certaines cryptomonnaies). Au-delà de 4, pas
 *    d'usage ISO 4217. `NumberInput` borné `min: 0, max: 4, step: 1`
 *    avec schéma Zod correspondant.
 *
 * ⚠️ **Typage `ColumnDef<CurrencyRow>`** — toutes les factories
 *    retournent `ColumnDef<TData>` (i.e. `ColumnDef<TData, unknown>`),
 *    ce qui permet de pousser sans cast dans un tableau
 *    `ColumnDef<CurrencyRow>[]`. Les objets bruts (colonne `actions`)
 *    sont inférés structurellement compatibles par TypeScript.
 *
 * ⚠️ **Fallback édition silencieux** — si `variant='editable'` mais
 *    `onUpdateCurrency` manquant, les colonnes basculent
 *    silencieusement en lecture seule. Aucun crash, aucune erreur
 *    d'exécution — l'utilisateur voit simplement les données.
 *
 * ⚠️ **Actions conditionnelles** — la colonne `actions` n'est
 *    ajoutée que si (a) `config.showActions !== false`, (b) des
 *    `actions` sont fournies, et (c) AU MOINS un callback est
 *    défini. Un écran « lecture seule sans menu » = pas de colonne
 *    d'actions.
 *
 * ⚠️ **i18n — `admin.reference.currencies.*`** — clés utilisées :
 *      - `table.{code,name,minorUnit,enabled,actions}`
 *      - `values.{enabled,disabled}`
 *      - `actions.{viewDetails,edit,enable,disable}`
 *
 * Dépend de :
 *   - `@hugeicons/core-free-icons` (`InformationCircleIcon`,
 *     `PencilEdit01Icon`, `ToggleOffIcon`, `ToggleOnIcon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@tanstack/react-table` (`ColumnDef`)
 *   - `next-intl` (`useTranslations`)
 *   - `zod` (`z`)
 *   - `@/components/common/status-badge` (`StatusBadge`)
 *   - `@/components/tables/data-table-column-header`
 *     (`DataTableColumnHeader`)
 *   - `@/components/tables/data-table-row-actions`
 *     (`DataTableRowActions`)
 *   - `@/components/tables/factory` (`createCodeColumn`,
 *     `createEditableColumn`, `createStatusColumn`)
 *   - `./types` (`CurrencyColumnConfig`, `CurrencyColumnsOptions`,
 *     `CurrencyRow`)
 *
 * Utilisé par :
 *   - `apps/web/features/reference/currencies/table/table.tsx`
 */

import * as React from 'react';
import {
  CalculatorIcon,
  CardExchangeIcon,
  Coins01Icon,
  MoneyBag02Icon,
  Wallet02Icon,
  InformationCircleIcon,
  PencilEdit01Icon,
  ToggleOffIcon,
  ToggleOnIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import type { ColumnDef } from '@tanstack/react-table';
import { useTranslations } from 'next-intl';
import { z } from 'zod';

import { StatusBadge } from '@/components/common/status-badge';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import {
  createCodeColumn,
  createEditableColumn,
  createStatusColumn,
} from '@/components/tables/factory';

import type { CurrencyColumnsOptions, CurrencyRow } from './types';
import { DataTableColumnHeader } from '@/components/tables';

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT HOOK
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit les colonnes de la table des devises.
 *
 * @param options — actions de ligne + configuration des colonnes.
 * @returns Tableau `ColumnDef<CurrencyRow>` prêt à consommer.
 *
 * @example Mode consultation seule
 *   ```tsx
 *   const columns = useCurrencyColumns({
 *     actions: {
 *       onViewDetails: (c) =>
 *         router.push(overlayPath(adminPaths.referenceCurrencies, { mode: 'view', id: c.code })),
 *     },
 *   });
 *   ```
 *
 * @example Mode édition complète
 *   ```tsx
 *   const columns = useCurrencyColumns({
 *     variant: 'editable',
 *     onUpdateCurrency: async (c, body) => update.mutateAsync({ code: c.code, body }),
 *     actions: {
 *       onViewDetails: …,
 *       onEdit: …,
 *       onSetEnabled: …,
 *       onDelete: …,
 *     },
 *   });
 *   ```
 */
export function useCurrencyColumns(options: CurrencyColumnsOptions = {}): ColumnDef<CurrencyRow>[] {
  const t = useTranslations('admin.reference.currencies');

  const config = options.columnConfig ?? {};
  const actions = options.actions;
  const isEditable = options.variant === 'editable' && options.onUpdateCurrency !== undefined;
  const update = options.onUpdateCurrency;

  const columns: ColumnDef<CurrencyRow>[] = [];

  // ─────────────────────────────────────────────────────────────────────
  // 1. code — ISO 4217, chip monospace md (TÊTE de ligne)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showCode !== false) {
    columns.push(
      createCodeColumn<CurrencyRow, string>({
        accessorKey: 'code',
        title: t('table.code'),
        icon: MoneyBag02Icon,
        textSize: 'md',
        getTooltip: (code, currency) => `${code} — ${currency.name}`,
        enableSorting: true,
        size: 110,
      }),
    );
  }

  // ─────────────────────────────────────────────────────────────────────
  // 2. name — nom localisé (éditable inline en mode editable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showName !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<CurrencyRow, string>({
          accessorKey: 'name',
          title: t('table.name'),
          icon: Coins01Icon,
          editType: 'text',
          schema: z.string().trim().min(1).max(100),
          placeholder: t('table.namePlaceholder'),
          onSave: (currency, value) => update(currency, { name: value }),
          enableSorting: true,
          size: 260,
        }),
      );
    } else {
      columns.push({
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title={t('table.name')} icon={Coins01Icon} />
        ),
        cell: ({ row }) => (
          <span className="truncate text-sm font-medium" title={row.original.name}>
            {row.original.name}
          </span>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 260,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 3. minorUnit — nombre de décimales (0-4, éditable inline)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showMinorUnit !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<CurrencyRow, number>({
          accessorKey: 'minorUnit',
          title: t('table.minorUnit'),
          icon: CalculatorIcon,
          editType: 'number',
          schema: z.number().int().min(0).max(4),
          min: 0,
          max: 4,
          step: 1,
          renderRead: (value) => (
            <code className="text-foreground font-mono text-sm tabular-nums">{value}</code>
          ),
          onSave: (currency, value) => update(currency, { minorUnit: value }),
          enableSorting: true,
          size: 120,
        }),
      );
    } else {
      columns.push({
        accessorKey: 'minorUnit',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('table.minorUnit')}
            icon={CalculatorIcon}
          />
        ),
        cell: ({ row }) => (
          <code className="text-foreground font-mono text-sm tabular-nums">
            {row.original.minorUnit}
          </code>
        ),
        enableSorting: true,
        enableHiding: true,
        size: 120,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 4. isEnabled — activation (StatusBadge ou switch éditable)
  // ─────────────────────────────────────────────────────────────────────
  if (config.showEnabled !== false) {
    if (isEditable && update) {
      columns.push(
        createEditableColumn<CurrencyRow, boolean>({
          accessorKey: 'isEnabled',
          title: t('table.enabled'),
          icon: Wallet02Icon,
          editType: 'switch',
          schema: z.boolean(),
          renderRead: (isEnabled) => <StatusBadge status={isEnabled ? 'active' : 'disabled'} />,
          onSave: (currency, isEnabled) => update(currency, { isEnabled }),
          enableSorting: true,
          size: 140,
        }),
      );
    } else {
      columns.push(
        createStatusColumn<CurrencyRow, boolean>({
          accessorKey: 'isEnabled',
          title: t('table.enabled'),
          icon: Wallet02Icon,
          getStatus: (enabled) => (enabled ? 'active' : 'disabled'),
          size: 140,
        }),
      );
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 5. actions — menu contextuel
  // ─────────────────────────────────────────────────────────────────────
  if (
    config.showActions !== false &&
    actions &&
    (actions.onViewDetails ||
      actions.onViewExchangeRatesAsBase ||
      actions.onViewExchangeRatesAsQuote ||
      actions.onEdit ||
      actions.onSetEnabled ||
      actions.onDelete)
  ) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.actions')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) => {
        const currency = row.original;
        const customActions = [];

        if (actions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={InformationCircleIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewDetails,
          });
        }
        if (actions.onViewExchangeRatesAsBase) {
          customActions.push({
            label: t('actions.viewExchangeRatesAsBase'),
            icon: <HugeiconsIcon icon={CardExchangeIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewExchangeRatesAsBase,
          });
        }
        if (actions.onViewExchangeRatesAsQuote) {
          customActions.push({
            label: t('actions.viewExchangeRatesAsQuote'),
            icon: <HugeiconsIcon icon={CardExchangeIcon} className="size-4" aria-hidden />,
            onClick: actions.onViewExchangeRatesAsQuote,
          });
        }
        if (actions.onEdit) {
          customActions.push({
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: actions.onEdit,
          });
        }
        if (actions.onSetEnabled) {
          const enabled = currency.isEnabled;
          customActions.push({
            label: enabled ? t('actions.disable') : t('actions.enable'),
            icon: (
              <HugeiconsIcon
                icon={enabled ? ToggleOffIcon : ToggleOnIcon}
                className="size-4"
                aria-hidden
              />
            ),
            onClick: (selectedCurrency: CurrencyRow) =>
              actions.onSetEnabled?.(selectedCurrency, !selectedCurrency.isEnabled),
          });
        }

        return (
          <DataTableRowActions
            row={currency}
            actions={{
              customActions,
              onDelete: actions.onDelete,
            }}
          />
        );
      },
      enableSorting: false,
      enableHiding: false,
      size: 56,
    });
  }

  return columns;
}
