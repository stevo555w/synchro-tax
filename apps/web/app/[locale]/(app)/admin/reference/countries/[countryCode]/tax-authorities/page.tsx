'use client';

/**
 * Liste les administrations fiscales rattachées au pays de la route.
 * La recherche et la pagination utilisent les filtres de lecture existants;
 * le code pays reste imposé même lorsque les facettes de la table changent.
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Building03Icon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';
import { notFound } from 'next/navigation';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import {
  TaxAuthoritiesList,
  TaxAuthoritiesViewToggle,
  type TaxAuthoritiesView,
} from '@/features/reference/tax-authorities/list';
import type { TaxAuthoritiesTableQuery } from '@/features/reference/tax-authorities/table/types';
import { useCountry, useTaxAuthorities } from '@/features/reference/hooks';
import { useRouter } from '@/i18n/navigation';
import { adminPaths, setOverlayTarget } from '@/lib/constants/routes';

/** Route d’administration des administrations d’un pays. */
export default function CountryTaxAuthoritiesPage({
  params,
}: {
  params: Promise<{ countryCode: string }>;
}): React.JSX.Element {
  const { countryCode } = React.use(params);
  if (!/^[A-Z]{2}$/.test(countryCode)) notFound();

  const t = useTranslations('navigation.sidebar.referenceResources.taxAuthorities');
  const tPage = useTranslations('admin.reference.taxAuthorities.page');
  const tActions = useTranslations('admin.reference.taxAuthorities.actions');
  const router = useRouter();
  const country = useCountry(countryCode);
  const [filters, setFilters] = React.useState<TaxAuthoritiesTableQuery>({ limit: 50 });
  const [view, setView] = React.useState<TaxAuthoritiesView>('cards');
  const [searchValue, setSearchValue] = React.useState(filters.q ?? '');
  const query: TaxAuthoritiesTableQuery = { ...filters, countryCode };
  const list = useTaxAuthorities(query, { placeholderData: keepPreviousData });
  const rows = list.data?.items ?? [];

  const retry = React.useCallback(() => {
    void Promise.all([country.refetch(), list.refetch()]);
  }, [country, list]);
  const handleViewChange = React.useCallback(
    (nextView: TaxAuthoritiesView) => {
      setView(nextView);
      setFilters((current) => ({
        ...current,
        q: searchValue.trim() || undefined,
        cursor: undefined,
      }));
    },
    [searchValue],
  );

  if (country.isPending && !country.data) {
    return <LoadingState variant="centered" label={tPage('loading')} />;
  }

  if (country.isError || list.isError) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={country.error ?? list.error}
          onRetry={retry}
          isPending={country.isFetching || list.isFetching}
          retryLabel={tActions('retry')}
        />
      </PageContainer>
    );
  }

  if (!country.data || (list.isPending && !list.data)) {
    return <LoadingState variant="centered" label={tPage('loading')} />;
  }

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={country.data.nameFr}
        eyebrowIcon={Building03Icon}
        title={t('title')}
        description={t('description')}
        badges={[{ label: country.data.code }]}
        className="mb-6"
        actions={<TaxAuthoritiesViewToggle view={view} onChange={handleViewChange} />}
      />
      <TaxAuthoritiesList
        data={rows}
        query={query}
        view={view}
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        nextCursor={list.data?.nextCursor ?? null}
        isLoading={list.isFetching}
        showCountryFilter={false}
        onQueryChange={(nextQuery) => setFilters({ ...nextQuery, countryCode })}
        onRowClick={(authority) => setOverlayTarget({ mode: 'view', id: authority.id })}
        actions={{
          onViewDetails: (authority) => setOverlayTarget({ mode: 'view', id: authority.id }),
          onViewCentres: (authority) =>
            router.push(adminPaths.referenceTaxCentresForAuthority(authority.id)),
        }}
        skeletonRows={8}
      />
    </PageContainer>
  );
}
