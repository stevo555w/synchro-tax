'use client';

/**
 * Fallback instantané de la liste des comptes de référence du grand livre.
 *
 * Next.js l'affiche pendant la résolution du segment; le layout Accounting
 * conserve son panneau latéral et son contexte d'administration.
 */
import * as React from 'react';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Affiche le chargement localisé de la liste globale des comptes.
 *
 * @returns Fallback centré avec le libellé et la description de la ressource.
 */
export default function LedgerAccountsLoading(): React.JSX.Element {
  const t = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('page.loading')}
      description={t('page.loadingDescription')}
    />
  );
}
