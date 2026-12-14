'use client';

/**
 * Rôle : présenter un état de chargement identifié pour la liste des langues.
 * Utilisé automatiquement par Next.js pendant le chargement de la route.
 */
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function LocalesLoading() {
  const t = useTranslations('admin.reference.locales');
  return (
    <LoadingState
      variant="centered"
      label={t('detail.loading')}
      description={t('detail.loadingDescription')}
    />
  );
}
