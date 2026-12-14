import { getTranslations } from 'next-intl/server';

import { ModuleIndex } from '@/components/layout/module-index';
import { orgPaths } from '@/lib/constants/routes';

export default async function OrganizationServicesPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const org = orgPaths(organizationId);
  const t = await getTranslations('navigation.sidebar');

  return (
    <ModuleIndex
      title={t('organizationServicesOverview')}
      description={t('organizationServicesDescription')}
      links={[
        {
          label: t('servicePriorities'),
          description: t('servicePrioritiesDescription'),
          href: org.servicePriorities,
        },
        {
          label: t('serviceSubscriptions'),
          description: t('serviceSubscriptionsDescription'),
          href: org.serviceSubscriptions,
        },
      ]}
    />
  );
}
