import { DemoDocumentsPage } from '@/components/documents/demo-documents';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

type SearchParams = {
  q?: string | string[];
  kind?: string | string[];
  scan?: string | string[];
};

export default async function DocumentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoDocumentsPage organizationId={organizationId} query={query} />;
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 md:px-6">
      <section className="border-border bg-card text-card-foreground rounded-2xl border p-6 shadow-sm md:p-8">
        <p className="text-primary text-sm font-medium">ESPACE DOCUMENTAIRE</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Documents</h1>
        <p className="text-muted-foreground mt-2 max-w-2xl text-sm leading-6">
          Les documents de cette organisation seront affichés ici quand le service sécurisé sera
          connecté. Les fichiers sont stockés hors de la base ; celle-ci ne conserve que leurs
          métadonnées et leurs rattachements.
        </p>
        <p className="border-border bg-muted/30 text-muted-foreground mt-5 rounded-lg border px-4 py-3 text-sm">
          Aucun fichier ni lien de stockage n’est disponible pour cette organisation dans ce mode.
        </p>
      </section>
    </main>
  );
}
