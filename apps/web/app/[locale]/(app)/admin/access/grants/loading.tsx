'use client';

/**
 * État de chargement de la liste des grants de rôles plateforme.
 */

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function GrantsLoading() {
  const t = useTranslations('admin.accessControl.resources.grants.detail');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
