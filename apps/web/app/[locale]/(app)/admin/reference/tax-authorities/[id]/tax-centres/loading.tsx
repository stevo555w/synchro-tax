'use client';

/**
 * Rôle : indiquer le chargement des centres d’une administration fiscale.
 * Utilisé automatiquement par Next.js pour la route imbriquée des centres.
 */
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function TaxCentresLoading() {
  const t = useTranslations('admin.reference.taxCentres');
  return (
    <LoadingState
      variant="centered"
      label={t('detail.loading')}
      description={t('detail.loadingDescription')}
    />
  );
}
