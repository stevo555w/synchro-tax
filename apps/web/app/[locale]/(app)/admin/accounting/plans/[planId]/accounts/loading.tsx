'use client';

/**
 * Fallback de navigation pour les comptes d'un plan comptable système.
 *
 * La route est imbriquée sous `plans/[planId]`; son chargement ne doit pas
 * masquer le contexte Accounting partagé ni convertir l'identifiant du plan
 * en libellé visible.
 */
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

/**
 * Présente le chargement localisé des comptes du plan sélectionné.
 *
 * @returns Fallback centré au contexte des comptes du grand livre.
 */
export default function PlanLedgerAccountsLoading(): React.JSX.Element {
  const t = useTranslations('navigation.sidebar.referenceResources.ledgerAccounts');

  return (
    <LoadingState
      variant="centered"
      className="min-h-full flex-1"
      label={t('page.loading')}
      description={t('page.scopedLoadingDescription')}
    />
  );
}
