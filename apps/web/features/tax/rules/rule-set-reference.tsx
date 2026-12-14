'use client';

/**
 * Résout et présente un jeu parent sans exposer son UUID comme libellé
 * principal. Le catalogue courant est privilégié; une query de détail est
 * utilisée uniquement lorsque le jeu n’y figure pas.
 *
 * @module features/tax/rules/rule-set-reference
 */
import { useMemo } from 'react';
import { File02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import type { CountryResponse, RuleSetResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';

import { ErrorState } from '@/components/common/error-state';
import { Skeleton } from '@/components/common/skeleton';
import { CountryCodeDisplay, CountryLogo } from '@/components/tables/factory/country-display';
import { ReferenceLink } from '@/components/tables/factory';
import { useCountry } from '@/features/reference/hooks';
import { useTaxRuleSet } from '@/features/tax/hooks';
import { resourceOverlayPath } from '@/lib/constants/routes';
import { getLocalizedCountryName } from '@/lib/utils/country';

import { TAX_RULE_SET_STATUS_CLASSES } from './presentation';

/** Props de la référence résolue d’un jeu de règles. */
export interface TaxRuleSetReferenceProps {
  /** UUID du jeu associé à la règle. */
  id: string;
  /** Entrée déjà chargée par le catalogue de la page, si disponible. */
  record?: RuleSetResponse;
  /** Pays déjà chargés par le catalogue de références. */
  countries?: CountryResponse[];
  /** Présentation condensée adaptée aux cellules de tableau. */
  compact?: boolean;
}

/**
 * Affiche nom, code/version et pays du jeu de règles avec liens vers les
 * références plateforme correspondantes.
 *
 * @param props Identifiant de relation, données préchargées et densité.
 * @returns Référence lisible ou un état explicite de résolution.
 */
export function TaxRuleSetReference({
  id,
  record,
  countries = [],
  compact = false,
}: TaxRuleSetReferenceProps) {
  const t = useTranslations('admin.tax.rules');
  const locale = useLocale();
  const query = useTaxRuleSet(id, { enabled: !record });
  const ruleSet = record ?? query.data;
  const countryByCode = useMemo(() => {
    const result = Object.fromEntries(countries.map((country) => [country.code, country]));
    return result;
  }, [countries]);
  const countryQuery = useCountry(ruleSet?.countryCode ?? '', {
    enabled: Boolean(ruleSet?.countryCode && !countryByCode[ruleSet.countryCode]),
  });
  const resolvedCountries = useMemo(
    () =>
      countryQuery.data
        ? { ...countryByCode, [countryQuery.data.code]: countryQuery.data }
        : countryByCode,
    [countryByCode, countryQuery.data],
  );

  if (!ruleSet && query.isPending) {
    return (
      <span className="flex min-w-36 flex-col gap-1.5" aria-label={t('values.resolvingRuleSet')}>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-24" />
      </span>
    );
  }

  if (!ruleSet) {
    return (
      <ErrorState
        error={query.error ?? t('values.ruleSetUnavailable')}
        title={t('values.ruleSetUnavailable')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
        variant="compact"
      />
    );
  }

  const country = (
    <CountryCodeDisplay
      code={ruleSet.countryCode}
      countryByCode={resolvedCountries}
      displayLocale={locale}
      globalLabel={t('values.supranational')}
    />
  );
  const countryContent = (
    <ReferenceLink
      href={resourceOverlayPath('reference.countries', {
        mode: 'view',
        id: ruleSet.countryCode,
      })}
      className="pointer-events-auto relative inline-flex min-w-0 items-center"
    >
      {country}
    </ReferenceLink>
  );
  const compactCountryContent = (
    <ReferenceLink
      href={resourceOverlayPath('reference.countries', {
        mode: 'view',
        id: ruleSet.countryCode,
      })}
      className="pointer-events-auto relative inline-flex min-w-0 items-center gap-1.5"
    >
      <CountryLogo logoUrl={resolvedCountries[ruleSet.countryCode]?.logoUrl} className="size-5" />
      <span className="min-w-0 truncate text-xs">
        {getLocalizedCountryName(
          ruleSet.countryCode,
          locale,
          locale.startsWith('fr')
            ? (resolvedCountries[ruleSet.countryCode]?.nameFr ?? ruleSet.countryCode)
            : (resolvedCountries[ruleSet.countryCode]?.nameEn ?? ruleSet.countryCode),
        )}
      </span>
      <code className="text-muted-foreground shrink-0 font-mono text-[10px]">
        {ruleSet.countryCode}
      </code>
    </ReferenceLink>
  );

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <ReferenceLink
        href={resourceOverlayPath('tax.rule-sets', { mode: 'view', id: ruleSet.id })}
        className="pointer-events-auto relative flex min-w-0 items-center gap-1.5 font-medium"
      >
        <HugeiconsIcon icon={File02Icon} className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">{ruleSet.name}</span>
      </ReferenceLink>
      {compact ? (
        <span className="text-muted-foreground min-w-0">{compactCountryContent}</span>
      ) : (
        <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm">
          {countryContent}
          {countryQuery.isPending && !countryQuery.data && (
            <span className="sr-only">{t('values.resolvingCountry')}</span>
          )}
          {countryQuery.isError && (
            <span className="text-destructive" title={countryQuery.error.message}>
              {t('values.countryUnavailable')}
            </span>
          )}
        </span>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <code className="text-muted-foreground truncate font-mono text-xs">
          {ruleSet.code} · v{ruleSet.version}
        </code>
        <Badge
          variant="outline"
          className={`shrink-0 px-1.5 py-0 text-[10px] ${TAX_RULE_SET_STATUS_CLASSES[ruleSet.status]}`}
        >
          {t(`ruleSetStatuses.${ruleSet.status}`)}
        </Badge>
      </div>
    </div>
  );
}
