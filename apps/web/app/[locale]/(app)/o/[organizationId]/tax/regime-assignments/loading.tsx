'use client';

/**
 * Fallback centré pendant le chargement de l’historique des affectations.
 *
 * @returns État de chargement localisé pour le segment organisationnel.
 */
import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function OrganizationRegimeAssignmentsLoading(): ReactElement {
  const t = useTranslations('tax.regimeAssignments.page');
  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
