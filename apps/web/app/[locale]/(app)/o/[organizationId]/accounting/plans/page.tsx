/**
 * @module app/[locale]/(app)/o/[organizationId]/accounting/plans/page
 *
 * @description Page organisationnelle de consultation et de sélection du
 * plan comptable courant. La route est protégée par le layout Accounting,
 * qui fournit le contexte d'organisation et le registre d'overlay.
 */
'use client';

import { Suspense } from 'react';
import { useTranslations } from 'next-intl';

import { PageContainer } from '@/components/layout/page-container';
import { LoadingState } from '@/components/layout/loading-state';
import { AccountPlansList } from '@/features/accounting/plans/list';

/**
 * Affiche le catalogue validé accessible à l'organisation courante.
 *
 * @returns La liste filtrable et sélectionnable des plans comptables.
 */
export default function OrganizationAccountPlansPage(): React.JSX.Element {
  return (
    <Suspense fallback={<OrganizationAccountPlansLoadingFallback />}>
      <PageContainer as="main" size="wide">
        <AccountPlansList scope="organization" />
      </PageContainer>
    </Suspense>
  );
}

/**
 * Fallback localisé pendant la résolution des paramètres d'overlay.
 *
 * @returns L'état de chargement des plans accessibles à l'organisation.
 */
function OrganizationAccountPlansLoadingFallback(): React.JSX.Element {
  const t = useTranslations('admin.reference.accountPlans');

  return (
    <PageContainer as="main" size="wide">
      <LoadingState
        variant="centered"
        className="min-h-full flex-1"
        label={t('page.organizationLoading')}
        description={t('page.organizationLoadingDescription')}
      />
    </PageContainer>
  );
}
