'use client';

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { RefreshIcon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useOrganizationGrants, useRevokeOrganizationGrant } from '@/features/organizations/hooks';
import { OrganizationGrantsTable } from '@/features/organizations/grants/table/table';
import type {
  OrganizationGrantRow,
  OrganizationGrantsTableQuery,
} from '@/features/organizations/grants/table/types';
import { useRouter } from '@/i18n/navigation';

export default function OrganizationAccessGrantsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = React.use(params);
  const router = useRouter();
  const t = useTranslations('admin.organizationAudits');
  const tOrganizations = useTranslations('admin.organizations.table');
  const [query, setQuery] = React.useState<OrganizationGrantsTableQuery>({ limit: 50 });
  const [grantToRevoke, setGrantToRevoke] = React.useState<OrganizationGrantRow | null>(null);
  const grants = useOrganizationGrants(organizationId, query, {
    placeholderData: keepPreviousData,
  });
  const revokeGrant = useRevokeOrganizationGrant();

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={Shield01Icon}
        title={t('grants.title')}
        description={t('grants.description')}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void grants.refetch()}
            disabled={grants.isFetching}
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={grants.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {grants.isFetching
              ? tOrganizations('actions.refreshing')
              : tOrganizations('actions.refresh')}
          </Button>
        }
      />
      {grants.isError ? (
        <ErrorState
          error={grants.error}
          onRetry={() => void grants.refetch()}
          isPending={grants.isFetching}
          variant="inline"
        />
      ) : (
        <OrganizationGrantsTable
          scope="organization"
          organizationId={organizationId}
          data={grants.data?.items ?? []}
          nextCursor={grants.data?.nextCursor ?? null}
          query={query}
          isLoading={grants.isFetching}
          onQueryChange={setQuery}
          onCreateClick={() => router.push(`/o/${organizationId}/settings/access-grants/new`)}
          actions={{
            onViewDetails: (grant) =>
              router.push(`/o/${organizationId}/settings/access-grants/${grant.id}`),
            onRevoke: (grant) => setGrantToRevoke(grant),
          }}
          onRowClick={(grant) =>
            router.push(`/o/${organizationId}/settings/access-grants/${grant.id}`)
          }
          className="rounded-xl"
          emptyTitle={t('grants.emptyTitle')}
          emptyDescription={t('grants.emptyDescription')}
          skeletonRows={8}
        />
      )}
      <ConfirmDialog
        open={Boolean(grantToRevoke)}
        onOpenChange={(open) => {
          if (!open && !revokeGrant.isPending) setGrantToRevoke(null);
        }}
        onConfirm={() => {
          if (!grantToRevoke) return;
          revokeGrant.mutate(
            { organizationId, grantId: grantToRevoke.id },
            { onSuccess: () => setGrantToRevoke(null) },
          );
        }}
        isPending={revokeGrant.isPending}
        title={t('grants.revokeTitle')}
        description={t('grants.revokeDescription')}
        confirmLabel={t('grants.revoke')}
        cancelLabel={t('grants.cancel')}
        variant="destructive"
      >
        {revokeGrant.isError && (
          <ErrorState error={revokeGrant.error} retryable={false} variant="compact" />
        )}
      </ConfirmDialog>
    </PageContainer>
  );
}
