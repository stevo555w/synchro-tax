'use client';

import { useLocale, useTranslations } from 'next-intl';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { LoadingState } from '@/components/layout/loading-state';
import { getTextInitials, ReferenceLink } from '@/components/tables/factory';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { usePlatformOrganizationMembership } from '@/features/organizations/hooks/use-platform';
import type { Locale } from '@/i18n/routing';
import { adminPaths } from '@/lib/constants/routes';

/** Affiche l'identité du membre et les métadonnées d'adhésion et de révocation. */
export function OrganizationMembershipDetails({
  id,
  parentId,
}: ResourceDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.memberships');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const query = usePlatformOrganizationMembership(parentId ?? '', id);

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

  const membership = query.data;
  const unavailable = auditT('unavailable');
  const memberName = membership.userFullName || membership.userEmail || unavailable;
  const revokerName = membership.revokerFullName || unavailable;

  return (
    <div className="space-y-5">
      <header className="flex min-w-0 items-center gap-4 p-2">
        <ImageLightbox
          src={membership.userAvatarUrl}
          alt={memberName}
          className="size-14 shrink-0 rounded-full"
        >
          <Avatar className="size-14 shrink-0 rounded-full">
            <AvatarImage
              src={membership.userAvatarUrl ?? undefined}
              alt=""
              className="rounded-full object-cover"
            />
            <AvatarFallback className="rounded-full text-sm font-semibold">
              {getTextInitials(memberName)}
            </AvatarFallback>
          </Avatar>
        </ImageLightbox>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">
            {membership.userFullName || membership.userEmail || unavailable}
          </h2>
          {membership.userFullName && membership.userEmail ? (
            <p className="text-muted-foreground mt-1 truncate text-sm">{membership.userEmail}</p>
          ) : null}
          <div className="mt-2">
            <StatusBadge status={membership.status} />
          </div>
        </div>
      </header>
      <DetailFieldSet title={t('title')}>
        <dl className="grid gap-4">
          <DetailField label={t('columns.joinedAt')}>
            <DateDisplay value={membership.joinedAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={t('columns.revokedAt')}>
            {membership.revokedAt ? (
              <DateDisplay value={membership.revokedAt} locale={locale} variant="datetime" />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={t('columns.revokedBy')}>
            {membership.revokedBy ? (
              <div className="flex items-center gap-3">
                <ImageLightbox
                  src={membership.revokerAvatarUrl}
                  alt={revokerName}
                  className="size-8 shrink-0 rounded-md"
                >
                  <Avatar className="size-8 rounded-md">
                    <AvatarImage
                      src={membership.revokerAvatarUrl ?? undefined}
                      alt=""
                      className="object-cover"
                    />
                    <AvatarFallback className="rounded-md">
                      {getTextInitials(revokerName)}
                    </AvatarFallback>
                  </Avatar>
                </ImageLightbox>
                <span>{revokerName}</span>
              </div>
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={t('columns.createdAt')}>
            <DateDisplay value={membership.createdAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={detailsT('organizationName')}>
            {parentId ? (
              <ReferenceLink href={adminPaths.organizationDetail(parentId)}>
                {membership.organizationName}
              </ReferenceLink>
            ) : (
              membership.organizationName
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}
