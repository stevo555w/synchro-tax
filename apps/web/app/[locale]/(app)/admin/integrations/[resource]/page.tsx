import { notFound } from 'next/navigation';

import { IntegrationResourceByKey } from '@/features/integrations/integration-resource-page';

const RESOURCES = {
  connections: 'integrationConnections',
  capabilities: 'integrationCapabilities',
  health: 'integrationHealth',
  exchanges: 'integrationExchanges',
  'inbound-events': 'integrationInboundEvents',
  plans: 'integrationPlans',
} as const;

export default async function IntegrationResourceIndexPage({
  params,
}: {
  params: Promise<{ resource: string }>;
}) {
  const { resource } = await params;
  const translationKey = RESOURCES[resource as keyof typeof RESOURCES];
  if (!translationKey) notFound();

  return <IntegrationResourceByKey resource={translationKey} scope="platform" />;
}
