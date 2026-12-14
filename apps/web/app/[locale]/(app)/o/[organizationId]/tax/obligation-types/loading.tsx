'use client';

/**
 * Fallback centré de navigation du catalogue fiscal organisationnel.
 *
 * @returns État de chargement accessible pendant le rendu de la liste.
 */
import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function OrganizationTaxObligationTypesLoading(): ReactElement {
  const t = useTranslations('tax.obligationTypes.page');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
