import { DemoAppSubscriptionsPage } from '@/components/app-platform/demo-app-subscriptions-page';
import { DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function AppPlatformPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  if (organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoAppSubscriptionsPage organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6 md:p-8">
      <p className="text-primary text-sm font-medium">ESPACE APPLICATIONS</p>
      <h1 className="text-2xl font-semibold">Mes applications</h1>
      <p className="text-muted-foreground text-sm">
        Les abonnements réels seront chargés depuis le service d’applications.
      </p>
    </main>
  );
}
