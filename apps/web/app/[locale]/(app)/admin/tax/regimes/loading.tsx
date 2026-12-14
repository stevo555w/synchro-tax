'use client';

/**
 * Fallback instantané de la page plateforme des régimes fiscaux.
 *
 * @returns État de chargement accessible et centré dans le segment Tax.
 */
import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function TaxRegimesLoading(): ReactElement {
  const t = useTranslations('admin.tax.regimes.page');
  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
