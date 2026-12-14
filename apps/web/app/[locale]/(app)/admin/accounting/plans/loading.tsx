/**
 * Fallback de navigation des plans comptables de la plateforme.
 *
 * Le layout de l'espace Accounting reste monté pendant la résolution de la
 * liste; ce composant fournit uniquement le contexte de chargement localisé.
 */
'use client';

import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Affiche le chargement de la liste des plans comptables système.
 *
 * @returns Fallback centré localisé au contexte des plans comptables.
 */
export default function AccountPlansLoading(): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('page.loading')}
      description={t('page.loadingDescription')}
    />
  );
}
