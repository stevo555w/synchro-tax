'use client';

/**
 * Page de consultation des administrations et rattachements d'une
 * organisation dans l'annuaire plateforme.
 *
 * @module app/admin/organizations/[id]/authorities/page
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Building03Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { OrganizationAuthoritiesList } from '@/features/organizations/authorities/list';
import { useOrganizationAuthorities } from '@/features/organizations/hooks';
import { usePlatformOrganization } from '@/features/organizations/hooks/use-platform';
import { setOverlayTarget } from '@/lib/constants/routes';
import type { OrganizationAuthoritiesQuery } from '@/features/organizations/authorities/table/types';

/**
 * Charge l'organisation et ses rattachements, puis expose une liste
 * sélectionnable en cartes ou en table.
 *
 * @param props Paramètres asynchrones contenant l'UUID de l'organisation.
 * @returns Page de consultation avec erreurs récupérables et données liées.
 */
export default function OrganizationAuthoritiesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): React.JSX.Element {
  const { id } = React.use(params);
  const t = useTranslations('admin.organizationAudits');
  const authorityT = useTranslations('admin.organizationAudits.authorities');
  const organizationT = useTranslations('admin.organizationAudits.organizations.detail');
  const organizationTableT = useTranslations('admin.organizations.table');
  const organization = usePlatformOrganization(id);
  const [query, setQuery] = React.useState<OrganizationAuthoritiesQuery>({ limit: 50 });
  const [searchValue, setSearchValue] = React.useState('');
  const [pageIndex, setPageIndex] = React.useState(0);
  const [cursorHistory, setCursorHistory] = React.useState<Array<string | undefined>>([undefined]);
  const authorities = useOrganizationAuthorities(id, query, {
    placeholderData: keepPreviousData,
  });
  const response = authorities.data as
    (typeof authorities.data & { nextCursor?: string | null }) | undefined;
  const nextCursor = response?.nextCursor ?? null;
  const searchTimeout = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(
    () => () => {
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
    },
    [],
  );

  const updateQuery = React.useCallback((patch: Partial<OrganizationAuthoritiesQuery>) => {
    setQuery((current) => ({ ...current, ...patch, cursor: undefined }));
    setPageIndex(0);
    setCursorHistory([undefined]);
  }, []);

  const handleSearchChange = React.useCallback(
    (value: string) => {
      setSearchValue(value);
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
      searchTimeout.current = setTimeout(() => {
        updateQuery({ q: value.trim() || undefined });
      }, 350);
    },
    [updateQuery],
  );

  const handlePageChange = React.useCallback(
    (targetPageIndex: number) => {
      if (
        targetPageIndex < 0 ||
        targetPageIndex > pageIndex + 1 ||
        (targetPageIndex > pageIndex && !nextCursor)
      ) {
        return;
      }
      const cursor =
        targetPageIndex > pageIndex ? (nextCursor ?? undefined) : cursorHistory[targetPageIndex];
      if (targetPageIndex > pageIndex && cursor) {
        setCursorHistory((current) => {
          const next = [...current];
          next[targetPageIndex] = cursor;
          return next;
        });
      }
      setPageIndex(targetPageIndex);
      setQuery((current) => ({ ...current, cursor }));
    },
    [cursorHistory, nextCursor, pageIndex],
  );

  if (organization.isPending) {
    return (
      <PageContainer as="main" size="wide">
        <LoadingState variant="centered" label={organizationT('loading')} />
      </PageContainer>
    );
  }
  if (organization.isError || !organization.data) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={organization.error ?? organizationT('loadError')}
          title={organizationT('loadError')}
          onRetry={() => void organization.refetch()}
          isPending={organization.isFetching}
        />
      </PageContainer>
    );
  }

  const organizationName = organization.data.tradeName || organization.data.legalName;

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={Building03Icon}
        title={authorityT('title')}
        description={authorityT('description')}
        badges={[
          { label: organizationName },
          ...(authorities.data
            ? [{ label: authorityT('pageCount', { count: authorities.data.items.length }) }]
            : []),
        ]}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void authorities.refetch()}
            disabled={authorities.isFetching}
            className="h-10 w-full gap-2 rounded-lg sm:w-auto"
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={authorities.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {authorities.isFetching
              ? organizationTableT('actions.refreshing')
              : organizationTableT('actions.refresh')}
          </Button>
        }
      />
      {authorities.isError ? (
        <ErrorState
          error={authorities.error}
          title={authorityT('loadError')}
          onRetry={() => void authorities.refetch()}
          isPending={authorities.isFetching}
          variant="inline"
          className="mb-5 max-w-none"
        />
      ) : (
        <OrganizationAuthoritiesList
          data={authorities.data?.items ?? []}
          isLoading={authorities.isPending}
          query={query}
          nextCursor={nextCursor}
          pageIndex={pageIndex}
          onPageChange={handlePageChange}
          onPageSizeChange={(limit) => updateQuery({ limit })}
          onQueryChange={updateQuery}
          searchValue={searchValue}
          onSearchChange={handleSearchChange}
          onRowClick={(authority) =>
            setOverlayTarget({
              mode: 'foreign-view',
              resource: 'organizations.authorities',
              id: authority.id,
              parentId: id,
            })
          }
        />
      )}
    </PageContainer>
  );
}
