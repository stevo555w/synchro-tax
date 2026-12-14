import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function SupportMessagesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Support · Agents"
        title="Messages des tickets"
        description="Les conversations sont chargées avec chaque ticket."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          L’API ne fournit pas de liste ou de détail indépendant des messages. Ouvrez un ticket pour
          consulter ses messages et y répondre. L’accès agent est protégé par la permission
          plateforme de gestion du support.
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
