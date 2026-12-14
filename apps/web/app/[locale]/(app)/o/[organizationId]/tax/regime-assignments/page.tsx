'use client';

/**
 * Historique paginé des affectations de régime déclarées par l’organisation.
 *
 * La permission de lecture est portée par le layout fiscal. La création
 * reste présentée uniquement aux utilisateurs ayant `organization.update`;
 * l’API vérifie à nouveau ce droit et l’absence de chevauchement.
 */
import { useMemo, useState } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, Calendar03Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import type { RegimeAssignmentsControllerListQuery } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PermissionGate } from '@/components/common/permission-gate';
import { LoadingState } from '@/components/layout/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useAuth } from '@/providers/auth-provider';
import { RegimeAssignmentsTable } from '@/features/tax/regime-assignments/table/table';
import { useTaxRegimeAssignments } from '@/features/tax/hooks';
import { useRouter } from '@/i18n/navigation';
import { PERMISSION } from '@/lib/constants/permissions';
import { orgPaths } from '@/lib/constants/routes';

const INITIAL_QUERY: RegimeAssignmentsControllerListQuery = { limit: 25 };

/** Charge l’historique et transmet le cache tenant à la table de présentation. */
export default function OrganizationRegimeAssignmentsPage() {
  const { organizationId } = useParams<{ organizationId: string }>();
  const t = useTranslations('tax.regimeAssignments');
  const router = useRouter();
  const { session } = useAuth();
  const [query, setQuery] = useState(INITIAL_QUERY);
  const list = useTaxRegimeAssignments(organizationId, query, {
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
        eyebrowIcon={Calendar03Icon}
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
            <PermissionGate
              session={session}
              permission={PERMISSION.ORGANIZATION_UPDATE}
              fallback={null}
            >
              <Button
                type="button"
                className="h-10 gap-2"
                onClick={() => router.push(orgPaths(organizationId).taxRegimeAssignmentNew)}
              >
                <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
                {t('actions.declare')}
              </Button>
            </PermissionGate>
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
        <RegimeAssignmentsTable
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
