import { IntegrationResourceByKey } from '@/features/integrations/integration-resource-page';

export default async function IntegrationInboundEventsPage({
  params,
}: {
  params: Promise<{ id: string; connectionId: string }>;
}) {
  const { id, connectionId } = await params;

  return (
    <IntegrationResourceByKey
      resource="integrationInboundEvents"
      scope="platform"
      identifier={`${id} / ${connectionId}`}
    />
  );
}
