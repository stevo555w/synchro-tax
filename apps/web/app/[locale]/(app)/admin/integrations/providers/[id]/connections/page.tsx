import { IntegrationResourceByKey } from '@/features/integrations/integration-resource-page';

export default async function ProviderConnectionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <IntegrationResourceByKey resource="integrationConnections" scope="platform" identifier={id} />
  );
}
