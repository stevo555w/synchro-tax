'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Fallback de navigation du référentiel des attributs Marketplace.
 *
 * @returns Squelette accessible de la liste d'attributs.
 */
export default function Loading() {
  const t = useTranslations('marketplace.loading.attributes');

  return <LoadingState variant="centered" label={t('label')} description={t('description')} />;
}
