'use client';

/**
 * Page d’audit des exercices fiscaux d’une organisation.
 *
 * La page possède directement les queries, les états d’erreur et les actions
 * de navigation; `FiscalYearsTable` gère les colonnes, filtres et curseurs.
 */

import * as React from 'react';
import { Calendar03Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import {
  usePlatformOrganization,
  usePlatformOrganizationFiscalYears,
} from '@/features/organizations/hooks/use-platform';
import { useRouter } from '@/i18n/navigation';
import { adminPaths, overlayPath, setOverlayTarget } from '@/lib/constants/routes';
import { FiscalYearsTable } from '@/features/organizations/fiscal-years/table/table';
import type { FiscalYearsTableQuery } from '@/features/organizations/fiscal-years/table/types';

export default function OrganizationFiscalYearsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  const { id } = React.use(params);
  const t = useTranslations('admin.organizationAudits');
  const tOrganizations = useTranslations('admin.organizationAudits.organizations.detail');
  const tFiscalYears = useTranslations('admin.organizationAudits.fiscalYears');
  const tOrganizationsTable = useTranslations('admin.organizations.table');
  const router = useRouter();
  const [query, setQuery] = React.useState<FiscalYearsTableQuery>({ limit: 50 });
  const organizationResult = usePlatformOrganization(id);
  const fiscalYearsResult = usePlatformOrganizationFiscalYears(id, query);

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
        eyebrowIcon={Calendar03Icon}
        title={
          <span className="inline-flex flex-wrap items-baseline gap-2">
            {t('fiscalYears.title')}
            <span className="text-muted-foreground" aria-hidden>
              ·
            </span>
            <PageHeaderValue>{organizationName}</PageHeaderValue>
          </span>
        }
        description={t('fiscalYears.description')}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void fiscalYearsResult.refetch()}
            disabled={fiscalYearsResult.isFetching}
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={fiscalYearsResult.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {fiscalYearsResult.isFetching
              ? tOrganizationsTable('actions.refreshing')
              : tOrganizationsTable('actions.refresh')}
          </Button>
        }
      />
      {fiscalYearsResult.isError ? (
        <ErrorState
          error={fiscalYearsResult.error}
          title={tFiscalYears('loadError')}
          onRetry={() => void fiscalYearsResult.refetch()}
          isPending={fiscalYearsResult.isFetching}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <FiscalYearsTable
          variant="simple"
          searchable
          data={fiscalYearsResult.data?.items ?? []}
          query={query}
          nextCursor={fiscalYearsResult.data?.nextCursor ?? null}
          isLoading={fiscalYearsResult.isFetching}
          onQueryChange={setQuery}
          columnConfig={{ showOrganization: false }}
          actions={{
            onViewOrganization: (fiscalYear) =>
              router.push(
                overlayPath(adminPaths.organizations, {
                  mode: 'view',
                  id: fiscalYear.organizationId,
                }),
              ),
            getOrganizationHref: (organizationId) =>
              overlayPath(adminPaths.organizations, { mode: 'view', id: organizationId }),
          }}
          onRowClick={(fiscalYear) => setOverlayTarget({ mode: 'view', id: fiscalYear.id })}
          className="w-full"
          emptyTitle={tFiscalYears('emptyTitle')}
          emptyDescription={tFiscalYears('emptyDescription')}
          emptyMessage={tFiscalYears('emptyDescription')}
          skeletonRows={8}
        />
      )}
    </PageContainer>
  );
}
