/**
 * Fallback instantané des routes de l'espace Accounting plateforme.
 *
 * Next.js place ce composant dans une frontière Suspense au niveau du segment;
 * le layout partagé et le panneau de navigation restent donc interactifs
 * pendant la résolution du contenu demandé.
 */
'use client';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Affiche le contexte global Accounting sans dépendre d'un namespace absent.
 *
 * @returns Fallback centré indiquant le chargement de l'espace Accounting.
 */
export default function AccountingLoading(): React.JSX.Element {
  const t = useTranslations('navigation.sidebar');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('accountingLoading')}
      description={t('accountingLoadingDescription')}
    />
  );
}
