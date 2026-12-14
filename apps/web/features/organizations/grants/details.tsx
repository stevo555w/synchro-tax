'use client';

import { useLocale, useTranslations } from 'next-intl';
import { HugeiconsIcon } from '@hugeicons/react';
import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import type { PlatformGrantActorReference } from '@workspace/contracts';

import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import { LoadingState } from '@/components/layout/loading-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { getTextInitials, ReferenceLink } from '@/components/tables/factory';
import {
  usePlatformOrganization,
  usePlatformOrganizationGrant,
} from '@/features/organizations/hooks/use-platform';
import { getAccessRolePresentation } from '@/features/organizations/roles/role-presentation';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

/** Affiche la portée, la durée et les métadonnées d’audit sans exposer l’ID du grant. */
export function OrganizationGrantDetails({
  id,
  parentId,
}: ResourceDetailsProps): React.JSX.Element {
  const t = useTranslations('admin.organizationAudits.grants');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const auditT = useTranslations('admin.organizationAudits');
  const locale = useLocale() as Locale;
  const query = usePlatformOrganizationGrant(parentId ?? '', id);
  const organizationQuery = usePlatformOrganization(parentId ?? '', {
    enabled: Boolean(parentId),
  });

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

  const grant = query.data;
  const unavailable = auditT('unavailable');
  const memberName = grant.membership.userFullName || grant.membership.userEmail || unavailable;
  const rolePresentation = getAccessRolePresentation(grant.role.code);

  return (
    <div className="space-y-5">
      <header className="flex min-w-0 items-center gap-4 p-2">
        <ReferenceLink
          href={overlayPath(adminPaths.users, {
            mode: 'view',
            id: grant.membership.userId,
          })}
          className="flex min-w-0 items-center gap-4"
        >
          <Avatar className="size-14 shrink-0 rounded-full">
            <AvatarImage
              src={grant.membership.userAvatarUrl ?? undefined}
              alt=""
              className="rounded-full object-cover"
            />
            <AvatarFallback className="rounded-full text-sm font-semibold">
              {getTextInitials(memberName)}
            </AvatarFallback>
          </Avatar>
          <span className="min-w-0">
            <span className="block truncate text-lg font-semibold">{memberName}</span>
            {grant.membership.userFullName && grant.membership.userEmail ? (
              <span className="text-muted-foreground mt-1 block truncate text-sm">
                {grant.membership.userEmail}
              </span>
            ) : null}
          </span>
        </ReferenceLink>
      </header>
      <DetailFieldSet title={t('title')}>
        <dl className="grid gap-4">
          <DetailField label={t('columns.role')}>
            <Badge
              variant="outline"
              className={`h-auto max-w-full gap-1.5 whitespace-normal border-transparent py-1 text-left ${rolePresentation.toneClassName}`}
            >
              <HugeiconsIcon
                icon={rolePresentation.icon}
                className="size-3.5 shrink-0"
                aria-hidden
              />
              <span>{grant.role.label}</span>
            </Badge>
          </DetailField>
          <DetailField label={detailsT('organizationName')}>
            {parentId ? (
              <ReferenceLink href={adminPaths.organizationDetail(parentId)}>
                {organizationQuery.data?.tradeName || organizationQuery.data?.legalName || parentId}
              </ReferenceLink>
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={t('columns.status')}>
            <StatusBadge status={grant.status} />
          </DetailField>
          <DetailField label={detailsT('periodFrom')}>
            {grant.periodFrom ? (
              <DateDisplay value={grant.periodFrom} locale={locale} />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={detailsT('periodTo')}>
            {grant.periodTo ? (
              <DateDisplay value={grant.periodTo} locale={locale} />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={detailsT('validUntil')}>
            {grant.validUntil ? (
              <DateDisplay value={grant.validUntil} locale={locale} variant="datetime" />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={detailsT('grantedBy')}>
            <GrantActor
              reference={grant.grantedByUser}
              userId={grant.grantedBy}
              unavailable={unavailable}
            />
          </DetailField>
          <DetailField label={detailsT('grantedAt')}>
            <DateDisplay value={grant.grantedAt} locale={locale} variant="datetime" />
          </DetailField>
          <DetailField label={detailsT('revokedAt')}>
            {grant.revokedAt ? (
              <DateDisplay value={grant.revokedAt} locale={locale} variant="datetime" />
            ) : (
              <UnavailableValue label={unavailable} />
            )}
          </DetailField>
          <DetailField label={detailsT('revokedBy')}>
            <GrantActor
              reference={grant.revokedByUser}
              userId={grant.revokedBy}
              unavailable={unavailable}
            />
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}

function GrantActor({
  reference,
  userId,
  unavailable,
}: {
  reference: PlatformGrantActorReference | null;
  userId: string | null | undefined;
  unavailable: string;
}): React.JSX.Element {
  if (!reference) {
    return <UnavailableValue label={unavailable} />;
  }

  const name = reference.fullName || reference.email;
  if (!name) {
    return <UnavailableValue label={unavailable} />;
  }

  const content = (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar className="size-8 shrink-0 rounded-full">
        <AvatarImage
          src={reference.avatarUrl ?? undefined}
          alt=""
          className="rounded-full object-cover"
        />
        <AvatarFallback className="rounded-full text-[10px]">
          {getTextInitials(name)}
        </AvatarFallback>
      </Avatar>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{name}</span>
        {reference.email && reference.fullName ? (
          <span className="text-muted-foreground block truncate text-xs">{reference.email}</span>
        ) : null}
      </span>
    </span>
  );

  return userId ? (
    <ReferenceLink
      href={overlayPath(adminPaths.users, { mode: 'view', id: userId })}
      className="block min-w-0"
    >
      {content}
    </ReferenceLink>
  ) : (
    content
  );
}
