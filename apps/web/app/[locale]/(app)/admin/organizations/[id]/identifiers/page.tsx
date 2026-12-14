'use client';

/**
 * Page d’audit des identifiants officiels d’une organisation.
 *
 * La page orchestre le chargement, l’en-tête et l’ouverture des détails;
 * la table dédiée gère les colonnes, filtres, recherche et curseurs.
 */

import * as React from 'react';
import { FingerprintScanIcon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import {
  usePlatformOrganization,
  usePlatformOrganizationIdentifiers,
} from '@/features/organizations/hooks/use-platform';
import { IdentifiersTable } from '@/features/organizations/identifiers/table/table';
import { setOverlayTarget } from '@/lib/constants/routes';
import type { PlatformOrganizationsControllerListIdentifiersQuery } from '@workspace/contracts';

export default function OrganizationIdentifiersPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  const { id } = React.use(params);
  const t = useTranslations('admin.organizationAudits');
  const tOrganizations = useTranslations('admin.organizationAudits.organizations.detail');
  const tIdentifiers = useTranslations('admin.organizationAudits.identifiers');
  const tOrganizationsTable = useTranslations('admin.organizations.table');
  const [query, setQuery] = React.useState<PlatformOrganizationsControllerListIdentifiersQuery>({
    limit: 50,
  });
  const organizationResult = usePlatformOrganization(id);
  const identifiersResult = usePlatformOrganizationIdentifiers(id, query);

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
        eyebrowIcon={FingerprintScanIcon}
        title={
          <span className="inline-flex flex-wrap items-baseline gap-2">
            {tIdentifiers('title')}
            <span className="text-muted-foreground" aria-hidden>
              ·
            </span>
            <PageHeaderValue>{organizationName}</PageHeaderValue>
          </span>
        }
        description={tIdentifiers('description')}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void identifiersResult.refetch()}
            disabled={identifiersResult.isFetching}
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={identifiersResult.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {identifiersResult.isFetching
              ? tOrganizationsTable('actions.refreshing')
              : tOrganizationsTable('actions.refresh')}
          </Button>
        }
      />
      {identifiersResult.isError ? (
        <ErrorState
          error={identifiersResult.error}
          title={tIdentifiers('loadError')}
          onRetry={() => void identifiersResult.refetch()}
          isPending={identifiersResult.isFetching}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <IdentifiersTable
          data={identifiersResult.data?.items ?? []}
          query={query}
          nextCursor={identifiersResult.data?.nextCursor ?? null}
          isLoading={identifiersResult.isFetching}
          onQueryChange={setQuery}
          onRowClick={(identifier) => setOverlayTarget({ mode: 'view', id: identifier.id })}
          emptyTitle={tIdentifiers('emptyTitle')}
          emptyDescription={tIdentifiers('emptyDescription')}
          emptyMessage={tIdentifiers('emptyDescription')}
        />
      )}
    </PageContainer>
  );
}
