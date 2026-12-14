import { getTranslations } from 'next-intl/server';

import { IntegrationResourcePage } from '@/features/integrations/integration-resource-page';

export default async function ServicePrioritiesPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const nav = await getTranslations('navigation.sidebar');

  return (
    <IntegrationResourcePage
      title={nav('servicePriorities')}
      description={nav('servicePrioritiesDescription')}
      scope="organization"
      identifier={organizationId}
    />
  );
}
