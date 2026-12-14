'use client';

import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { usePlatformOrganizationFiscalYear } from '@/features/organizations/hooks/use-platform';
import type { Locale } from '@/i18n/routing';
import { adminPaths } from '@/lib/constants/routes';

/** Renders the fiscal period and its closure metadata. */
export function OrganizationFiscalYearDetails({
  id,
  parentId,
}: ResourceDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.fiscalYears');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const query = usePlatformOrganizationFiscalYear(parentId ?? '', id);

  if (query.isPending) {
    return <LoadingState variant="centered" label={detailsT('loading')} />;
  }
  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? detailsT('loadError')}
        title={detailsT('loadError')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
      />
    );
  }

  const fiscalYear = query.data;
  const unavailable = auditT('unavailable');

  return (
    <div className="space-y-5">
      <DetailFieldSet title={t('title')}>
        <dl className="grid gap-4">
          <DetailField label={t('columns.label')} value={fiscalYear.label} />
          <DetailField label={t('columns.period')}>
            <span className="tabular-nums">
              {fiscalYear.period.from} – {fiscalYear.period.to}
            </span>
          </DetailField>
          <DetailField label={t('columns.status')}>
            <StatusBadge status={fiscalYear.status} />
          </DetailField>
          <DetailField label={t('columns.closedAt')}>
            {fiscalYear.closedAt ? (
              <DateDisplay value={fiscalYear.closedAt} locale={locale} variant="datetime" />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField
            label={detailsT('closedBy')}
            value={fiscalYear.closedBy || unavailable}
            mono
          />
          <DetailField label={detailsT('organizationName')}>
            {parentId ? (
              <ReferenceLink href={adminPaths.organizationDetail(parentId)}>
                {fiscalYear.organizationName}
              </ReferenceLink>
            ) : (
              fiscalYear.organizationName
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}
