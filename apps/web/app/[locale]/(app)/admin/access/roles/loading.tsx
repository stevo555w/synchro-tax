'use client';

/**
 * État de chargement de la liste des rôles Access Control.
 */

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function RolesLoading() {
  const t = useTranslations('admin.accessControl.resources.roles.detail');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
