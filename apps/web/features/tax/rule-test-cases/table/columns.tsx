'use client';

/**
 * Colonnes localisées du catalogue de scénarios de test Tax.
 *
 * @module features/tax/rule-test-cases/table/columns
 */
import type { ColumnDef } from '@tanstack/react-table';
import {
  Calendar03Icon,
  EyeIcon,
  File02Icon,
  PencilEdit01Icon,
  Settings02Icon,
  TestTubeIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  CountryResponse,
  RuleResponse,
  RuleSetResponse,
  RuleTestCaseResponse,
} from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { MoneyAmount } from '@/components/common/money-amount';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import type { CustomRowAction } from '@/components/tables/types';
import { useTaxRuleSet } from '@/features/tax/hooks';

import { getExpectedTaxAmount, getSupportedTaxCurrency } from '../presentation';
import { TaxRuleTestCaseRuleReference } from '../rule-reference';
import { TaxJsonKeyLabel } from '../../tax-json-value-preview';
import type { TaxRuleTestCaseTableActions } from './types';

/**
 * Construit les colonnes d’un tableau distant avec références et actions
 * conditionnées au statut du jeu parent.
 *
 * @param rulesById Règles préchargées, indexées par UUID.
 * @param ruleSetsById Jeux préchargés, indexés par UUID.
 * @param countries Pays nécessaires au formatage des montants.
 * @param actions Callbacks de détail, exécution, modification et suppression.
 * @returns Colonnes TanStack localisées et typées par le contrat OpenAPI.
 */
export function useTaxRuleTestCaseColumns(
  rulesById: ReadonlyMap<string, RuleResponse>,
  ruleSetsById: ReadonlyMap<string, RuleSetResponse>,
  countries: CountryResponse[],
  actions: TaxRuleTestCaseTableActions,
): ColumnDef<RuleTestCaseResponse>[] {
  const t = useTranslations('admin.tax.ruleTestCases');
  const locale = useLocale();
  const countriesByCode = new Map(countries.map((country) => [country.code, country]));

  return [
    {
      accessorKey: 'name',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.name')} icon={File02Icon} />
      ),
      cell: ({ row }) => (
        <button
          type="button"
          className="max-w-56 truncate text-start font-medium underline-offset-4 hover:underline"
          onClick={() => actions.onView(row.original.id)}
        >
          {row.original.name}
        </button>
      ),
      enableSorting: false,
      size: 220,
      meta: { skeletonKind: 'text' },
    },
    {
      id: 'rule',
      accessorFn: (record) => rulesById.get(record.ruleId)?.obligationLabel ?? record.ruleId,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.rule')} icon={File02Icon} />
      ),
      cell: ({ row }) => (
        <TaxRuleTestCaseRuleReference
          id={row.original.ruleId}
          record={rulesById.get(row.original.ruleId)}
          ruleSetRecord={ruleSetsById.get(row.original.ruleSetId)}
          countries={countries}
          compact
        />
      ),
      enableSorting: false,
      size: 290,
      meta: { skeletonKind: 'text' },
    },
    {
      id: 'inputs',
      accessorFn: (record) => Object.keys(record.inputs).join(' '),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.inputs')} icon={Settings02Icon} />
      ),
      cell: ({ row }) => {
        const keys = Object.keys(row.original.inputs);
        return keys.length ? (
          <div className="flex max-w-56 flex-wrap gap-1">
            {keys.slice(0, 3).map((key) => (
              <Badge key={key} variant="outline" className="max-w-32 truncate text-xs">
                <TaxJsonKeyLabel name={key} />
              </Badge>
            ))}
            {keys.length > 3 && (
              <Badge variant="secondary">
                {t('values.moreInputs', { count: keys.length - 3 })}
              </Badge>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground text-sm">{t('values.emptyInputs')}</span>
        );
      },
      enableSorting: false,
      size: 220,
      meta: { skeletonKind: 'badgeList' },
    },
    {
      id: 'expectedAmount',
      accessorFn: (record) => getExpectedTaxAmount(record.expected) ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.expectedAmount')}
          icon={Settings02Icon}
        />
      ),
      cell: ({ row }) => (
        <TaxRuleTestCaseExpectedAmount
          record={row.original}
          rule={rulesById.get(row.original.ruleId)}
          ruleSet={ruleSetsById.get(row.original.ruleSetId)}
          countriesByCode={countriesByCode}
        />
      ),
      enableSorting: false,
      size: 180,
      meta: { skeletonKind: 'code' },
    },
    {
      accessorKey: 'createdAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.createdAt')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.createdAt} locale={locale} variant="short" />
      ),
      enableSorting: false,
      size: 150,
      meta: { skeletonKind: 'date' },
    },
    {
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => (
        <TaxRuleTestCaseRowActions
          record={row.original}
          ruleSet={ruleSetsById.get(row.original.ruleSetId)}
          actions={actions}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      size: 60,
      meta: { skeletonKind: 'actions' },
    },
  ];
}

