import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewSupportMessagePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Support · Agents"
        title="Réponse à un ticket"
        description="Une réponse doit être rattachée à un ticket existant."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          La création autonome de messages n’est pas exposée. Ouvrez un ticket et répondez depuis
          son détail pour utiliser la route active.
        </p>
        <Link
          className="hover:bg-muted mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/admin/support/tickets`}
        >
          Choisir un ticket
        </Link>
      </div>
    </PageContainer>
  );
}
