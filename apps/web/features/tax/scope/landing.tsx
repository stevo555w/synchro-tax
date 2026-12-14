'use client';

import { ArrowRight01Icon, Flag02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { useCountry } from '@/features/reference/hooks';
import { useTaxScope } from '@/features/tax/scope/hooks';
import { Link } from '@/i18n/navigation';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { getTaxScopedResourcePath } from './routes';

const TAX_RESOURCES = [
  ['rules', 'resourceRules'],
  ['regimes', 'resourceRegimes'],
  ['rule-sets', 'resourceRuleSets'],
  ['obligation-types', 'resourceObligationTypes'],
  ['rule-test-cases', 'resourceRuleTestCases'],
] as const;

/**
 * Landing page shared by the supranational and country-specific workspaces.
 *
 * @returns Resource links scoped to the current session country.
 */
export function TaxScopeLanding(): React.JSX.Element {
  const t = useTranslations('admin.tax.scope');
  const locale = useLocale();
  const scope = useTaxScope();
  const countryCode = scope.data?.countryCode ?? null;
  const country = useCountry(countryCode ?? '', {
    enabled: Boolean(countryCode),
    staleTime: 5 * 60 * 1000,
  });
  const countryName = countryCode
    ? getLocalizedCountryName(
        countryCode,
        locale,
        country.data
          ? locale.startsWith('fr')
            ? country.data.nameFr
            : country.data.nameEn
          : countryCode,
      )
    : null;
  const title =
    countryCode && countryName ? (
      <span className="inline-flex items-center gap-2">
        <CountryLogo countryCode={countryCode} logoUrl={country.data?.logoUrl} className="size-7" />
        <span>
          {t('titleCountry', {
            country: countryName,
          })}
        </span>
      </span>
    ) : (
      t('titleGlobal')
    );

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={title}
        eyebrow={t('selector')}
        eyebrowIcon={Flag02Icon}
        description={t('description')}
      />
      <nav aria-label={t('selector')} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TAX_RESOURCES.map(([resource, label]) => (
          <Link
            key={resource}
            href={getTaxScopedResourcePath(countryCode, resource)}
            className="border-border bg-card text-card-foreground hover:border-primary/50 focus-visible:ring-ring group flex min-h-20 items-center justify-between gap-4 rounded-xl border p-5 transition-colors focus-visible:outline-none focus-visible:ring-2"
          >
            <span className="font-medium">{t(label)}</span>
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              className="text-muted-foreground size-5 shrink-0 transition-transform group-hover:translate-x-1"
              aria-hidden
            />
          </Link>
        ))}
      </nav>
    </PageContainer>
  );
}
