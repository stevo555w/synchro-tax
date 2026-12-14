'use client';

/**
 * Colonnes localisées du catalogue de règles fiscales.
 *
 * Les types d’obligation sont affichés depuis le DTO RuleResponse et les
 * jeux parents sont résolus depuis le catalogue de la page ou par leur hook
 * de détail. Les actions de modification sont limitées aux jeux en brouillon.
 * La colonne d’applicabilité restitue aussi les juridictions et les critères
 * JSON étendus, au lieu de ne montrer qu’un sous-ensemble des conditions.
 *
 * @module features/tax/rules/table/columns
 */
import type { ColumnDef } from '@tanstack/react-table';
import {
  Calendar03Icon,
  EyeIcon,
  File02Icon,
  PencilEdit01Icon,
  Settings02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type {
  CountryResponse,
  RuleResponse,
  RuleSetResponse,
  TaxObligationTypeResponse,
} from '@workspace/contracts';
import { DateDisplay } from '@/components/common/date-display';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import type { CustomRowAction } from '@/components/tables/types';
import { useTaxRuleSet } from '@/features/tax/hooks';

import { getTaxRuleDueDateDay } from '../presentation';
import { TaxRuleFormulaSummary } from '../formula-summary';
import { TaxRuleApplicabilityBadges, TaxRuleScheduleBadge } from '../rule-badges';
import { TaxRuleSetReference } from '../rule-set-reference';
import type { TaxRulesTableActions } from './types';

/**
 * Construit les colonnes d’une page de règles avec relations et actions
 * contextualisées selon le statut du jeu parent. Tous les critères déclarés
 * dans `applicability` sont visibles dans la cellule correspondante.
 *
 * @param ruleSetsById Jeux préchargés, indexés par leur UUID.
 * @param countries Référentiel pays utilisé par le rendu des jeux.
 * @param actions Callbacks de détail, modification et suppression.
 * @returns Définitions TanStack localisées et typées par le DTO OpenAPI.
 */
export function useTaxRuleColumns(
  ruleSetsById: ReadonlyMap<string, RuleSetResponse>,
  obligationTypesById: ReadonlyMap<string, TaxObligationTypeResponse>,
  countries: CountryResponse[],
  actions: TaxRulesTableActions,
): ColumnDef<RuleResponse>[] {
  const t = useTranslations('admin.tax.rules');
  const locale = useLocale();

  return [
    {
      id: 'obligation',
      accessorFn: (record) => `${record.obligationLabel} ${record.obligationCode}`,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.obligationType')}
          icon={File02Icon}
        />
      ),
      cell: ({ row }) => {
        const obligationType = obligationTypesById.get(row.original.obligationTypeId);
        return (
          <div className="flex min-w-56 items-center gap-3">
            <TaxAuthorityLogo
              src={obligationType?.logoUrl}
              fallbackSrcs={[obligationType?.authority?.logoUrl]}
              alt={obligationType?.label ?? row.original.obligationLabel}
              className="h-9 max-w-32"
              layout="intrinsic"
              fallback={<HugeiconsIcon icon={File02Icon} className="size-4" aria-hidden />}
            />
            <div className="min-w-0">
              <button
                type="button"
                className="max-w-full truncate text-start font-medium underline-offset-4 hover:underline"
                onClick={() => actions.onView(row.original.id)}
              >
                {row.original.obligationLabel}
              </button>
              <code className="text-muted-foreground mt-1 block truncate font-mono text-xs">
                {row.original.obligationCode}
              </code>
            </div>
          </div>
        );
      },
      enableSorting: false,
      size: 240,
      meta: { skeletonKind: 'text' },
    },
    {
      id: 'ruleSet',
      accessorFn: (record) => ruleSetsById.get(record.ruleSetId)?.name ?? record.ruleSetId,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.ruleSet')} icon={File02Icon} />
      ),
      cell: ({ row }) => (
        <TaxRuleSetReference
          id={row.original.ruleSetId}
          record={ruleSetsById.get(row.original.ruleSetId)}
          countries={countries}
          compact
        />
      ),
      enableSorting: false,
      size: 260,
      meta: { skeletonKind: 'text' },
    },
    {
      id: 'applicability',
      accessorFn: (record) => JSON.stringify(record.applicability),
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.applicability')}
          icon={Settings02Icon}
        />
      ),
      cell: ({ row }) => (
        <TaxRuleApplicabilityBadges
          applicability={row.original.applicability}
          countries={countries}
        />
      ),
      enableSorting: false,
      size: 280,
      meta: { skeletonKind: 'badgeList' },
    },
    {
      id: 'dueDateRule',
      accessorFn: (record) => getTaxRuleDueDateDay(record.dueDateRule) ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.dueDate')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) => (
        <TaxRuleScheduleBadge
          dueDateRule={row.original.dueDateRule}
          frequency={obligationTypesById.get(row.original.obligationTypeId)?.frequency}
        />
      ),
      enableSorting: false,
      size: 230,
      meta: { skeletonKind: 'badge' },
    },
    {
      id: 'formula',
      accessorFn: (record) => JSON.stringify(record.formula),
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.formula')} icon={Settings02Icon} />
      ),
      cell: ({ row }) => <TaxRuleFormulaSummary formula={row.original.formula} />,
      enableSorting: false,
      size: 400,
      meta: { skeletonKind: 'text' },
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
      size: 160,
      meta: { skeletonKind: 'date' },
    },
    {
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => (
        <TaxRuleRowActions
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
 * Charge le jeu parent au besoin afin de n’afficher les mutations que pour
 * un brouillon, même si ce jeu est absent de la page préchargée.
 *
 * @param props Règle, jeu éventuellement préchargé et callbacks de la page.
 * @returns Actions cohérentes avec le statut réel du jeu parent.
 */
function TaxRuleRowActions({
  record,
  ruleSet,
  actions,
}: {
  record: RuleResponse;
  ruleSet?: RuleSetResponse;
  actions: TaxRulesTableActions;
}) {
  const t = useTranslations('admin.tax.rules');
  const ruleSetQuery = useTaxRuleSet(record.ruleSetId, { enabled: !ruleSet });
  const canManage = (ruleSet ?? ruleSetQuery.data)?.status === 'draft';
  const customActions: CustomRowAction<RuleResponse>[] = [
    {
      label: t('actions.view'),
      icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
      onClick: () => actions.onView(record.id),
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
