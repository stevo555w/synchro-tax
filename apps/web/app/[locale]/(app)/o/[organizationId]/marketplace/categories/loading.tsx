'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Fallback de navigation pour la liste de catégories Marketplace d'une
 * organisation.
 *
 * @returns Squelette accessible de la grille de catégories organisationnelle.
 */
export default function Loading() {
  const t = useTranslations('marketplace.categories');

  return (
    <LoadingState
      variant="centered"
      label={t('page.loading')}
      description={t('page.loadingDescription')}
    />
  );
}
