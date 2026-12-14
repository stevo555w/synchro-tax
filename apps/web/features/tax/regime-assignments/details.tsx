'use client';

/**
 * Fiche en lecture seule d’une déclaration historique de régime.
 *
 * Les affectations ne sont pas modifiables ni supprimables; toute correction
 * doit respecter la contrainte serveur de périodes non chevauchantes et être
 * enregistrée comme une nouvelle déclaration.
 */
import { useMemo } from 'react';
import { ArrowLeft01Icon, Calendar03Icon } from '@hugeicons/core-free-icons';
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
import { UserReferenceCell } from '@/components/tables/factory/user-reference-cell';
import { CountryCodeDisplay } from '@/components/tables/factory/country-display';
import { useCountry } from '@/features/reference/hooks';
import { useTaxRegimeAssignment } from '@/features/tax/hooks';
import { useRouter } from '@/i18n/navigation';
import { orgPaths } from '@/lib/constants/routes';

/**
 * Charge une affectation uniquement à travers la session du tenant.
 *
 * @param props Identifiant de cache organisationnel et UUID de l’affectation.
 * @returns Historique de période, régime, origine et acteur déclaré.
 */
export function TaxRegimeAssignmentDetails({
  organizationId,
  id,
}: {
  organizationId: string;
  id: string;
}) {
  const t = useTranslations('tax.regimeAssignments');
  const locale = useLocale();
  const router = useRouter();
  const query = useTaxRegimeAssignment(organizationId, id);
  const assignment = query.data;
  const countryQuery = useCountry(assignment?.regime.countryCode ?? '', {
    enabled: Boolean(assignment?.regime.countryCode),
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
  if (query.isError || !assignment) {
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
      <header className="bg-muted/30 flex min-w-0 items-center gap-4 rounded-xl p-4">
        <div className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-full">
          <HugeiconsIcon icon={Calendar03Icon} className="size-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('singular')}
          </p>
          <h1 className="wrap-break-word text-xl font-semibold">{assignment.regime.label}</h1>
          <code className="text-muted-foreground mt-1 block font-mono text-sm">
            {assignment.regime.code}
          </code>
        </div>
        <Badge variant="outline">{t(`sources.${assignment.source}`)}</Badge>
      </header>

      {query.isFetching && (
        <p className="text-muted-foreground my-4 text-sm" role="status">
          {t('detail.refreshing')}
        </p>
      )}

      <DetailFieldSet title={t('detail.sections.regime')} className="mt-6">
        <dl className="grid gap-4">
          <DetailField label={t('table.regime')}>
            <button
              type="button"
              onClick={() =>
                router.push(orgPaths(organizationId).taxRegimeDetail(assignment.regime.id))
              }
              className="text-primary text-start underline-offset-4 hover:underline"
            >
              {assignment.regime.label}
            </button>
          </DetailField>
          <DetailField label={t('table.code')} mono value={assignment.regime.code} />
          <DetailField label={t('table.country')}>
            <CountryCodeDisplay
              code={assignment.regime.countryCode}
              countryByCode={countryByCode}
              displayLocale={locale}
              globalLabel={t('values.global')}
            />
          </DetailField>
        </dl>
        {countryQuery.isError && (
          <ErrorState
            error={countryQuery.error}
            retryable={false}
            variant="compact"
            className="mt-3"
          />
        )}
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.period')} className="mt-6">
        <dl className="grid gap-4">
          <DetailField label={t('table.validDuring')}>
            <span className="flex flex-wrap items-center gap-2">
              <DateDisplay value={assignment.validDuring.from} locale={locale} variant="long" />
              <span aria-hidden>→</span>
              {assignment.validDuring.to ? (
                <DateDisplay value={assignment.validDuring.to} locale={locale} variant="long" />
              ) : (
                <span className="text-muted-foreground">{t('values.openEnded')}</span>
              )}
            </span>
            <p className="text-muted-foreground mt-1 text-xs">{t('detail.exclusiveEnd')}</p>
          </DetailField>
          <DetailField label={t('table.source')}>
            <Badge variant="outline">{t(`sources.${assignment.source}`)}</Badge>
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('detail.sections.declaration')} className="mt-6">
        <dl className="grid gap-4">
          <DetailField label={t('table.assignedBy')}>
            <UserReferenceCell
              userId={assignment.assignedBy}
              automatedLabel={t('values.system')}
              unavailableLabel={t('values.userUnavailable')}
            />
          </DetailField>
          <DetailField label={t('table.createdAt')}>
            <DateDisplay value={assignment.createdAt} locale={locale} variant="datetime" />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailActionBar className="flex-col-reverse sm:flex-row">
        <Button
          type="button"
          onClick={() => router.push(orgPaths(organizationId).taxRegimeAssignments)}
          variant="outline"
          className="h-10 w-full gap-2 sm:w-auto"
        >
          <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
          {t('actions.backToHistory')}
        </Button>
      </DetailActionBar>
    </main>
  );
}
