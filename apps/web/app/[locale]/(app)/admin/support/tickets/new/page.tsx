import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewSupportTicketPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Support · Agents"
        title="Ouverture de ticket indisponible"
        description="L’API admin permet de consulter et traiter les tickets existants."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          Aucune route de création de ticket n’est exposée. Le cas d’usage open-ticket n’est pas
          implémenté. Les usagers ne peuvent donc pas ouvrir de ticket depuis le formulaire public
          pour le moment.
        </p>
        <Link
          className="hover:bg-muted mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/admin/support/tickets`}
        >
          Retour à la file des tickets
        </Link>
      </div>
    </PageContainer>
  );
}
