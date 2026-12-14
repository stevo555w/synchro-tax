import { IntegrationResourceByKey } from '@/features/integrations/integration-resource-page';

export default async function IntegrationCapabilityHealthPage({
  params,
}: {
  params: Promise<{ id: string; connectionId: string; capabilityId: string }>;
}) {
  const { capabilityId } = await params;

  return (
    <IntegrationResourceByKey
      resource="integrationHealth"
      scope="platform"
      identifier={capabilityId}
    />
  );
}