/**
 * Résout le statut du jeu parent avant d’exposer les actions mutantes d’une
 * ligne qui n’est pas présente dans la première page du catalogue.
 *
 * @param props Scénario, jeu éventuellement préchargé et callbacks.
 * @returns Menu d’actions adapté au statut réel du jeu parent.
 */
function TaxRuleTestCaseRowActions({
  record,
  ruleSet,
  actions,
}: {
  record: RuleTestCaseResponse;
  ruleSet?: RuleSetResponse;
  actions: TaxRuleTestCaseTableActions;
}) {
  const t = useTranslations('admin.tax.ruleTestCases');
  const ruleSetQuery = useTaxRuleSet(record.ruleSetId, { enabled: !ruleSet });
  const canManage = (ruleSet ?? ruleSetQuery.data)?.status === 'draft';
  const customActions: CustomRowAction<RuleTestCaseResponse>[] = [
    {
      label: t('actions.view'),
      icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
      onClick: () => actions.onView(record.id),
    },
    {
      label: t('actions.test'),
      icon: <HugeiconsIcon icon={TestTubeIcon} className="size-4" aria-hidden />,
      onClick: () => actions.onTest(record.id),
    },
  ];
  if (canManage) {
    customActions.push({
      label: t('actions.edit'),
      icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
      disabled: actions.isPending,
      onClick: () => actions.onEdit(record.id),
    });
  }

  return (
    <DataTableRowActions
      row={record}
      actions={{
        customActions,
        onDelete: canManage ? () => actions.onDelete(record) : undefined,
      }}
    />
  );
}

/**
 * Présente le montant attendu avec la devise du pays du jeu parent, en
 * résolvant ce jeu au besoin lorsque sa page n’est pas préchargée.
 *
 * @param props Scénario, jeu ou pays déjà chargés et locale active.
 * @returns Montant localisé, valeur décimale ou état vide.
 */
function TaxRuleTestCaseExpectedAmount({
  record,
  rule,
  ruleSet,
  countriesByCode,
}: {
  record: RuleTestCaseResponse;
  rule?: RuleResponse;
  ruleSet?: RuleSetResponse;
  countriesByCode: ReadonlyMap<string, CountryResponse>;
}) {
  const locale = useLocale();
  const ruleSetQuery = useTaxRuleSet(record.ruleSetId, { enabled: !ruleSet });
  const resolvedRuleSet = ruleSet ?? ruleSetQuery.data;
  const amount = getExpectedTaxAmount(record.expected);
  const country = resolvedRuleSet ? countriesByCode.get(resolvedRuleSet.countryCode) : undefined;
  const currency =
    getSupportedTaxCurrency(
      typeof rule?.formula.currency === 'string' ? rule.formula.currency : undefined,
    ) ?? getSupportedTaxCurrency(country?.defaultCurrency);
  if (!amount) return <span className="text-muted-foreground">—</span>;
  return currency ? (
    <MoneyAmount amount={amount} currency={currency} locale={locale} variant="data" />
  ) : (
    <data value={amount} className="font-mono text-sm tabular-nums">
      {amount}
    </data>
  );
}
