'use client';

/**
 * Page d’audit des vérifications d’une organisation.
 *
 * La page orchestre le chargement, l’en-tête et l’ouverture des détails;
 * la table dédiée gère les colonnes, filtres, recherche et curseurs.
 */

import * as React from 'react';
import { RefreshIcon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import {
  usePlatformOrganization,
  usePlatformOrganizationVerifications,
} from '@/features/organizations/hooks/use-platform';
import { VerificationsTable } from '@/features/organizations/verifications/table/table';
import { setOverlayTarget } from '@/lib/constants/routes';
import type { PlatformOrganizationsControllerListVerificationsQuery } from '@workspace/contracts';

export default function OrganizationVerificationsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  const { id } = React.use(params);
  const t = useTranslations('admin.organizationAudits');
  const tOrganizations = useTranslations('admin.organizationAudits.organizations.detail');
  const tVerifications = useTranslations('admin.organizationAudits.verifications');
  const tOrganizationsTable = useTranslations('admin.organizations.table');
  const [query, setQuery] = React.useState<PlatformOrganizationsControllerListVerificationsQuery>({
    limit: 50,
  });
  const organizationResult = usePlatformOrganization(id);
  const verificationsResult = usePlatformOrganizationVerifications(id, query);

  if (organizationResult.isPending) {
    return (
      <PageContainer as="main" size="wide">
        <LoadingState variant="centered" label={tOrganizations('loading')} />
      </PageContainer>
    );
  }

  if (organizationResult.isError || !organizationResult.data) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={organizationResult.error ?? tOrganizations('loadError')}
          title={tOrganizations('loadError')}
          onRetry={() => void organizationResult.refetch()}
          isPending={organizationResult.isFetching}
        />
      </PageContainer>
    );
  }

  const organizationName = organizationResult.data.tradeName || organizationResult.data.legalName;

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={Shield01Icon}
        title={
          <span className="inline-flex flex-wrap items-baseline gap-2">
            {tVerifications('title')}
            <span className="text-muted-foreground" aria-hidden>
              ·
            </span>
            <PageHeaderValue>{organizationName}</PageHeaderValue>
          </span>
        }
        description={tVerifications('description')}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void verificationsResult.refetch()}
            disabled={verificationsResult.isFetching}
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={verificationsResult.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {verificationsResult.isFetching
              ? tOrganizationsTable('actions.refreshing')
              : tOrganizationsTable('actions.refresh')}
          </Button>
        }
      />
      {verificationsResult.isError ? (
        <ErrorState
          error={verificationsResult.error}
          title={tVerifications('loadError')}
          onRetry={() => void verificationsResult.refetch()}
          isPending={verificationsResult.isFetching}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <VerificationsTable
          data={verificationsResult.data?.items ?? []}
          query={query}
          nextCursor={verificationsResult.data?.nextCursor ?? null}
          isLoading={verificationsResult.isFetching}
          onQueryChange={setQuery}
          onRowClick={(verification) => setOverlayTarget({ mode: 'view', id: verification.id })}
          emptyTitle={tVerifications('emptyTitle')}
          emptyDescription={tVerifications('emptyDescription')}
          emptyMessage={tVerifications('emptyDescription')}
        />
      )}
    </PageContainer>
  );
}
