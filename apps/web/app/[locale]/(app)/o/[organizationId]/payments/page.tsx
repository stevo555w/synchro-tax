import { getTranslations } from 'next-intl/server';

import { ModuleIndex } from '@/components/layout/module-index';
import { DemoPaymentsPage } from '@/components/payments/demo-payments';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';
import { orgPaths } from '@/lib/constants/routes';

export default async function PaymentsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const org = orgPaths(organizationId);
  const t = await getTranslations('navigation.sidebar');

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoPaymentsPage />;
  }

  return (
    <ModuleIndex
      title={t('payments')}
      links={[
        { label: t('payments'), href: org.paymentAttempts },
        { label: t('payments'), href: org.paymentReceipts },
        { label: t('payments'), href: `${org.payments}/payment-events` },
      ]}
    />
  );
}
