import { DemoCatalogItemsPage } from '@/components/marketplace/demo-catalog-items';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function Page({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoCatalogItemsPage organizationId={organizationId} />;
  }

  return (
    <main className="p-6">
      <h1 className="text-2xl font-semibold">Catalogue</h1>
      <p className="text-muted-foreground mt-2">
        Le catalogue réel sera disponible après connexion au service de données.
      </p>
    </main>
  );
}
