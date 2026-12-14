'use client';

/**
 * Fallback instantané pour le segment de l’administration des jeux de règles.
 *
 * @returns État de chargement accessible et centré dans la page Tax.
 */
import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function TaxRuleSetsLoading(): ReactElement {
  const t = useTranslations('admin.tax.ruleSets.page');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
