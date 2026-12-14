'use client';

/**
 * Colonnes localisées du catalogue de jeux de règles fiscales.
 *
 * Les actions de ligne suivent la machine d’état exposée par l’API :
 * brouillon (modifier/soumettre/supprimer), validation (retourner/publier),
 * version validée (retirer), version retirée (lecture seule). Le serveur
 * demeure l’autorité finale pour chaque transition.
 */
import type { ColumnDef } from '@tanstack/react-table';
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  BankIcon,
  Calendar03Icon,
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  EyeIcon,
  File02Icon,
  PencilEdit01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { CountryResponse, RuleSetResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { DataTableColumnHeader } from '@/components/tables/data-table-column-header';
import { Skeleton } from '@/components/common/skeleton';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import type { CustomRowAction } from '@/components/tables/types';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { ReferenceLink } from '@/components/tables/factory';
import { TaxRuleSetStatusBadge } from '@/features/tax/rules/rule-badges';
import { useCountry, useTaxAuthority } from '@/features/reference/hooks';
import { resourceOverlayPath } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';

import type { RuleSetTableActions } from './types';

const RULE_SET_STATUSES = [
  'draft',
  'in_validation',
  'validated',
  'retired',
] as const satisfies readonly RuleSetResponse['status'][];

/** Construit les colonnes d’un catalogue et ses commandes selon les statuts. */
export function useRuleSetColumns(
  countries: CountryResponse[],
  actions: RuleSetTableActions,
): ColumnDef<RuleSetResponse>[] {
  const t = useTranslations('admin.tax.ruleSets');
  const locale = useLocale();
  const countryByCode = Object.fromEntries(countries.map((country) => [country.code, country]));

  const columns: ColumnDef<RuleSetResponse>[] = [
    {
      id: 'name',
      accessorFn: (record) => record.name,
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.name')} icon={File02Icon} />
      ),
      cell: ({ row }) => (
        <div className="flex min-w-56 flex-col items-start gap-1">
          <button
            type="button"
            className="max-w-full truncate text-start font-medium underline-offset-4 hover:underline"
            onClick={() => actions.onView(row.original.id)}
          >
            {row.original.name}
          </button>
          <ResolvedRuleSetCountry
            code={row.original.countryCode}
            countryByCode={countryByCode}
            locale={locale}
            globalLabel={t('values.global')}
          />
          <code className="text-muted-foreground truncate font-mono text-xs">
            {row.original.code} · v{row.original.version}
          </code>
        </div>
      ),
      enableSorting: false,
      size: 300,
      meta: { skeletonKind: 'avatarText' },
    },
    {
      accessorKey: 'status',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.status')}
          icon={CheckmarkCircle02Icon}
        />
      ),
      cell: ({ row }) => {
        const status = row.original.status;
        return <TaxRuleSetStatusBadge status={status} label={t(`statuses.${status}`)} />;
      },
      enableSorting: false,
      size: 150,
      meta: { skeletonKind: 'badge' },
    },
    {
      id: 'authority',
      accessorFn: (record) => record.authorityId ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('table.authority')} icon={BankIcon} />
      ),
      cell: ({ row }) => (
        <ResolvedRuleSetAuthority
          authorityId={row.original.authorityId}
          unavailableLabel={t('values.authorityUnavailable')}
          notSpecifiedLabel={t('values.notSpecified')}
          resolvingLabel={t('detail.resolvingAuthority')}
        />
      ),
      enableSorting: false,
      size: 220,
      meta: { skeletonKind: 'avatarText' },
    },
    {
      id: 'validDuring',
      accessorFn: (record) => record.validDuring?.from ?? '',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.validDuring')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.validDuring ? (
          <span className="flex min-w-40 items-center gap-1.5 text-sm">
            <DateDisplay value={row.original.validDuring.from} locale={locale} variant="short" />
            <span aria-hidden>→</span>
            {row.original.validDuring.to ? (
              <DateDisplay value={row.original.validDuring.to} locale={locale} variant="short" />
            ) : (
              <span className="text-muted-foreground">{t('values.openEnded')}</span>
            )}
          </span>
        ) : (
          <span className="text-muted-foreground text-sm">{t('values.notSpecified')}</span>
        ),
      enableSorting: false,
      size: 230,
      meta: { skeletonKind: 'date' },
    },
    {
      accessorKey: 'isDemonstration',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.kind')}
          icon={CheckmarkCircle02Icon}
        />
      ),
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={
            row.original.isDemonstration
              ? 'border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          }
        >
          {t(row.original.isDemonstration ? 'values.demonstration' : 'values.production')}
        </Badge>
      ),
      enableSorting: false,
      size: 145,
      meta: { skeletonKind: 'badge' },
    },
    {
      accessorKey: 'publishedOn',
      header: ({ column }) => (
        <DataTableColumnHeader
          column={column}
          title={t('table.publishedOn')}
          icon={Calendar03Icon}
        />
      ),
      cell: ({ row }) =>
        row.original.publishedOn ? (
          <DateDisplay value={row.original.publishedOn} locale={locale} variant="short" />
        ) : (
          <span className="text-muted-foreground text-sm">{t('values.notSpecified')}</span>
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
      cell: ({ row }) => {
        const record = row.original;
        const customActions: CustomRowAction<RuleSetResponse>[] = [
          {
            label: t('actions.view'),
            icon: <HugeiconsIcon icon={EyeIcon} className="size-4" aria-hidden />,
            onClick: () => actions.onView(record.id),
          },
        ];

        if (record.status === 'draft') {
          customActions.push(
            {
              label: t('actions.edit'),
              icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
              disabled: actions.isPending,
              onClick: () => actions.onEdit(record.id),
            },
            {
              label: t('actions.submit'),
              icon: <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />,
              disabled: actions.isPending,
              onClick: () => actions.onWorkflow(record.id, 'submit'),
            },
          );
        } else if (record.status === 'in_validation') {
          customActions.push(
            {
              label: t('actions.returnToDraft'),
              icon: <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />,
              disabled: actions.isPending,
              onClick: () => actions.onWorkflow(record.id, 'returnToDraft'),
            },
            {
              label: t('actions.publish'),
              icon: <HugeiconsIcon icon={CheckmarkCircle02Icon} className="size-4" aria-hidden />,
              disabled: actions.isPending,
              onClick: () => actions.onWorkflow(record.id, 'publish'),
            },
          );
        } else if (record.status === 'validated') {
          customActions.push({
            label: t('actions.retire'),
            icon: <HugeiconsIcon icon={CancelCircleIcon} className="size-4" aria-hidden />,
            className: 'text-destructive',
            disabled: actions.isPending,
            onClick: () => actions.onWorkflow(record.id, 'retire'),
          });
        }

        return (
          <DataTableRowActions
            row={record}
            actions={{
              customActions,
              onDelete: actions.onDelete,
              canDelete: (item) => item.status === 'draft',
            }}
          />
        );
      },
      enableSorting: false,
      enableHiding: false,
      size: 64,
      meta: { skeletonKind: 'actions' },
    },
  ];

  return columns;
}

