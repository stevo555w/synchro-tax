'use client';

/**
 * Page d’audit des invitations d’une organisation.
 *
 * La page orchestre le chargement, l’en-tête et l’ouverture des détails;
 * la table dédiée gère les colonnes, filtres, recherche et curseurs.
 */

import * as React from 'react';
import { Mail01Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import {
  usePlatformOrganization,
  usePlatformOrganizationInvitations,
} from '@/features/organizations/hooks/use-platform';
import { InvitationsTable } from '@/features/organizations/invitations/table/table';
import { setOverlayTarget } from '@/lib/constants/routes';
import type { PlatformOrganizationsControllerListInvitationsQuery } from '@workspace/contracts';

export default function OrganizationInvitationsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  const { id } = React.use(params);
  const t = useTranslations('admin.organizationAudits');
  const tOrganizations = useTranslations('admin.organizationAudits.organizations.detail');
  const tInvitations = useTranslations('admin.organizationAudits.invitations');
  const tOrganizationsTable = useTranslations('admin.organizations.table');
  const [query, setQuery] = React.useState<PlatformOrganizationsControllerListInvitationsQuery>({
    limit: 50,
  });
  const organizationResult = usePlatformOrganization(id);
  const invitationsResult = usePlatformOrganizationInvitations(id, query);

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
        eyebrowIcon={Mail01Icon}
        title={
          <span className="inline-flex flex-wrap items-baseline gap-2">
            {tInvitations('title')}
            <span className="text-muted-foreground" aria-hidden>
              ·
            </span>
            <PageHeaderValue>{organizationName}</PageHeaderValue>
          </span>
        }
        description={tInvitations('description')}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void invitationsResult.refetch()}
            disabled={invitationsResult.isFetching}
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={invitationsResult.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {invitationsResult.isFetching
              ? tOrganizationsTable('actions.refreshing')
              : tOrganizationsTable('actions.refresh')}
          </Button>
        }
      />
      {invitationsResult.isError ? (
        <ErrorState
          error={invitationsResult.error}
          title={tInvitations('loadError')}
          onRetry={() => void invitationsResult.refetch()}
          isPending={invitationsResult.isFetching}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <InvitationsTable
          data={invitationsResult.data?.items ?? []}
          query={query}
          nextCursor={invitationsResult.data?.nextCursor ?? null}
          isLoading={invitationsResult.isFetching}
          onQueryChange={setQuery}
          onRowClick={(invitation) => setOverlayTarget({ mode: 'view', id: invitation.id })}
          emptyTitle={tInvitations('emptyTitle')}
          emptyDescription={tInvitations('emptyDescription')}
          emptyMessage={tInvitations('emptyDescription')}
        />
      )}
    </PageContainer>
  );
}
