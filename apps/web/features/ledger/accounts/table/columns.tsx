'use client';

/**
 * @module features/ledger/ledger-accounts/table/columns
 *
 * @description Colonnes et présentation des comptes du grand livre.
 *
 * Les colonnes partagent les mêmes DTO sur les deux portées. La colonne du
 * plan n'est affichée qu'en portée plateforme, où l'API fournit déjà le
 * code et le nom du plan. Les références parent sont résolues par le
 * callback fourni par la table; aucun UUID brut n'est affiché.
 *
 * Les actions restent pilotées par le consumer, qui connaît les permissions
 * et l'état de modification du plan. Les comptes plateforme sont modifiables
 * dans un plan brouillon; en portée organisation, seuls les comptes `custom`
 * sont modifiables.
 *
 * Dépend de :
 *   - TanStack Table pour `ColumnDef` ;
 *   - `next-intl` pour les libellés ;
 *   - les composants de badge, référence, état indisponible et actions ;
 *   - `./types` pour les contrats de ligne et de configuration.
 *
 * Utilisé par `./table.tsx`.
 */
import * as React from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  BankIcon,
  Building03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  Coins01Icon,
  CreditCardIcon,
  CrownIcon,
  EyeIcon,
  FileValidationIcon,
  InformationCircleIcon,
  PencilEdit01Icon,
  ReceiptTextIcon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { ReferenceLink } from '@/components/tables/factory';
import { useEnabledCountries } from '@/features/reference/hooks';
import type { Locale } from '@/i18n/routing';
import { resourceOverlayPath } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';
import type { PlatformLedgerAccountResponseKind } from '@workspace/contracts';

import { LedgerPlanScopeAvatar } from '../plan-scope-avatar';
import type {
  LedgerAccountColumnConfig,
  LedgerAccountColumnId,
  LedgerAccountKind,
  LedgerAccountReference,
  LedgerAccountRow,
  LedgerAccountRowActions,
  LedgerAccountTableScope,
} from './types';
import { isPlatformLedgerAccount } from './types';

/** Icône et palette partagées par les colonnes et facettes du grand livre. */
export const LEDGER_ACCOUNT_KIND_PRESENTATION: Record<
  LedgerAccountKind,
  { icon: IconSvgElement; className: string; badgeClassName: string }
