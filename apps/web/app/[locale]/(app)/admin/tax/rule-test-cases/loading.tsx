'use client';

/**
 * Fallback instantané du catalogue des scénarios de test.
 *
 * @returns État accessible de chargement centré dans l’espace Tax.
 */
import type { ReactElement } from 'react';
import { useTranslations } from 'next-intl';

import { LoadingState } from '@/components/layout/loading-state';

export default function TaxRuleTestCasesLoading(): ReactElement {
  const t = useTranslations('admin.tax.ruleTestCases.page');

  return (
    <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
  );
}
