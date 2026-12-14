'use client';

/**
 * État de chargement des permissions d’un rôle.
 */

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function RolePermissionsLoading() {
  const t = useTranslations('admin.accessControl.rolePermissions');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
