import { DemoMarketplaceCategoriesPage } from '@/components/marketplace/demo-categories';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function Page({ params }: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await params;

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoMarketplaceCategoriesPage organizationId={organizationId} />;
  }

  return (
    <main className="p-6">
      <h1 className="text-2xl font-semibold">Catégories</h1>
      <p className="text-muted-foreground mt-2">
        Les catégories réelles seront disponibles après connexion au service de données.
      </p>
    </main>
  );
}
