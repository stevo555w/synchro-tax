'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/** Chargement des taux correspondant à la devise parente. */
export default function CurrencyExchangeRatesLoading() {
  const t = useTranslations('admin.reference.exchangeRates.page');

  return (
    <LoadingState variant="centered" label={t('loadingRates')} description={t('description')} />
  );
}
