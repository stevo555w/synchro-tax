'use client';

/**
 * Fiche en lecture seule d’un régime applicable à l’organisation.
 *
 * L’API organisationnelle masque les régimes inactifs et les juridictions
 * incompatibles. Un 404 est donc présenté comme une absence de ressource,
 * sans tenter de vérifier ou révéler le catalogue plateforme.
 */
import { useMemo } from 'react';
import { ArrowLeft01Icon, Flag02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useCountry } from '@/features/reference/hooks';
import { useOrganizationTaxRegime } from '@/features/tax/hooks';
import { orgPaths } from '@/lib/constants/routes';
import { useRouter } from '@/i18n/navigation';

/**
 * Charge un régime depuis la vue de portée organisationnelle.
 *
 * @param props Organisation de cache, identifiant du régime applicable.
 * @returns Fiche de référence ou état de chargement/absence.
 */
export function OrganizationTaxRegimeDetails({
  organizationId,
  id,
}: {
  organizationId: string;
  id: string;
}) {
  const t = useTranslations('tax.regimes');
  const locale = useLocale();
  const router = useRouter();
  const query = useOrganizationTaxRegime(organizationId, id);
  const regime = query.data;
  const countryQuery = useCountry(regime?.countryCode ?? '', {
    enabled: Boolean(regime?.countryCode),
  });
  const countryByCode = useMemo(
    () => (countryQuery.data ? { [countryQuery.data.code]: countryQuery.data } : {}),
    [countryQuery.data],
  );

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }
  if (query.isError || !regime) {
    return (
      <ErrorState
        error={query.error ?? t('detail.notFound')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('actions.retry')}
      />
    );
  }

  return (
    <main className="mx-auto flex min-h-full w-full max-w-4xl flex-col px-4 py-8 md:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="bg-primary/10 text-primary flex size-12 items-center justify-center rounded-full">
            <HugeiconsIcon icon={Flag02Icon} className="size-5" aria-hidden />
          </div>
          <div>
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              {t('singular')}
            </p>
            <h1 className="text-2xl font-semibold">{regime.label}</h1>
          </div>
        </div>
        <Badge variant="outline">{t('values.active')}</Badge>
      </div>

      {query.isFetching && (
        <p className="text-muted-foreground mb-4 text-sm" role="status">
          {t('detail.refreshing')}
        </p>
      )}

      <DetailFieldSet title={t('detail.sections.identity')}>
        <dl className="grid gap-4">
          <DetailField label={t('table.code')} mono value={regime.code} />
          <DetailField label={t('table.label')} value={regime.label} />
          <DetailField label={t('table.description')}>
            {regime.description || (
              <span className="text-muted-foreground">{t('values.noDescription')}</span>
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.jurisdiction')} className="mt-6">
        <DetailField label={t('table.country')}>
          <CountryCodeDisplay
            code={regime.countryCode}
            countryByCode={countryByCode}
            displayLocale={locale}
            globalLabel={t('values.global')}
          />
        </DetailField>
        {countryQuery.isError && (
          <ErrorState
            error={countryQuery.error}
            retryable={false}
            variant="compact"
            className="mt-3"
          />
        )}
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.history')} className="mt-6">
        <dl className="grid gap-4">
          <DetailField label={t('table.createdAt')}>
            <DateDisplay value={regime.createdAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={t('table.updatedAt')}>
            <DateDisplay value={regime.updatedAt} locale={locale} variant="datetime" />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailActionBar className="flex-col-reverse sm:flex-row">
        <Button
          type="button"
          onClick={() => router.push(orgPaths(organizationId).taxRegimes)}
          variant="outline"
          className="h-10 w-full gap-2 sm:w-auto"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
          {t('actions.backToCatalog')}
        </Button>
      </DetailActionBar>
    </main>
  );
}
