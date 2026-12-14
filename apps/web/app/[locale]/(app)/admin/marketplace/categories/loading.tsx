'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Fallback de navigation du référentiel global de catégories.
 *
 * @returns Squelette accessible de la grille de catégories.
 */
export default function Loading() {
  const t = useTranslations('marketplace.categories.page');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
