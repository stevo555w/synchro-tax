'use client';

/**
 * Fallback de navigation du catalogue plateforme des types d’obligations.
 *
 * Le fichier spécial `loading.tsx` doit exporter un composant React valide;
 * Next.js l’utilise comme fallback Suspense pendant le chargement du segment.
 *
 * @returns État de chargement accessible, centré dans la page Tax.
 */
import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function TaxObligationTypesLoading(): ReactElement {
  const t = useTranslations('admin.tax.obligationTypes.page');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
