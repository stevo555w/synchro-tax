'use client';

/**
 * @module admin/organizations/[id]/memberships/page
 * @description Page plateforme d’audit des adhésions d’une organisation.
 *
 * Cette page possède directement la query, le rafraîchissement, les états
 * d’erreur et les actions de navigation de `MembershipsTable`. L’affichage
 * reste en lecture seule dans le contexte plateforme.
 *
 * Dépend de :
 *   - `usePlatformOrganization` pour le nom de l’organisation;
 *   - `usePlatformOrganizationMemberships` pour la liste paginée;
 *   - `MembershipsTable` pour les colonnes, filtres et curseurs;
 *   - les composants de page, de chargement et d’erreur partagés.
 *
 * @param props Paramètres asynchrones contenant l’identifiant de l’organisation.
 * @returns Page d’audit avec l’en-tête et la table paginée des adhésions.
 */

import * as React from 'react';
import { RefreshIcon, UserMultiple02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import {
  usePlatformOrganization,
  usePlatformOrganizationMemberships,
} from '@/features/organizations/hooks/use-platform';
import { adminPaths, overlayPath, setOverlayTarget } from '@/lib/constants/routes';

import { MembershipsTable } from '@/features/organizations/memberships/table/table';
import type {
  MembershipRow,
  MembershipsTableQuery,
} from '@/features/organizations/memberships/table/types';

/**
 * Affiche l’audit des adhésions d’une organisation dans l’administration.
 *
 * Les paramètres de route sont une promesse conformément au contrat App
 * Router courant. La page conserve les filtres et la pagination côté client,
 * et transmet les données ainsi que les actions d’audit à la table partagée.
 *
 * @param props Paramètres asynchrones de route contenant l’identifiant.
 * @returns En-tête d’organisation et table d’adhésions en lecture seule.
 */
export default function OrganizationMembershipsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  const { id } = React.use(params);
  const t = useTranslations('admin.organizationAudits');
  const tOrganization = useTranslations('admin.organizationAudits.organizations.detail');
  const tOrganizations = useTranslations('admin.organizations.table');
  const [query, setQuery] = React.useState<MembershipsTableQuery>({ limit: 50 });
  const organizationResult = usePlatformOrganization(id);
  const membershipsResult = usePlatformOrganizationMemberships(id, query);

  if (organizationResult.isPending) {
    return (
      <PageContainer as="main" size="wide">
        <LoadingState
          variant="centered"
          label={t('memberships.loading')}
          description={t('memberships.loadingDescription')}
        />
      </PageContainer>
    );
  }

  if (organizationResult.isError || !organizationResult.data) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={organizationResult.error ?? tOrganization('loadError')}
          title={tOrganization('loadError')}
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
        eyebrowIcon={UserMultiple02Icon}
        title={
          <span className="inline-flex flex-wrap items-baseline gap-2">
            {t('memberships.title')}
            <span className="text-muted-foreground" aria-hidden>
              ·
            </span>
            <PageHeaderValue>{organizationName}</PageHeaderValue>
          </span>
        }
        description={t('memberships.description')}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void membershipsResult.refetch()}
            disabled={membershipsResult.isFetching}
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={membershipsResult.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {membershipsResult.isFetching
              ? tOrganizations('actions.refreshing')
              : tOrganizations('actions.refresh')}
          </Button>
        }
      />
      {membershipsResult.isError ? (
        <ErrorState
          error={membershipsResult.error}
          title={t('memberships.loadError')}
          onRetry={() => void membershipsResult.refetch()}
          isPending={membershipsResult.isFetching}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <MembershipsTable
          variant="simple"
          data={membershipsResult.data?.items ?? []}
          query={query}
          nextCursor={membershipsResult.data?.nextCursor ?? null}
          isLoading={membershipsResult.isFetching}
          onQueryChange={setQuery}
          searchable
          columnConfig={{}}
          hiddenColumns={[]}
          actions={{
            onViewUser: (membership: MembershipRow) =>
              setOverlayTarget({
                mode: 'foreign-view',
                resource: 'auth.users',
                id: membership.userId,
              }),
            onViewOrganization: (membership: MembershipRow) =>
              setOverlayTarget({
                mode: 'foreign-view',
                resource: 'organizations.organizations',
                id: membership.organizationId,
              }),
            getUserHref: (userId) => overlayPath(adminPaths.users, { mode: 'view', id: userId }),
            getOrganizationHref: (organizationId) =>
              overlayPath(adminPaths.organizations, {
                mode: 'view',
                id: organizationId,
              }),
          }}
          onRowClick={(membership) => setOverlayTarget({ mode: 'view', id: membership.id })}
          className="w-full"
          emptyTitle={t('memberships.emptyTitle')}
          emptyDescription={t('memberships.emptyDescription')}
          emptyMessage={t('memberships.emptyDescription')}
          skeletonRows={8}
        />
      )}
    </PageContainer>
  );
}
