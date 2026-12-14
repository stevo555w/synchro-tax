'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Fallback du tableau de bord Marketplace d'administration.
 *
 * @returns Squelette localisé de la page d'accueil Marketplace.
 */
export default function Loading() {
  const t = useTranslations('marketplace.loading.admin');

  return <LoadingState variant="centered" label={t('label')} description={t('description')} />;
}
