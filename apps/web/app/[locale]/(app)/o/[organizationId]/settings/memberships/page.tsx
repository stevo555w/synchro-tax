'use client';

import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshIcon, UserMultiple02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { MembershipsTable } from '@/features/organizations/memberships/table/table';
import type { MembershipsTableQuery } from '@/features/organizations/memberships/table/types';
import { useOrganizationMemberships } from '@/features/organizations/hooks/use-organization-memberships';
import { Button } from '@workspace/ui/components/button';

/**
 * Liste prop-driven des adhésions de l'organisation courante.
 *
 * L'endpoint org-scoped fournit les champs de base. Les informations
 * enrichies (logo, rôles et profils) restent facultatives dans la table,
 * qui est également alimentée par la route d'audit plateforme.
 */
export default function OrganizationMembershipsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = use(params);
  const router = useRouter();
  const t = useTranslations('admin.organizationAudits');
  const tOrganizations = useTranslations('admin.organizations.table');
  const [query, setQuery] = useState<MembershipsTableQuery>({ limit: 50 });
  const result = useOrganizationMemberships(organizationId, query);

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={UserMultiple02Icon}
        title={t('memberships.title')}
        description={t('memberships.description')}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void result.refetch()}
            disabled={result.isFetching}
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={result.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {result.isFetching
              ? tOrganizations('actions.refreshing')
              : tOrganizations('actions.refresh')}
          </Button>
        }
      />
      {result.isError ? (
        <ErrorState
          error={result.error}
          onRetry={() => void result.refetch()}
          isPending={result.isFetching}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <MembershipsTable
          data={result.data?.items ?? []}
          query={query}
          nextCursor={result.data?.nextCursor ?? null}
          isLoading={result.isFetching}
          onQueryChange={setQuery}
          actions={{}}
          columnConfig={{ showOrganization: false, showRoles: false }}
          hiddenColumns={[]}
          onRowClick={(membership) =>
            router.push(`/o/${organizationId}/settings/memberships/${membership.id}`)
          }
          className="w-full"
          emptyTitle={t('emptyTitle')}
          emptyDescription={t('emptyDescription')}
          emptyMessage={t('emptyDescription')}
          skeletonRows={8}
        />
      )}
    </PageContainer>
  );
}
