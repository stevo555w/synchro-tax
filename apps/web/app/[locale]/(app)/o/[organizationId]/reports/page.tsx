import { getTranslations } from 'next-intl/server';

import { DemoAccountingReports } from '@/components/accounting/demo-reports';
import { ModuleIndex } from '@/components/layout/module-index';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';
import { orgPaths } from '@/lib/constants/routes';

export default async function ReportsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoAccountingReports organizationId={organizationId} />;
  }

  const org = orgPaths(organizationId);
  const t = await getTranslations('navigation.sidebar');

  return (
    <ModuleIndex
      title={t('reports')}
      links={[
        { label: t('accounting'), href: org.ledger },
        { label: t('payments'), href: org.treasury },
        { label: t('invoicing'), href: org.invoices },
        { label: t('tax'), href: org.tax },
      ]}
    />
  );
}
