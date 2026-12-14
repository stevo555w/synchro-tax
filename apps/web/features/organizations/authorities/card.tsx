'use client';

import {
  ArrowRight01Icon,
  BankIcon,
  Calendar03Icon,
  FileValidationIcon,
  FingerprintScanIcon,
  Globe02Icon,
  Location01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { DateDisplay } from '@/components/common/date-display';
import { StatusBadge } from '@/components/common/status-badge';
import { TaxAuthorityLogo } from '@/components/common/tax-authority-logo';
import type { Locale } from '@/i18n/routing';

import type { OrganizationAuthorityRow } from './table/types';

export interface OrganizationAuthorityCardProps {
  authority: OrganizationAuthorityRow;
  unavailable: string;
  onView?: () => void;
}

/** Carte de rattachement alignée sur les cartes du module Fiscalité. */
export function OrganizationAuthorityCard({
  authority,
  unavailable,
  onView,
}: OrganizationAuthorityCardProps) {
  const t = useTranslations('admin.organizationAudits.authorities');
  const locale = useLocale() as Locale;
  const reference = authority.authority;

  return (
    <article className="group/card bg-card/30 border-border/60 hover:border-primary/35 hover:bg-card/60 min-h-116 relative flex min-w-0 flex-col overflow-hidden rounded-sm border shadow-sm transition-colors hover:shadow-md">
      {onView && (
        <button
          type="button"
          aria-label={t('viewDetailsFor', { name: reference.name })}
          onClick={onView}
          className="focus-visible:outline-primary absolute inset-0 z-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
        />
      )}
      <header className="pointer-events-none relative z-10 flex min-w-0 items-start gap-3 p-3 pb-2">
        <TaxAuthorityLogo
          src={reference.logoUrl}
          alt={reference.name}
          className="h-10 max-w-36"
          layout="intrinsic"
          fallback={<HugeiconsIcon icon={BankIcon} className="size-5" aria-hidden />}
        />
        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word truncate text-base font-semibold" title={reference.name}>
            {reference.name}
          </h2>
          <code className="text-muted-foreground mt-1 block break-all font-mono text-xs">
            {reference.code} · {reference.countryCode}
          </code>
        </div>
      </header>

      <div className="border-border/60 pointer-events-none relative z-10 mx-3 my-1 flex flex-wrap gap-1.5 border-y py-2.5">
        <Badge variant="outline" className="gap-1.5">
          <HugeiconsIcon icon={Globe02Icon} className="size-3.5" aria-hidden />
          {t(`kinds.${reference.kind}`)}
        </Badge>
        <StatusBadge status={authority.status} />
        <Badge variant={authority.isPrimary ? 'default' : 'secondary'}>
          {authority.isPrimary ? t('primary') : t('secondary')}
        </Badge>
      </div>

      <div className="pointer-events-none relative z-10 flex flex-1 flex-col gap-3 p-3 pt-2">
        <section className="border-border/60 bg-muted/10 min-w-0 rounded-sm border p-3">
          <h3 className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
            <HugeiconsIcon icon={Location01Icon} className="size-3.5" aria-hidden />
            {t('columns.centre')}
          </h3>
          <p className="wrap-break-word font-medium">{authority.centre?.name ?? t('noCentre')}</p>
          {authority.centre && (
            <p className="text-muted-foreground wrap-break-word mt-0.5 text-xs">
              {[authority.centre.code, authority.centre.city].filter(Boolean).join(' · ')}
            </p>
          )}
        </section>

        <section className="border-border/60 bg-muted/10 min-w-0 rounded-sm border p-3">
          <h3 className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
            <HugeiconsIcon icon={FingerprintScanIcon} className="size-3.5" aria-hidden />
            {t('columns.identifiers')} ·{' '}
            {t('identifierCount', { count: authority.identifiers.length })}
          </h3>
          {authority.identifiers.length ? (
            <div className="space-y-1.5">
              {authority.identifiers.map((identifier) => (
                <div key={identifier.id} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <Badge variant="outline" className="shrink-0 font-mono text-[10px]">
                    {identifier.schemeCode}
                  </Badge>
                  <code className="min-w-0 break-all font-mono text-xs font-medium">
                    {identifier.value}
                  </code>
                  {identifier.isPrimary && <Badge className="text-[10px]">{t('primary')}</Badge>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">{t('none')}</p>
          )}
        </section>

        <section className="border-border/60 bg-muted/10 min-w-0 rounded-sm border p-3">
          <h3 className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide">
            <HugeiconsIcon icon={FileValidationIcon} className="size-3.5" aria-hidden />
            {t('columns.regimes')} ·{' '}
            {t('regimeCount', { count: authority.regimeAssignments.length })}
          </h3>
          {authority.regimeAssignments.length ? (
            <div className="space-y-1.5">
              {authority.regimeAssignments.map(({ id, regime }) => (
                <p key={id} className="wrap-break-word">
                  <span className="font-medium">{regime.label}</span>
                  <span className="text-muted-foreground ml-1 font-mono text-xs">
                    {regime.code}
                  </span>
                </p>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">{t('none')}</p>
          )}
        </section>
      </div>

      <footer className="border-border/50 pointer-events-none relative z-10 flex min-w-0 items-center justify-between gap-3 border-t px-3 py-2.5">
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 truncate text-xs">
          <HugeiconsIcon icon={Calendar03Icon} className="size-3.5 shrink-0" aria-hidden />
          {authority.registeredAt ? (
            <DateDisplay value={authority.registeredAt} locale={locale} variant="short" />
          ) : (
            unavailable
          )}
        </span>
        {onView && (
          <Button
            type="button"
            variant="link"
            className="pointer-events-auto relative z-20 h-auto p-0"
            onClick={onView}
          >
            {t('viewDetails')}
            <HugeiconsIcon icon={ArrowRight01Icon} className="ml-1 size-4" aria-hidden />
          </Button>
        )}
      </footer>
    </article>
  );
}
