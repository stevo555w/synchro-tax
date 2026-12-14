import { DemoAppMarketplace } from '@/components/integrations/demo-app-marketplace';
import { DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

/** Catalogue d'applications en mode démonstration, sans appel au backend. */
export default async function IntegrationsPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  if (organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoAppMarketplace organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6 md:p-8">
      <p className="text-primary text-sm font-medium">APPLICATIONS ET PARTENAIRES</p>
      <h1 className="text-2xl font-semibold">Boutique d’applications</h1>
      <p className="text-muted-foreground text-sm">
        Le catalogue réel sera disponible lorsque le service d’applications sera connecté.
      </p>
    </main>
  );
}
