import { getTranslations } from 'next-intl/server';

import { IntegrationResourcePage } from '@/features/integrations/integration-resource-page';

export default async function OrganizationServiceSubscriptionsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const nav = await getTranslations('navigation.sidebar');

  return (
    <IntegrationResourcePage
      title={nav('serviceSubscriptions')}
      description={nav('serviceSubscriptionsDescription')}
      scope="organization"
      identifier={organizationId}
    />
  );
}
