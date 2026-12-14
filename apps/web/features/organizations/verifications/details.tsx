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
import { usePlatformOrganizationVerification } from '@/features/organizations/hooks/use-platform';
import type { Locale } from '@/i18n/routing';
import { adminPaths } from '@/lib/constants/routes';

/** Renders the complete verification result and its support metadata. */
export function OrganizationVerificationDetails({
  id,
  parentId,
}: ResourceDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.verifications');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const query = usePlatformOrganizationVerification(parentId ?? '', id);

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

  const verification = query.data;
  const unavailable = auditT('unavailable');

  return (
    <div className="space-y-5">
      <DetailFieldSet title={t('title')}>
        <dl className="grid gap-4">
          <DetailField label={t('columns.checkType')} value={verification.checkType} />
          <DetailField label={t('columns.result')}>
            <StatusBadge status={verification.result} />
          </DetailField>
          <DetailField label={t('columns.source')} value={verification.source} />
          <DetailField
            label={t('columns.externalReference')}
            value={verification.externalReference || unavailable}
          />
          <DetailField
            label={detailsT('checkedBy')}
            value={verification.checkedBy || unavailable}
            mono
          />
          <DetailField label={t('columns.checkedAt')}>
            <DateDisplay value={verification.checkedAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={detailsT('details')}>
            {Object.keys(verification.details).length > 0 ? (
              <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs">
                {JSON.stringify(verification.details, null, 2)}
              </pre>
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={detailsT('organizationName')}>
            {parentId ? (
              <ReferenceLink href={adminPaths.organizationDetail(parentId)}>
                {verification.organizationName}
              </ReferenceLink>
            ) : (
              verification.organizationName
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}
