'use client';

/**
 * Carte synthétique d’une administration fiscale avec ses références
 * principales et les actions disponibles dans le catalogue.
 */
import {
  BankIcon,
  ArrowRight01Icon,
  Building03Icon,
  CalculatorIcon,
  Globe02Icon,
  InformationCircleIcon,
  PencilEdit01Icon,
  Shield01Icon,
  Store01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { CountryResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import { DataTableRowActions } from '@/components/tables/data-table-row-actions';
import { ReferenceLink } from '@/components/tables/factory';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { Link } from '@/i18n/navigation';
import { getLocalizedCountryName } from '@/lib/utils/country';
import { adminPaths } from '@/lib/constants/routes';

import type { TaxAuthorityRow, TaxAuthorityRowActions } from './table/types';

/** Propriétés nécessaires pour afficher une carte d’administration fiscale. */
export interface TaxAuthorityCardProps {
  /** Données de l’administration renvoyées par le contrat API. */
  record: TaxAuthorityRow;
  /** Pays résolu depuis le cache partagé, si disponible. */
  country?: CountryResponse;
  /** Actions facultatives de consultation, gestion et suppression. */
  actions?: TaxAuthorityRowActions;
}

/**
 * Présente le logo, le nom, le code, la juridiction, le type et le site
 * officiel sans devoir ouvrir la fiche.
 *
 * @param props Enregistrement, pays résolu et actions disponibles.
 * @returns Une carte responsive de l’administration fiscale.
 */
export function TaxAuthorityCard({ record, country, actions }: TaxAuthorityCardProps) {
  const t = useTranslations('admin.reference.taxAuthorities');
  const locale = useLocale();
  const countryName = getLocalizedCountryName(
    record.countryCode,
    locale,
    country ? (locale.startsWith('fr') ? country.nameFr : country.nameEn) : record.countryCode,
  );
  const customActions = [];
  if (actions?.onViewDetails) {
    customActions.push({
      label: t('actions.viewDetails'),
      icon: <HugeiconsIcon icon={InformationCircleIcon} className="size-4" aria-hidden />,
      onClick: actions.onViewDetails,
    });
  }
  if (actions?.onEdit) {
    customActions.push({
      label: t('actions.edit'),
      icon: <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />,
      onClick: actions.onEdit,
    });
  }

  const kindIcon =
    record.kind === 'tax'
      ? CalculatorIcon
      : record.kind === 'customs'
        ? Globe02Icon
        : record.kind === 'social_security'
          ? Shield01Icon
          : record.kind === 'treasury'
            ? Store01Icon
            : InformationCircleIcon;

  return (
    <article className="group/card bg-card/30 border-border/60 hover:border-primary/35 hover:bg-card/60 relative isolate flex min-w-0 flex-col overflow-hidden rounded-sm border shadow-sm transition-colors hover:shadow-md">
      <Link
        href={`${adminPaths.referenceTaxAuthorities}?view=${encodeURIComponent(record.id)}`}
        aria-label={`${t('actions.viewDetails')}: ${record.name}`}
        className="focus-visible:ring-ring absolute inset-0 z-0 rounded-sm focus-visible:outline-none focus-visible:ring-2"
      />
      <header className="pointer-events-none relative z-10 flex min-w-0 items-start gap-3 p-3 pb-2">
        <TaxAuthorityLogo
          src={record.logoUrl}
          alt=""
          className="h-12 max-w-40"
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={BankIcon} className="size-5" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">{record.name}</h2>
          <ReferenceLink
            href={`${adminPaths.referenceTaxAuthorities}?view=${encodeURIComponent(record.id)}`}
            className="text-muted-foreground pointer-events-auto relative z-20 mt-1 block w-fit max-w-full truncate font-mono text-xs"
          >
            {record.code}
          </ReferenceLink>
        </div>
        {actions && (actions.onViewDetails || actions.onEdit || actions.onDelete) ? (
          <div className="pointer-events-auto relative z-20">
            <DataTableRowActions
              row={record}
              actions={{
                customActions,
                onDelete: actions.onDelete,
              }}
            />
          </div>
        ) : null}
      </header>

      <div className="border-border/60 pointer-events-none relative z-10 mx-3 my-1 flex flex-wrap gap-1.5 border-y py-2.5">
        <Badge
          variant={
            record.kind === 'tax' ? 'default' : record.kind === 'other' ? 'outline' : 'secondary'
          }
          className="gap-1.5"
        >
          <HugeiconsIcon icon={kindIcon} className="size-3.5" aria-hidden />
          {t(`kinds.${record.kind}`)}
        </Badge>
        <Badge variant="outline" className="max-w-full gap-1.5">
          <CountryLogo
            countryCode={record.countryCode}
            logoUrl={country?.logoUrl}
            className="size-4 rounded-full"
          />
          <span className="truncate">{countryName}</span>
          <code className="text-muted-foreground font-mono text-[10px]">{record.countryCode}</code>
        </Badge>
      </div>

      <div className="pointer-events-none relative z-10 flex-1 space-y-3 p-3 pt-2">
        <div className="min-h-10">
          {record.websiteUrl ? (
            <a
              href={record.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary pointer-events-auto relative z-20 block truncate text-sm underline-offset-4 hover:underline"
              title={record.websiteUrl}
            >
              {record.websiteUrl}
            </a>
          ) : (
            <p className="text-muted-foreground text-sm">{t('table.noWebsite')}</p>
          )}
        </div>
      </div>

      <footer className="border-border/50 pointer-events-none relative z-10 flex min-w-0 items-center justify-between gap-3 border-t px-3 py-2.5">
        <span className="text-muted-foreground min-w-0 truncate text-xs">
          <span className="font-medium">{t('table.createdAt')}: </span>
          <DateDisplay value={record.createdAt} locale={locale} variant="short" />
        </span>
        <Link
          href={adminPaths.referenceTaxCentresForAuthority(record.id)}
          className="text-primary hover:text-primary/80 focus-visible:ring-ring pointer-events-auto relative z-20 inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2"
          aria-label={`${t('actions.viewCentres')}: ${record.name}`}
        >
          <HugeiconsIcon icon={Building03Icon} className="size-3.5" aria-hidden />
          {t('actions.viewCentres')}
          <HugeiconsIcon
            icon={ArrowRight01Icon}
            className="size-3.5 transition-transform group-hover/card:translate-x-0.5 rtl:rotate-180"
            aria-hidden
          />
        </Link>
      </footer>
    </article>
  );
}

TaxAuthorityCard.displayName = 'TaxAuthorityCard';