/** Résout chaque juridiction par le hook partagé, avec nom Intl en secours. */
function ResolvedRuleSetCountry({
  code,
  countryByCode,
  locale,
  globalLabel,
}: {
  code: string;
  countryByCode: Record<string, CountryResponse>;
  locale: string;
  globalLabel: string;
}) {
  const countryQuery = useCountry(code, {
    enabled: !countryByCode[code],
  });
  const resolvedCountryByCode = countryQuery.data
    ? { ...countryByCode, [code]: countryQuery.data }
    : countryByCode;
  const fallbackName =
    (locale.startsWith('fr') ? countryByCode[code]?.nameFr : countryByCode[code]?.nameEn) ?? code;
  const localizedName = getLocalizedCountryName(code, locale, fallbackName);

  if (!countryQuery.data && !countryByCode[code]) {
    return (
      <span
        className="text-sm"
        title={countryQuery.isError ? countryQuery.error.message : undefined}
      >
        {localizedName}
        <code className="text-muted-foreground ms-2 font-mono text-[10px]">{code}</code>
      </span>
    );
  }

  return (
    <CountryCodeDisplay
      code={code}
      countryByCode={resolvedCountryByCode}
      displayLocale={locale}
      globalLabel={globalLabel}
    />
  );
}

/** Résout une administration sans exposer son UUID dans la cellule. */
function ResolvedRuleSetAuthority({
  authorityId,
  unavailableLabel,
  notSpecifiedLabel,
  resolvingLabel,
}: {
  authorityId: string | null | undefined;
  unavailableLabel: string;
  notSpecifiedLabel: string;
  resolvingLabel: string;
}) {
  const authority = useTaxAuthority(authorityId ?? '', {
    enabled: Boolean(authorityId),
  });

  if (!authorityId) {
    return <span className="text-muted-foreground text-sm">{notSpecifiedLabel}</span>;
  }
  if (authority.isPending) {
    return (
      <div role="status" aria-label={resolvingLabel} className="flex min-w-40 items-center gap-2">
        <Skeleton className="size-8 shrink-0 rounded-sm" aria-hidden="true" />
        <span className="grid min-w-0 flex-1 gap-1.5">
          <Skeleton className="h-4 w-28 max-w-full" aria-hidden="true" />
          <Skeleton className="h-3 w-16" aria-hidden="true" />
        </span>
      </div>
    );
  }
  if (authority.isError || !authority.data) {
    return (
      <span
        className="text-muted-foreground text-sm"
        title={authority.isError ? authority.error.message : undefined}
      >
        {unavailableLabel}
      </span>
    );
  }

  return (
    <ReferenceLink
      href={resourceOverlayPath('reference.tax-authorities', {
        mode: 'view',
        id: authority.data.id,
      })}
      className="flex min-w-40 items-center gap-2"
    >
      <TaxAuthorityLogo
        src={authority.data.logoUrl}
        alt={authority.data.name}
        className="h-7 max-w-36"
        layout="intrinsic"
        fallback={<HugeiconsIcon icon={BankIcon} className="size-3.5" aria-hidden />}
      />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{authority.data.name}</span>
        <code className="text-muted-foreground block truncate font-mono text-xs">
          {authority.data.code}
        </code>
      </span>
    </ReferenceLink>
  );
}

/** Statuts proposés par la facette, identiques à l’énumération API. */
export { RULE_SET_STATUSES };
