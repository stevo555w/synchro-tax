'use client';

/**
 * Fallback centré pendant le chargement du catalogue de régimes applicable.
 *
 * @returns État de chargement localisé pour le segment organisationnel.
 */
import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function OrganizationTaxRegimesLoading(): ReactElement {
  const t = useTranslations('tax.regimes.page');
  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
