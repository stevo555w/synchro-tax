'use client';

import { useLocale, useTranslations } from 'next-intl';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { usePlatformOrganizationIdentifier } from '@/features/organizations/hooks/use-platform';
import type { Locale } from '@/i18n/routing';
import { adminPaths } from '@/lib/constants/routes';

/** Renders every non-secret field of one organization identifier. */
export function OrganizationIdentifierDetails({
  id,
  parentId,
}: ResourceDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.identifiers');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const query = usePlatformOrganizationIdentifier(parentId ?? '', id);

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

  const identifier = query.data;
  const unavailable = auditT('unavailable');

  return (
    <div className="space-y-5">
      <DetailFieldSet title={t('title')}>
        <dl className="grid gap-4">
          <DetailField label={t('columns.scheme')} value={identifier.schemeCode} mono />
          <DetailField label={t('columns.value')} value={identifier.value} mono />
          <DetailField label={t('columns.verificationResult')}>
            <StatusBadge status={identifier.verificationResult} />
          </DetailField>
          <DetailField
            label={detailsT('verificationSource')}
            value={identifier.verificationSource || unavailable}
          />
          <DetailField label={detailsT('verifiedAt')}>
            {identifier.verifiedAt ? (
              <DateDisplay value={identifier.verifiedAt} locale={locale} variant="datetime" />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={detailsT('isPrimary')}>
            <BooleanBadge
              enabled={identifier.isPrimary}
              enabledLabel={auditT('yes')}
              disabledLabel={auditT('no')}
            />
          </DetailField>
          <DetailField label={t('columns.active')}>
            <BooleanBadge
              enabled={identifier.active}
              enabledLabel={auditT('yes')}
              disabledLabel={auditT('no')}
            />
          </DetailField>
          <DetailField label={t('columns.createdAt')}>
            <DateDisplay value={identifier.createdAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={detailsT('organizationName')}>
            {parentId ? (
              <ReferenceLink href={adminPaths.organizationDetail(parentId)}>
                {identifier.organizationName}
              </ReferenceLink>
            ) : (
              identifier.organizationName
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}
