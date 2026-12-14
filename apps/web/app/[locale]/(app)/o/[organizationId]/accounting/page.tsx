import { getTranslations } from 'next-intl/server';

import { ModuleIndex } from '@/components/layout/module-index';
import { orgPaths } from '@/lib/constants/routes';

export default async function AccountingPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const org = orgPaths(organizationId);
  const t = await getTranslations('navigation.sidebar');

  return (
    <ModuleIndex
      title={t('accounting')}
      links={[
        { label: t('entries'), href: org.accountingEntries },
        { label: t('categories'), href: org.accountingCategories },
        { label: t('businessParties'), href: org.businessParties },
        { label: t('periods'), href: org.accountingPeriods },
      ]}
    />
  );
}
