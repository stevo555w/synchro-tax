'use client';

/**
 * État de chargement de la liste des permissions Access Control.
 */

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function PermissionsLoading() {
  const t = useTranslations('admin.accessControl.resources.permissions.detail');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
