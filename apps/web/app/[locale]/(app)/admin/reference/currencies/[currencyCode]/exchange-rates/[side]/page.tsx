'use client';

/**
 * Consulte les taux où la devise du parent joue le rôle de devise de base
 * ou de devise de cotation. Chaque vue utilise le filtre correspondant de
 * l’API sans fusionner côté client des pages keyset indépendantes.
 */

import * as React from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { ChartHistogramIcon } from '@hugeicons/core-free-icons';
import { useTranslations } from 'next-intl';
import { notFound } from 'next/navigation';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { ExchangeRatesTable } from '@/features/reference/exchange-rates/table/table';
import type { ExchangeRatesTableQuery } from '@/features/reference/exchange-rates/table/types';
import { useCurrency, useEnabledCurrencies, useExchangeRates } from '@/features/reference/hooks';
import { setOverlayTarget } from '@/lib/constants/routes';

type CurrencyRateSide = 'base' | 'quote';

/** Route d’administration des taux associés à une devise et à un rôle précis. */
export default function CurrencyExchangeRatesPage({
  params,
}: {
  params: Promise<{ currencyCode: string; side: string }>;
}): React.JSX.Element {
  const { currencyCode, side: sideParam } = React.use(params);
  if (!/^[A-Z]{3}$/.test(currencyCode)) notFound();
  if (sideParam !== 'base' && sideParam !== 'quote') notFound();
  const side: CurrencyRateSide = sideParam;

  const t = useTranslations('admin.reference.exchangeRates');
  const tCurrency = useTranslations('admin.reference.currencies.detail');
  const tActions = useTranslations('admin.reference.exchangeRates.actions');
  const currency = useCurrency(currencyCode);
  const currencies = useEnabledCurrencies();
  const [filters, setFilters] = React.useState<ExchangeRatesTableQuery>({ limit: 50 });
  const query: ExchangeRatesTableQuery = {
    ...filters,
    baseCurrency: side === 'base' ? currencyCode : undefined,
    quoteCurrency: side === 'quote' ? currencyCode : undefined,
  };
  const rates = useExchangeRates(query, { placeholderData: keepPreviousData });
  const rows = rates.data?.items ?? [];

  const retry = React.useCallback(() => {
    void Promise.all([currency.refetch(), currencies.refetch(), rates.refetch()]);
  }, [currency, currencies, rates]);

  if (
    (currency.isPending && !currency.data) ||
    (currencies.isPending && !currencies.data) ||
    (rates.isPending && !rates.data)
  ) {
    return <LoadingState variant="centered" label={t('page.loadingRates')} />;
  }

  if (currency.isError || currencies.isError || rates.isError) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={currency.error ?? currencies.error ?? rates.error}
          onRetry={retry}
          isPending={currency.isFetching || currencies.isFetching || rates.isFetching}
          retryLabel={tActions('retry')}
        />
      </PageContainer>
    );
  }

  if (!currency.data || !currencies.data || !rates.data) {
    return <LoadingState variant="centered" label={t('page.loadingRates')} />;
  }

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={currency.data.name}
        eyebrowIcon={ChartHistogramIcon}
        title={tCurrency(side === 'base' ? 'baseExchangeRates' : 'quoteExchangeRates')}
        description={t('page.description')}
        badges={[{ label: currency.data.code }]}
        className="mb-6"
      />
      <ExchangeRatesTable
        data={rows}
        query={query}
        nextCursor={rates.data.nextCursor ?? null}
        isLoading={rates.isFetching}
        currencies={currencies.data}
        showCurrencyFilters={false}
        onQueryChange={(nextQuery) =>
          setFilters({
            ...nextQuery,
            baseCurrency: undefined,
            quoteCurrency: undefined,
          })
        }
        onRowClick={(rate) => setOverlayTarget({ mode: 'view', id: rate.id })}
        actions={{
          onViewDetails: (rate) => setOverlayTarget({ mode: 'view', id: rate.id }),
        }}
        skeletonRows={8}
      />
    </PageContainer>
  );
}
