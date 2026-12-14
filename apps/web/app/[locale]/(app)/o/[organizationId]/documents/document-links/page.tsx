import { DemoDocumentLinksPage } from '@/components/documents/demo-document-links';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function DocumentLinksPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ q?: string | string[]; target?: string | string[] }>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoDocumentLinksPage organizationId={organizationId} query={query} />;
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 md:px-6">
      <section className="border-border bg-card text-card-foreground rounded-2xl border p-6 shadow-sm md:p-8">
        <p className="text-primary text-sm font-medium">DOCUMENTS ET DOSSIERS</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Rattachements</h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
          Les liens entre documents et dossiers apparaîtront ici lorsque le service sera connecté.
        </p>
      </section>
    </main>
  );
}
