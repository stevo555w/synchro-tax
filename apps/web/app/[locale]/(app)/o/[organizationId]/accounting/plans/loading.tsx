/**
 * État de navigation pour la page des plans comptables d'une organisation.
 */
'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Affiche le chargement du catalogue comptable accessible au tenant.
 *
 * @returns Un état de chargement localisé et centré.
 */
export default function OrganizationAccountPlansLoading(): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('page.organizationLoading')}
      description={t('page.organizationLoadingDescription')}
    />
  );
}
