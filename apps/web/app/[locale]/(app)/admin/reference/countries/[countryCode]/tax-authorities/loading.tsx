'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/** Chargement de la liste d’administrations fiscales d’un pays. */
export default function CountryTaxAuthoritiesLoading() {
  const t = useTranslations('admin.reference.taxAuthorities.page');

  return <LoadingState variant="centered" label={t('loading')} description={t('description')} />;
}
