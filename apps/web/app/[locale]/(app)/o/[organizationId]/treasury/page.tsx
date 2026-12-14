import { getTranslations } from 'next-intl/server';

import { DemoTreasuryOverview } from '@/components/treasury/demo-treasury';
import { ModuleIndex } from '@/components/layout/module-index';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';
import { orgPaths } from '@/lib/constants/routes';

export default async function TreasuryPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoTreasuryOverview organizationId={organizationId} />;
  }

  const org = orgPaths(organizationId);
  const t = await getTranslations('navigation.sidebar');

  return (
    <ModuleIndex
      title={t('treasury')}
      links={[
        { label: t('payments'), href: org.financialAccounts },
        { label: t('payments'), href: `${org.treasury}/account-transactions` },
        { label: t('payments'), href: `${org.treasury}/import-batches` },
        { label: t('payments'), href: `${org.treasury}/import-rows` },
      ]}
    />
  );
}
