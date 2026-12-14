'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Fallback de navigation du référentiel des types de produits.
 *
 * @returns Squelette accessible de la liste des types.
 */
export default function Loading() {
  const t = useTranslations('marketplace.loading.productTypes');

  return <LoadingState variant="centered" label={t('label')} description={t('description')} />;
}
