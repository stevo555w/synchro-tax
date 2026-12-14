'use client';

import { useLocale, useTranslations } from 'next-intl';
import { HugeiconsIcon } from '@hugeicons/react';
import { Badge } from '@workspace/ui/components/badge';

import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { usePlatformOrganizationInvitation } from '@/features/organizations/hooks/use-platform';
import {
  getAccessRoleLabelKey,
  getAccessRolePresentation,
} from '@/features/organizations/roles/role-presentation';
import type { Locale } from '@/i18n/routing';
import { adminPaths } from '@/lib/constants/routes';

/** Shows the invitation lifecycle and scope without exposing any token. */
export function OrganizationInvitationDetails({
  id,
  parentId,
}: ResourceDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.invitations');
  const roleT = useTranslations('organizations');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const query = usePlatformOrganizationInvitation(parentId ?? '', id);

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

  const invitation = query.data;
  const unavailable = auditT('unavailable');
  const invitee = invitation.inviteeEmail ?? invitation.inviteePhone;
  const roleLabelKey = invitation.roleCode ? getAccessRoleLabelKey(invitation.roleCode) : null;
  const roleLabel = invitation.roleCode
    ? roleLabelKey
      ? roleT(roleLabelKey)
      : invitation.roleCode
    : null;
  const rolePresentation = invitation.roleCode
    ? getAccessRolePresentation(invitation.roleCode)
    : null;

  return (
    <div className="space-y-5">
      <DetailFieldSet title={t('title')}>
        <dl className="grid gap-4">
          <DetailField label={t('columns.invitee')} value={invitee || unavailable} />
          <DetailField label={t('columns.kind')} value={invitation.invitationKind} />
          <DetailField label={t('columns.role')}>
            {roleLabel && rolePresentation ? (
              <Badge
                variant="outline"
                className={`gap-1.5 border-transparent ${rolePresentation.toneClassName}`}
              >
                <HugeiconsIcon icon={rolePresentation.icon} className="size-3" aria-hidden />
                <span>{roleLabel}</span>
              </Badge>
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={t('columns.status')}>
            <StatusBadge status={invitation.status} />
          </DetailField>
          <DetailField
            label={detailsT('periodFrom')}
            value={invitation.periodFrom || unavailable}
          />
          <DetailField label={detailsT('periodTo')} value={invitation.periodTo || unavailable} />
          <DetailField label={detailsT('invitedBy')} value={invitation.invitedBy} mono />
          <DetailField label={t('columns.createdAt')}>
            <DateDisplay value={invitation.createdAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={detailsT('expiresAt')}>
            <DateDisplay value={invitation.expiresAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={detailsT('acceptedAt')}>
            {invitation.acceptedAt ? (
              <DateDisplay value={invitation.acceptedAt} locale={locale} variant="datetime" />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField
            label={detailsT('acceptedBy')}
            value={invitation.acceptedBy || unavailable}
            mono
          />
          <DetailField label={detailsT('revokedAt')}>
            {invitation.revokedAt ? (
              <DateDisplay value={invitation.revokedAt} locale={locale} variant="datetime" />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={detailsT('organizationName')}>
            {parentId ? (
              <ReferenceLink href={adminPaths.organizationDetail(parentId)}>
                {invitation.organizationName}
              </ReferenceLink>
            ) : (
              invitation.organizationName
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}
