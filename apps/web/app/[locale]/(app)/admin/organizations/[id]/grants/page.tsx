'use client';

/**
 * @module admin/organizations/[id]/grants/page
 * @description Page plateforme d’audit des grants d’une organisation.
 *
 * La page orchestre directement les chargements, les états d’erreur, le
 * rafraîchissement, la pagination et l’ouverture du détail. La recherche du
 * membre est traitée par l’API avant la pagination afin de couvrir tous les
 * grants de l’organisation.
 *
 * Dépend de :
 *   - `usePlatformOrganization` pour le nom de l’organisation;
 *   - `usePlatformOrganizationGrants` pour les grants filtrés et paginés;
 *   - `OrganizationGrantsTable` pour l’audit et la recherche du membre;
 *   - les composants de page, de chargement et d’erreur partagés.
 *
 * @param props Paramètres asynchrones contenant l’identifiant de l’organisation.
 * @returns Page complète d’audit des grants, en lecture seule.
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
  usePlatformOrganizationGrants,
} from '@/features/organizations/hooks/use-platform';
import { OrganizationGrantsTable } from '@/features/organizations/grants/table/table';
import type { OrganizationGrantsTableQuery } from '@/features/organizations/grants/table/types';
import { setOverlayTarget } from '@/lib/constants/routes';
import { getErrorMessage } from '@/lib/utils';

/**
 * Affiche l’audit plateforme complet des grants d’une organisation.
 *
 * Les paramètres de route sont une promesse selon le contrat App Router.
 * La recherche sur le nom, l’e-mail ou l’identifiant du membre est déléguée
 * au serveur et reste compatible avec la pagination par curseur.
 *
 * @param props Paramètres asynchrones de route contenant l’identifiant.
 * @returns En-tête personnalisé, états explicites et table d’audit.
 */
export default function OrganizationGrantsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  const { id } = React.use(params);
  const t = useTranslations('admin.organizationAudits');
  const tOrganization = useTranslations('admin.organizationAudits.organizations.detail');
  const tOrganizations = useTranslations('admin.organizations.table');
  const [query, setQuery] = React.useState<OrganizationGrantsTableQuery>({ limit: 50 });
  const organizationResult = usePlatformOrganization(id);
  const grantsResult = usePlatformOrganizationGrants(id, query);

  if (organizationResult.isPending) {
    return (
      <PageContainer as="main" size="wide">
        <LoadingState variant="centered" label={tOrganization('loading')} />
      </PageContainer>
    );
  }

  if (organizationResult.isError || !organizationResult.data) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={organizationResult.error ?? tOrganization('loadError')}
          title={tOrganization('loadError')}
          description={getErrorMessage(organizationResult.error, tOrganization('loadError'))}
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
            {t('grants.title')}
            <span className="text-muted-foreground" aria-hidden>
              ·
            </span>
            <PageHeaderValue>{organizationName}</PageHeaderValue>
          </span>
        }
        description={t('grants.description')}
        className="mb-6"
        actions={
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
            onClick={() => void grantsResult.refetch()}
            disabled={grantsResult.isFetching}
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={grantsResult.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {grantsResult.isFetching
              ? tOrganizations('actions.refreshing')
              : tOrganizations('actions.refresh')}
          </Button>
        }
      />
      {grantsResult.isError ? (
        <ErrorState
          error={grantsResult.error}
          title={t('grants.loadError')}
          description={getErrorMessage(grantsResult.error, t('grants.loadError'))}
          onRetry={() => void grantsResult.refetch()}
          isPending={grantsResult.isFetching}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <OrganizationGrantsTable
          scope="platform"
          data={grantsResult.data?.items ?? []}
          nextCursor={grantsResult.data?.nextCursor ?? null}
          query={query}
          isLoading={grantsResult.isFetching}
          onQueryChange={setQuery}
          actions={{
            onViewDetails: (grant) => setOverlayTarget({ mode: 'view', id: grant.id }),
          }}
          onRowClick={(grant) => setOverlayTarget({ mode: 'view', id: grant.id })}
          className="rounded-xl"
          emptyTitle={t('grants.emptyTitle')}
          emptyDescription={t('grants.emptyDescription')}
          skeletonRows={8}
        />
      )}
    </PageContainer>
  );
}
