import { DemoDocumentsPage } from '@/components/documents/demo-documents';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function DocumentsListPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{
    q?: string | string[];
    kind?: string | string[];
    scan?: string | string[];
  }>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoDocumentsPage organizationId={organizationId} query={query} />;
  }

  return (
    <main className="mx-auto max-w-6xl p-8">
      <h1 className="text-2xl font-semibold">Documents</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Les documents seront charges depuis le service de stockage securise.
      </p>
    </main>
  );
}
