import { IntegrationResourceByKey } from '@/features/integrations/integration-resource-page';

export default async function ConnectionCapabilitiesPage({
  params,
}: {
  params: Promise<{ id: string; connectionId: string }>;
}) {
  const { id, connectionId } = await params;

  return (
    <IntegrationResourceByKey
      resource="integrationCapabilities"
      scope="platform"
      identifier={`${id} / ${connectionId}`}
    />
  );
}
