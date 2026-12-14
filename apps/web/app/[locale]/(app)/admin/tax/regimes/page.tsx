'use client';

/**
 * Page d’administration du catalogue global des régimes fiscaux.
 *
 * Le tableau est rendu directement dans la route et utilise les contrats
 * plateforme, qui exposent aussi les entrées inactives. Les détails et
 * formulaires de création/édition sont gérés par l’overlay Tax partagé.
 */
import { useMemo, useState } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Add01Icon, Flag02Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { PlatformRegimesControllerListQuery } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { LoadingState } from '@/components/layout/loading-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useEnabledCountries } from '@/features/reference/hooks';
import { RegimesTable } from '@/features/tax/regimes/table/table';
import { useTaxRegimes } from '@/features/tax/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';

const INITIAL_QUERY: PlatformRegimesControllerListQuery = { limit: 25 };

/** Présente le catalogue et transmet les actions au registre d’overlay. */
export default function TaxRegimesPage() {
  const t = useTranslations('admin.tax.regimes');
  const [query, setQuery] = useState(INITIAL_QUERY);
  const list = useTaxRegimes(query, { placeholderData: keepPreviousData });
  const countries = useEnabledCountries();
  const records = useMemo(() => list.data?.items ?? [], [list.data?.items]);
  const activeCount = records.filter((regime) => regime.isActive).length;
  const isRefreshing = list.isFetching || countries.isFetching;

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
        badges={[
          { label: t('page.currentPageCount', { count: records.length }) },
          { label: t('page.activeCount', { count: activeCount }) },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2"
              onClick={() => {
                void list.refetch();
                void countries.refetch();
              }}
              disabled={isRefreshing}
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRefreshing ? 'size-4 motion-safe:animate-spin' : 'size-4'}
                aria-hidden
              />
              {t(isRefreshing ? 'actions.refreshing' : 'actions.refresh')}
            </Button>
            <Button
              type="button"
              className="h-10 gap-2"
              onClick={() => setOverlayTarget({ mode: 'create' })}
            >
              <HugeiconsIcon icon={Add01Icon} className="size-4" aria-hidden />
              {t('actions.create')}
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
      {countries.isError && (
        <ErrorState
          error={countries.error}
          onRetry={() => void countries.refetch()}
          isPending={countries.isFetching}
          retryLabel={t('actions.retry')}
          variant="inline"
          className="mb-5 max-w-none"
        />
      )}
      {list.data && (
        <RegimesTable
          data={records}
          query={query}
          nextCursor={list.data.nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          countries={countries.data ?? []}
          actions={{
            onView: (id) => setOverlayTarget({ mode: 'view', id }),
            onEdit: (id) => setOverlayTarget({ mode: 'edit', id }),
          }}
        />
      )}
    </PageContainer>
  );
}
