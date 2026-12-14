'use client';

/**
 * Platform administration page for organizations with a public marketplace.
 * The table owns remote search and facets; the card view shares the same
 * cursor-based platform API and opens details in the Marketplace overlay.
 */

import { useState } from 'react';
import {
  ArrowLeft01Icon,
  ArrowRight01Icon,
  Cancel01Icon,
  Image01Icon,
  Menu01Icon,
  RefreshIcon,
  Search01Icon,
  Store01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { keepPreviousData } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';

import type {
  CountryResponse,
  PlatformOrganizationsControllerListQuery,
} from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';

import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { Skeleton } from '@/components/common/skeleton';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useDebounce } from '@/hooks/use-debounce';
import { useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { PublishedMarketplaceCard } from '@/features/marketplace/components/card';
import { PublishedMarketplacesTable } from '@/features/marketplace/components/table/table';
import type { PublishedMarketplaceRow } from '@/features/marketplace/components/table/types';
import { useEnabledCountries } from '@/features/reference/hooks';
import { usePlatformOrganizations } from '@/features/organizations/hooks/use-platform';
import { adminPaths, overlayPath, publicPaths } from '@/lib/constants/routes';

type MarketplaceView = 'cards' | 'table';

const INITIAL_QUERY: PlatformOrganizationsControllerListQuery = {
  isPublished: 'true',
  limit: 25,
};

/** Lists and curates organizations whose marketplace is publicly published. */
export function PublishedMarketplacesList() {
  const navT = useTranslations('navigation.sidebar');
  const tableT = useTranslations('admin.organizations.table');
  const categoryT = useTranslations('marketplace.categories');
  const tablesT = useTranslations('tables');
  const router = useRouter();
  const locale = useLocale() as Locale;
  const countriesQuery = useEnabledCountries();

  const [query, setQuery] = useState<PlatformOrganizationsControllerListQuery>(INITIAL_QUERY);
  const [view, setView] = useState<MarketplaceView>('cards');
  const [cardsSearch, setCardsSearch] = useState('');
  const debouncedCardsSearch = useDebounce(cardsSearch, 350);
  const [cardCursors, setCardCursors] = useState<Array<string | undefined>>([undefined]);

  const listQuery =
    view === 'cards' ? { ...query, q: debouncedCardsSearch.trim() || undefined } : query;
  const list = usePlatformOrganizations(listQuery, { placeholderData: keepPreviousData });
  const data = list.data?.items ?? [];
  const countries: CountryResponse[] = countriesQuery.data ?? [];
  const nextCursor = list.data?.nextCursor;
  const cardPageIndex = cardCursors.length - 1;
  const isRefreshing = list.isFetching;

  const detailHref = (id: string) =>
    overlayPath(adminPaths.adminMarketplacePublished, { mode: 'view', id });
  const formHref = (id: string, formView: 'feature' | 'unpublish') =>
    overlayPath(adminPaths.adminMarketplacePublished, { mode: 'edit', id, formView });

  const changeView = (nextView: MarketplaceView) => {
    if (nextView === 'cards') {
      setCardsSearch(query.q ?? '');
    } else {
      setQuery((current) => ({
        ...current,
        q: cardsSearch.trim() || undefined,
        cursor: undefined,
        isPublished: 'true',
      }));
    }
    setCardCursors([undefined]);
    if (nextView === 'cards') {
      setQuery((current) => ({ ...current, cursor: undefined, isPublished: 'true' }));
    }
    setView(nextView);
  };

  const changeCardPage = (direction: 'previous' | 'next') => {
    if (direction === 'next') {
      if (!nextCursor) return;
      setCardCursors((current) => [...current, nextCursor]);
      setQuery((current) => ({ ...current, cursor: nextCursor, isPublished: 'true' }));
      return;
    }

    if (cardPageIndex <= 0) return;
    const previousCursors = cardCursors.slice(0, -1);
    setCardCursors(previousCursors);
    setQuery((current) => ({
      ...current,
      cursor: previousCursors[previousCursors.length - 1],
      isPublished: 'true',
    }));
  };

  const rowActions = {
    onViewDetails: (organization: PublishedMarketplaceRow) =>
      router.push(detailHref(organization.id)),
    onUpdateFeature: (organization: PublishedMarketplaceRow) => {
      router.push(formHref(organization.id, 'feature'));
    },
    onForceUnpublish: (organization: PublishedMarketplaceRow) =>
      router.push(formHref(organization.id, 'unpublish')),
    onViewPublicPage: (organization: PublishedMarketplaceRow) => {
      if (organization.slug) {
        window.open(publicPaths.marketplaceOrg(organization.slug), '_blank', 'noopener,noreferrer');
      }
    },
  };

  return (
    <PageContainer size="wide">
      <PageHeader
        eyebrow={navT('marketplace')}
        eyebrowIcon={Store01Icon}
        title={navT('adminMarketplacePublished')}
        description={navT('adminMarketplacePublishedDescription')}
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-10 gap-2"
              onClick={() => void list.refetch()}
              disabled={isRefreshing}
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={isRefreshing ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden
              />
              {tableT(isRefreshing ? 'actions.refreshing' : 'actions.refresh')}
            </Button>
            <div
              className="border-border flex items-center rounded-lg border"
              role="group"
              aria-label={categoryT('actions.viewMode')}
            >
              <Button
                type="button"
                variant={view === 'cards' ? 'secondary' : 'ghost'}
                className="h-9 min-w-10 px-2"
                aria-pressed={view === 'cards'}
                aria-label={categoryT('actions.cardsView')}
                onClick={() => changeView('cards')}
              >
                <HugeiconsIcon icon={Image01Icon} className="size-4" aria-hidden />
              </Button>
              <Button
                type="button"
                variant={view === 'table' ? 'secondary' : 'ghost'}
                className="h-9 min-w-10 px-2"
                aria-pressed={view === 'table'}
                aria-label={categoryT('actions.tableView')}
                onClick={() => changeView('table')}
              >
                <HugeiconsIcon icon={Menu01Icon} className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        }
      />

      {list.isError ? (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={tableT('actions.retry')}
          variant="inline"
        />
      ) : view === 'table' ? (
        <PublishedMarketplacesTable
          data={data}
          query={query}
          nextCursor={nextCursor}
          isLoading={list.isPending}
          onQueryChange={(nextQuery) => setQuery({ ...nextQuery, isPublished: 'true' })}
          actions={rowActions}
          onRowClick={(organization) => router.push(detailHref(organization.id))}
          emptyTitle={tableT('emptyTitle')}
          emptyDescription={tableT('emptyDescription')}
        />
      ) : (
        <>
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full min-w-0 flex-1 sm:max-w-lg">
              <HugeiconsIcon
                icon={Search01Icon}
                className="text-muted-foreground absolute left-1 top-1/2 size-4 -translate-y-1/2"
                aria-hidden
              />
              <Input
                value={cardsSearch}
                onChange={(event) => {
                  setCardsSearch(event.target.value);
                  setCardCursors([undefined]);
                  setQuery((current) =>
                    current.cursor === undefined ? current : { ...current, cursor: undefined },
                  );
                }}
                placeholder={tableT('searchPlaceholder')}
                aria-label={tableT('searchPlaceholder')}
                className="border-input focus-visible:border-primary h-10 w-full rounded-none border-x-0 border-b border-t-0 bg-transparent pl-8 pr-9 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
              />
              {cardsSearch && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={tablesT('clearSearch')}
                  className="absolute right-0 top-1 h-8 w-8 rounded-full"
                  onClick={() => setCardsSearch('')}
                >
                  <HugeiconsIcon icon={Cancel01Icon} className="size-4" aria-hidden />
                </Button>
              )}
            </div>
            {!list.isPending && (
              <p className="text-muted-foreground text-sm">
                {tableT('page.currentPageCount', { count: data.length })}
              </p>
            )}
          </div>

          {list.isPending ? (
            <PublishedMarketplaceCardsSkeleton />
          ) : data.length === 0 ? (
            <EmptyState
              icon={Store01Icon}
              title={tableT('emptyTitle')}
              description={tableT('emptyDescription')}
            />
          ) : (
            <>
              <div className="grid min-w-0 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {data.map((organization) => (
                  <PublishedMarketplaceCard
                    key={organization.id}
                    organization={organization}
                    href={detailHref(organization.id)}
                    countries={countries}
                    locale={locale}
                  />
                ))}
              </div>
              <div className="mt-6 flex items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 shrink-0"
                  disabled={cardPageIndex === 0 || list.isFetching}
                  onClick={() => changeCardPage('previous')}
                  aria-label={tablesT('previousPage')}
                  title={tablesT('previousPage')}
                >
                  <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
                  <span className="sr-only">{tablesT('previousPage')}</span>
                </Button>
                <span className="text-muted-foreground text-sm">
                  {tableT('pagination.page', { current: cardPageIndex + 1 })}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 shrink-0"
                  disabled={!nextCursor || list.isFetching}
                  onClick={() => changeCardPage('next')}
                  aria-label={tablesT('nextPage')}
                  title={tablesT('nextPage')}
                >
                  <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden />
                  <span className="sr-only">{tablesT('nextPage')}</span>
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </PageContainer>
  );
}

/** Initial card layout while the first platform page is loading. */
function PublishedMarketplaceCardsSkeleton() {
  return (
    <div className="grid min-w-0 gap-5 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="overflow-hidden rounded-sm border">
          <Skeleton className="aspect-2/1 w-full rounded-none" />
          <div className="space-y-3 p-4">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
