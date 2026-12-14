'use client';

/**
 * Catalogue de lecture des régimes actifs proposés au tenant courant.
 *
 * L’API limite les résultats au pays de l’organisation active; aucun pays ni
 * identifiant de tenant n’est ajouté aux paramètres HTTP.
 */
import { useMemo, useState } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { ArrowRight01Icon, Flag02Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import type { RegimesControllerListQuery } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { OrganizationRegimesTable } from '@/features/tax/regimes/organization-regimes-table';
import { useOrganizationTaxRegimes } from '@/features/tax/hooks';
import { useRouter } from '@/i18n/navigation';
import { orgPaths } from '@/lib/constants/routes';

const INITIAL_QUERY: RegimesControllerListQuery = { limit: 25 };

/** Charge et affiche le catalogue applicable depuis le contexte de session. */
export default function OrganizationTaxRegimesPage() {
  const { organizationId } = useParams<{ organizationId: string }>();
  const t = useTranslations('tax.regimes');
  const router = useRouter();
  const [query, setQuery] = useState(INITIAL_QUERY);
  const list = useOrganizationTaxRegimes(organizationId, query, {
    placeholderData: keepPreviousData,
  });
  const records = useMemo(() => list.data?.items ?? [], [list.data?.items]);

  if (list.isPending && !list.data) {
    return (
      <PageContainer as="main" size="wide" className="flex min-h-full flex-col">
        <LoadingState
          variant="centered"
          label={t('page.loading')}
          description={t('page.loadingDescription')}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        title={t('page.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={Flag02Icon}
        description={t('page.description')}
        badges={[{ label: t('page.currentPageCount', { count: records.length }) }]}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2"
              onClick={() => void list.refetch()}
              disabled={list.isFetching}
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={list.isFetching ? 'size-4 motion-safe:animate-spin' : 'size-4'}
                aria-hidden
              />
              {t(list.isFetching ? 'actions.refreshing' : 'actions.refresh')}
            </Button>
            <Button
              type="button"
              className="h-10 gap-2"
              onClick={() => router.push(orgPaths(organizationId).taxRegimeAssignments)}
            >
              {t('actions.viewAssignments')}
              <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
            </Button>
          </div>
        }
      />

      {list.isError && (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {list.data && (
        <OrganizationRegimesTable
          organizationId={organizationId}
          data={records}
          query={query}
          nextCursor={list.data.nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
        />
      )}
    </PageContainer>
  );
}
