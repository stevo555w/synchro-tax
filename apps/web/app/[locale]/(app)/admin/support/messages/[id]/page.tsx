import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function SupportMessageDetailPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Support · Agents"
        title="Message intégré au ticket"
        description="Aucun endpoint ne permet de charger un message par son identifiant."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          Le détail des messages est renvoyé avec le ticket parent. Consultez la file puis ouvrez le
          ticket concerné.
        </p>
        <Link
          className="hover:bg-muted mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/admin/support/tickets`}
        >
          Ouvrir la file des tickets
        </Link>
      </div>
    </PageContainer>
  );
}
