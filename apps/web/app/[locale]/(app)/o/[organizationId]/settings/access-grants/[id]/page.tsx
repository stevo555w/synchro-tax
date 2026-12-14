'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DateDisplay } from '@/components/common/date-display';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { RouteLoadingState } from '@/components/layout/route-loading-state';
import { StatusBadge } from '@/components/common/status-badge';
import { useOrganizationGrant, useRevokeOrganizationGrant } from '@/features/organizations/hooks';
import { Link } from '@/i18n/navigation';
import { useLocale } from 'next-intl';
import type { Locale } from '@/i18n/routing';

export default function OrganizationAccessGrantDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string; id: string }>;
}) {
  const { organizationId, id } = React.use(params);
  const locale = useLocale() as Locale;
  const t = useTranslations('admin.organizationAudits.grants');
  const detailsT = useTranslations('admin.organizationAudits.resourceDetails');
  const query = useOrganizationGrant(organizationId, id);
  const revoke = useRevokeOrganizationGrant();
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  if (query.isPending) {
    return (
      <PageContainer as="main" size="default">
        <RouteLoadingState variant="centered" label={detailsT('loading')} />
      </PageContainer>
    );
  }
  if (query.isError || !query.data) {
    return (
      <PageContainer as="main" size="default">
        <ErrorState
          error={query.error ?? detailsT('loadError')}
          onRetry={() => void query.refetch()}
          isPending={query.isFetching}
        />
      </PageContainer>
    );
  }

  const grant = query.data;
  const rows = [
    [t('columns.membership'), grant.membershipId],
    [t('columns.role'), grant.roleId],
    [
      detailsT('periodFrom'),
      grant.periodFrom ? <DateDisplay value={grant.periodFrom} locale={locale} /> : '—',
    ],
    [
      detailsT('periodTo'),
      grant.periodTo ? <DateDisplay value={grant.periodTo} locale={locale} /> : '—',
    ],
    [
      detailsT('validUntil'),
      grant.validUntil ? (
        <DateDisplay value={grant.validUntil} locale={locale} variant="datetime" />
      ) : (
        '—'
      ),
    ],
    [detailsT('grantedBy'), grant.grantedBy],
    [
      detailsT('grantedAt'),
      <DateDisplay value={grant.grantedAt} locale={locale} variant="datetime" />,
    ],
    [
      detailsT('revokedAt'),
      grant.revokedAt ? (
        <DateDisplay value={grant.revokedAt} locale={locale} variant="datetime" />
      ) : (
        '—'
      ),
    ],
    [detailsT('revokedBy'), grant.revokedBy ?? '—'],
  ] as const;

  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title={t('title')}
        description={t('description')}
        badges={[{ label: grant.status }]}
        actions={
          <div className="flex gap-2">
            <Link
              className="inline-flex h-10 items-center rounded-md border px-4 text-sm"
              href={`/o/${organizationId}/settings/access-grants`}
            >
              {t('title')}
            </Link>
            {grant.status === 'active' && (
              <Button type="button" variant="destructive" onClick={() => setConfirmOpen(true)}>
                {t('revoke')}
              </Button>
            )}
          </div>
        }
      />
      <section className="bg-card rounded-xl border p-5">
        <div className="mb-5">
          <StatusBadge status={grant.status} />
        </div>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          {rows.map(([label, value], index) => (
            <div key={`${label}-${index}`} className="min-w-0">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="mt-1 break-all">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && !revoke.isPending) setConfirmOpen(false);
        }}
        onConfirm={() =>
          revoke.mutate(
            { organizationId, grantId: grant.id },
            {
              onSuccess: () => {
                setConfirmOpen(false);
                void query.refetch();
              },
            },
          )
        }
        isPending={revoke.isPending}
        title={t('revokeTitle')}
        description={t('revokeDescription')}
        confirmLabel={t('revoke')}
        cancelLabel={t('cancel')}
        variant="destructive"
      >
        {revoke.isError && <ErrorState error={revoke.error} retryable={false} variant="compact" />}
      </ConfirmDialog>
    </PageContainer>
  );
}
