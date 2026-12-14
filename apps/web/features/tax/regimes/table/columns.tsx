'use client';

/**
 * Colonnes du catalogue plateforme des régimes fiscaux.
 *
 * Les valeurs de pays sont résolues par le hook partagé et affichées avec le
 * composant commun de juridiction; les identifiants internes ne sont jamais
 * présentés dans les cellules.
 */
import type { ColumnDef } from '@tanstack/react-table';
import {
  Calendar03Icon,
  CheckmarkCircle02Icon,
  EyeIcon,
  File02Icon,
  Flag02Icon,
  PencilEdit01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { CountryResponse, TaxRegimeResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { DateDisplay } from '@/components/common/date-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import type { CustomRowAction } from '@/components/tables/types';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useCountry } from '@/features/reference/hooks';

import type { RegimeTableActions } from './types';

/**
 * Construit les colonnes localisées, les références pays et les actions.
 *
 * @param countries Pays déjà chargés pour les libellés de juridiction.
 * @param actions Callbacks de fiche et d’édition fournis par la page.
 * @returns Colonnes TanStack typées sur le contrat `TaxRegimeResponse`.
 */
export function useRegimeColumns(
  countries: CountryResponse[],
  actions: RegimeTableActions,
): ColumnDef<TaxRegimeResponse>[] {
  const t = useTranslations('admin.tax.regimes');
  const locale = useLocale();
  const countryByCode = Object.fromEntries(
    countries.map((country) => [country.code, country]),
  ) as Record<string, CountryResponse>;

  return [
    {
      accessorKey: 'label',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.regime')} icon={File02Icon} />
      ),
      cell: ({ row }) => (
        <div className="min-w-52">
          <button
            type="button"
            className="text-start font-medium underline-offset-4 hover:underline"
            onClick={() => actions.onView(row.original.id)}
          >
            {row.original.label}
          </button>
          <code className="text-muted-foreground mt-1 block font-mono text-xs">
            {row.original.code}
          </code>
        </div>
      ),
      enableSorting: false,
      size: 260,
      meta: { skeletonKind: 'text' },
    },
    {
      accessorKey: 'countryCode',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.country')} icon={Flag02Icon} />
      ),
      cell: ({ row }) => (
        <ResolvedRegimeCountry
          code={row.original.countryCode}
          countryByCode={countryByCode}
          locale={locale}
          globalLabel={t('values.global')}
        />
      ),
      enableSorting: false,
      size: 180,
      meta: { skeletonKind: 'text' },
    },
    {
      accessorKey: 'description',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.description')} icon={File02Icon} />
      ),
      cell: ({ row }) => (
        <span className="text-muted-foreground block max-w-80 truncate text-sm">
          {row.original.description || t('values.noDescription')}
        </span>
      ),
      enableSorting: false,
      size: 280,
      meta: { skeletonKind: 'text' },
    },
    {
      accessorKey: 'isActive',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.status')}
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
      size: 150,
      meta: { skeletonKind: 'badge' },
    },
    {
      accessorKey: 'updatedAt',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.updatedAt')} icon={Calendar03Icon} />
      ),
      cell: ({ row }) => (
        <DateDisplay value={row.original.updatedAt} locale={locale} variant="short" />
      ),
      enableSorting: false,
      size: 145,
      meta: { skeletonKind: 'date' },
    },
    {
      id: 'actions',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.actions')} icon={EyeIcon} />
      ),
      cell: ({ row }) => {
        const regime = row.original;
        const customActions: CustomRowAction<TaxRegimeResponse>[] = [
          {
            label: t('actions.view'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: () => actions.onView(regime.id),
          },
          {
            label: t('actions.edit'),
            icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
            onClick: () => actions.onEdit(regime.id),
          },
        ];

        return <DataTableRowActions row={regime} actions={{ customActions }} />;
      },
      enableSorting: false,
      enableHiding: false,
      size: 64,
      meta: { skeletonKind: 'actions' },
    },
  ];
}

/**
 * Présente le pays par son nom traduit, en résolvant les codes absents du
 * cache initial sans remplacer une erreur réseau par un faux libellé.
 */
function ResolvedRegimeCountry({
  code,
  countryByCode,
  locale,
  globalLabel,
}: {
  code: string | null;
  countryByCode: Record<string, CountryResponse>;
  locale: string;
  globalLabel: string;
}) {
  const country = useCountry(code ?? '', {
    enabled: Boolean(code && !countryByCode[code]),
  });

  if (!code) return <Badge variant="outline">{globalLabel}</Badge>;

  const resolved = country.data ? { ...countryByCode, [code]: country.data } : countryByCode;
  if (country.isError && !countryByCode[code]) {
    return (
      <span className="text-destructive text-sm" title={country.error.message}>
        {code}
      </span>
    );
  }

  return (
    <CountryCodeDisplay
      code={code}
      countryByCode={resolved}
      displayLocale={locale}
      globalLabel={globalLabel}
    />
  );
}