> = {
  asset: {
    icon: BankIcon,
    className: 'text-blue-700 dark:text-blue-300',
    badgeClassName: 'border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  },
  liability: {
    icon: CreditCardIcon,
    className: 'text-amber-700 dark:text-amber-300',
    badgeClassName: 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  equity: {
    icon: CrownIcon,
    className: 'text-violet-700 dark:text-violet-300',
    badgeClassName: 'border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  income: {
    icon: Coins01Icon,
    className: 'text-emerald-700 dark:text-emerald-300',
    badgeClassName:
      'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  expense: {
    icon: ReceiptTextIcon,
    className: 'text-rose-700 dark:text-rose-300',
    badgeClassName: 'border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
  other: {
    icon: Tag01Icon,
    className: 'text-slate-700 dark:text-slate-300',
    badgeClassName: 'border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  },
};

/** Variantes visuelles stables pour identifier la classe au premier regard. */
export const LEDGER_ACCOUNT_CLASS_PRESENTATION: Record<
  1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9,
  { className: string; badgeClassName: string }
> = {
  1: {
    className: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    badgeClassName: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  },
  2: {
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    badgeClassName: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  3: {
    className: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
    badgeClassName: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  4: {
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    badgeClassName:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  5: {
    className: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    badgeClassName: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  },
  6: {
    className: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    badgeClassName: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
  },
  7: {
    className: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
    badgeClassName: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  },
  8: {
    className: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
    badgeClassName: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
  },
  9: {
    className: 'border-stone-500/30 bg-stone-500/10 text-stone-700 dark:text-stone-300',
    badgeClassName: 'border-stone-500/30 bg-stone-500/10 text-stone-700 dark:text-stone-300',
  },
};

/** Retourne une variante garantie pour toute classe provenant d'un DTO. */
export function getLedgerAccountClassPresentation(
  accountClass: number,
): (typeof LEDGER_ACCOUNT_CLASS_PRESENTATION)[9] {
  switch (accountClass) {
    case 1:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[1];
    case 2:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[2];
    case 3:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[3];
    case 4:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[4];
    case 5:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[5];
    case 6:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[6];
    case 7:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[7];
    case 8:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[8];
    default:
      return LEDGER_ACCOUNT_CLASS_PRESENTATION[9];
  }
}

/** Options passées par `<LedgerAccountsTable>` à la factory de colonnes. */
export interface LedgerAccountColumnsOptions {
  /** Portée actuelle, pour limiter les colonnes et actions. */
  scope: LedgerAccountTableScope;
  /** Actions de ligne fournies par le consumer. */
  actions?: LedgerAccountRowActions;
  /** Configuration des colonnes facultatives. */
  columnConfig?: LedgerAccountColumnConfig;
  /** Résolveur de références parent. */
  parentLookup?: (parentId: string) => LedgerAccountReference | null;
  /** Pays résolu du plan courant, absent pour le catalogue multi-plans. */
  planCountryCode?: string | null;
}

/**
 * Construit les colonnes de la table Ledger selon la portée.
 *
 * @param options Portée, actions, visibilité et résolveur de références.
 * @returns Colonnes TanStack typées avec la forme OpenAPI des comptes.
 */
export function useLedgerAccountColumns(
  options: LedgerAccountColumnsOptions,
): ColumnDef<LedgerAccountRow>[] {
  const { scope, actions, columnConfig = {}, parentLookup, planCountryCode } = options;
  const t = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');
  const planT = useTranslations('admin.reference.accountPlans');
  const locale = useLocale() as Locale;
  const countriesQuery = useEnabledCountries({
    enabled: scope === 'platform' || Boolean(planCountryCode),
  });
  const countryByCode = React.useMemo(
    () => new Map((countriesQuery.data ?? []).map((country) => [country.code, country])),
    [countriesQuery.data],
  );
  const kindLabels: Record<PlatformLedgerAccountResponseKind, string> = {
    asset: t('kinds.asset'),
    liability: t('kinds.liability'),
    equity: t('kinds.equity'),
    income: t('kinds.income'),
    expense: t('kinds.expense'),
    other: t('kinds.other'),
  };
  const columns: ColumnDef<LedgerAccountRow>[] = [
    {
      id: 'identity',
      accessorFn: (account) => `${account.number} ${account.label}`,
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.account')}
          icon={FileValidationIcon}
        />
      ),
      cell: ({ row }) => {
        const classPresentation = getLedgerAccountClassPresentation(row.original.class);
        return (
          <div className="min-w-52">
            <code className="font-mono text-sm font-semibold">
              <span
                className={`me-1 inline-flex min-w-5 items-center justify-center rounded-sm border px-1 text-xs ${classPresentation.className}`}
                aria-label={t('classes.label', { class: row.original.class })}
              >
                {row.original.number[0]}
              </span>
              {row.original.number.slice(1)}
            </code>
            <p className="text-muted-foreground mt-0.5 truncate text-sm" title={row.original.label}>
              {row.original.label}
            </p>
          </div>
        );
      },
      enableHiding: false,
      enableSorting: false,
      meta: { skeletonKind: 'avatarText' },
      size: 260,
    },
  ];

  if (columnConfig.showClass !== false) {
    columns.push({
      accessorKey: 'class',
      id: 'class',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.columns.class')} />
      ),
      cell: ({ row }) => (
        <span
          className={`inline-flex size-6 items-center justify-center rounded-sm border font-mono text-xs font-semibold ${getLedgerAccountClassPresentation(row.original.class).badgeClassName}`}
        >
          {row.original.class}
        </span>
      ),
      enableSorting: false,
      meta: { skeletonKind: 'badge' },
      size: 90,
    });
  }

  if (columnConfig.showKind !== false) {
    columns.push({
      accessorKey: 'kind',
      id: 'kind',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.columns.kind')} icon={Tag01Icon} />
      ),
      cell: ({ row }) => {
        const presentation = LEDGER_ACCOUNT_KIND_PRESENTATION[row.original.kind];
        return (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-xs ${presentation.badgeClassName}`}
          >
            <HugeiconsIcon
              icon={presentation.icon}
              className={`size-3.5 shrink-0 ${presentation.className}`}
              aria-hidden
            />
            {kindLabels[row.original.kind]}
          </span>
        );
      },
      enableSorting: false,
      meta: { skeletonKind: 'badge' },
      size: 150,
    });
  }

  if (columnConfig.showParent !== false) {
    columns.push({
      id: 'parent',
      accessorFn: (account) => account.parentId ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.parent')}
          icon={Building03Icon}
        />
      ),
      cell: ({ row }) => {
        const parentId = row.original.parentId;
        if (!parentId) return <UnavailableValue label={t('values.noParent')} />;

        const parent =
          parentLookup?.(parentId) ??
          (row.original.parentNumber && row.original.parentLabel
            ? {
                id: parentId,
                number: row.original.parentNumber,
                label: row.original.parentLabel,
              }
            : null);
        if (!parent) return <UnavailableValue label={t('values.parentUnavailable')} />;

        return (
          <ReferenceLink
            href={`?view=${encodeURIComponent(parent.id)}`}
            className="block max-w-56 truncate text-sm"
            title={parent.label}
          >
            <code className="font-mono text-xs">{parent.number}</code>
            <span className="text-muted-foreground"> · {parent.label}</span>
          </ReferenceLink>
        );
      },
      enableSorting: false,
      meta: { skeletonKind: 'text' },
      size: 220,
    });
  }

  if (scope === 'platform' && columnConfig.showPlan !== false) {
    columns.push({
      id: 'plan',
      accessorFn: (account) => (isPlatformLedgerAccount(account) ? account.planName : ''),
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.plan')}
          icon={Building03Icon}
        />
      ),
      cell: ({ row }) => {
        const account = row.original;
        if (!isPlatformLedgerAccount(account)) {
          return <UnavailableValue label={t('values.planUnavailable')} />;
        }
        const accountPlanCountryCode = planCountryCode ?? account.planCountryCode;
        const accountCountry = accountPlanCountryCode
          ? countryByCode.get(accountPlanCountryCode)
          : undefined;
        const accountCountryName = accountPlanCountryCode
          ? accountCountry
            ? getLocalizedCountryName(
                accountPlanCountryCode,
                locale,
                locale.startsWith('fr') ? accountCountry.nameFr : accountCountry.nameEn,
              )
            : accountPlanCountryCode
          : planT('values.supranational');
        return (
          <ReferenceLink
            href={resourceOverlayPath('accounting.plans', { mode: 'view', id: account.planId })}
            className="flex min-w-0 max-w-60 items-center gap-2 transition-colors"
            title={`${account.planCode} · ${account.planName}`}
          >
            <LedgerPlanScopeAvatar
              countryCode={accountPlanCountryCode}
              countryLogoUrl={accountCountry?.logoUrl}
            />
            <span className="flex min-w-0 flex-col">
              <code className="font-mono text-xs">{account.planCode}</code>
              <span className="truncate text-sm">{account.planName}</span>
              <span className="text-muted-foreground truncate text-xs">{accountCountryName}</span>
            </span>
          </ReferenceLink>
        );
      },
      enableSorting: false,
      meta: { skeletonKind: 'avatarText' },
      size: 220,
    });
  }

  if (columnConfig.showOrigin !== false) {
    columns.push({
      accessorKey: 'origin',
      id: 'origin',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.columns.origin')} />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground text-sm">
          {t(`values.origin.${row.original.origin}`)}
        </span>
      ),
      enableSorting: false,
      meta: { skeletonKind: 'text' },
      size: 110,
    });
  }

  if (columnConfig.showPostable !== false) {
    columns.push({
      accessorKey: 'isPostable',
      id: 'isPostable',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.columns.postable')} />
      ),
      cell: ({ row }) => (
        <BooleanBadge
          enabled={row.original.isPostable}
          enabledLabel={t('postable')}
          disabledLabel={t('nonPostable')}
        />
      ),
      enableSorting: false,
      meta: { skeletonKind: 'badge' },
      size: 150,
    });
  }

  if (columnConfig.showStatus !== false) {
    columns.push({
      accessorKey: 'isActive',
      id: 'isActive',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.status')}
          icon={CheckmarkCircle02Icon}
        />
      ),
      cell: ({ row }) => (
        <BooleanBadge
          enabled={row.original.isActive}
          enabledLabel={t('values.active')}
          disabledLabel={t('values.inactive')}
        />
      ),
      enableSorting: false,
      meta: { skeletonKind: 'badge' },
      size: 120,
    });
  }

  const rowActions = actions;
  const hasActions =
    rowActions?.onViewDetails ||
    rowActions?.onEdit ||
    (scope === 'platform' ? rowActions?.onDelete : rowActions?.onDisable);
  if (columnConfig.showActions !== false && rowActions && hasActions) {
    columns.push({
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.columns.actions')}
          icon={InformationCircleIcon}
        />
      ),
      cell: ({ row }) => {
        const account = row.original;
        const customActions: Array<{
          label: string;
          icon: React.ReactNode;
          onClick?: (row: LedgerAccountRow) => void;
          className?: string;
        }> = [];

        if (rowActions.onViewDetails) {
          customActions.push({
            label: t('actions.viewDetails'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: rowActions.onViewDetails,
          });
        }

        if (
          rowActions.onEdit &&
          (scope === 'organization'
            ? account.origin === 'custom'
            : isPlatformLedgerAccount(account) && account.planStatus === 'draft')
        ) {
          customActions.push({
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: rowActions.onEdit,
          });
        }

        if (
          scope === 'platform' &&
          isPlatformLedgerAccount(account) &&
          account.planStatus === 'draft' &&
          rowActions.onDelete
        ) {
          customActions.push({
            label: t('actions.delete'),
            icon: <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: rowActions.onDelete,
          });
        }

        if (
          scope === 'organization' &&
          account.origin === 'custom' &&
          rowActions.onDisable &&
          account.isActive
        ) {
          customActions.push({
            label: t('actions.disable'),
            icon: <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            onClick: rowActions.onDisable,
          });
        }

        return <DataTableRowActions row={account} actions={{ customActions }} />;
      },
      enableSorting: false,
      enableHiding: false,
      meta: { skeletonKind: 'actions' },
      size: 56,
    });
  }

  return columns;
}

/**
 * Calcule les colonnes masquées initialement; la colonne identité reste
 * toujours visible et les métadonnées du plan sont réservées à la plateforme.
 */
export function getLedgerAccountsInitialColumnVisibility(
  scope: LedgerAccountTableScope,
  config: LedgerAccountColumnConfig = {},
  hiddenColumns: LedgerAccountColumnId[] = [],
): Record<string, boolean> {
  const visibility: Record<string, boolean> = {};
  for (const columnId of hiddenColumns) {
    if (columnId !== 'identity') visibility[columnId] = false;
  }

  if (scope !== 'platform') visibility.plan = false;
  if (config.showClass === false) visibility.class = false;
  if (config.showKind === false) visibility.kind = false;
  if (config.showParent === false) visibility.parent = false;
  if (config.showPlan === false) visibility.plan = false;
  if (config.showOrigin === false) visibility.origin = false;
  if (config.showPostable === false) visibility.isPostable = false;
  if (config.showStatus === false) visibility.isActive = false;
  if (config.showActions === false) visibility.actions = false;

  return visibility;
}
