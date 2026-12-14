import { notFound } from 'next/navigation';

import { DemoDocumentDetail } from '@/components/documents/demo-documents';
import { demoDocuments } from '@/features/documents/demo-data';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function DocumentDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string; id: string }>;
}) {
  const { organizationId, id } = await params;
  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    const document = demoDocuments.find((item) => item.id === id);
    if (!document) notFound();
    return <DemoDocumentDetail organizationId={organizationId} document={document} />;
  }

  return (
    <main className="mx-auto max-w-4xl p-8">
      <h1 className="text-2xl font-semibold">Detail du document</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Le fichier sera charge depuis le stockage securise.
      </p>
    </main>
  );
}
