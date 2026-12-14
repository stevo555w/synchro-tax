import { DemoFiscalProfile } from '@/components/organizations/demo-fiscal-profile';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function OrganizationSettingsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoFiscalProfile organizationId={organizationId} />;
  }

  return (
    <div>
      <h1>Paramètres de l’organisation</h1>
    </div>
  );
}
