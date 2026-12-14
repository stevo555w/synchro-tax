import { IntegrationResourceByKey } from '@/features/integrations/integration-resource-page';

export default async function IntegrationExchangesPage({
  params,
}: {
  params: Promise<{ id: string; connectionId: string }>;
}) {
  const { id, connectionId } = await params;

  return (
    <IntegrationResourceByKey
      resource="integrationExchanges"
      scope="platform"
      identifier={`${id} / ${connectionId}`}
    />
  );
}
