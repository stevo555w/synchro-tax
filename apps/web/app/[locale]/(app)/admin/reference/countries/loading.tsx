'use client';

/**
 * Rôle : afficher l’état de chargement initial de la liste des pays.
 *
 * Le texte décrit la ressource concernée au lieu d’utiliser un indicateur
 * générique, afin que la navigation et la lecture de la page restent claires.
 * Utilisé automatiquement par Next.js pendant le chargement de la route pays.
 */
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function CountriesLoading() {
  const t = useTranslations('admin.reference.countries');

  return (
    <LoadingState
      variant="centered"
      label={t('detail.loadingName')}
      description={t('detail.loadingCountryDescription')}
    />
  );
}
