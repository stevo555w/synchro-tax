import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NotificationPreferenceDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Compte"
        title="Détail indisponible"
        description="L’API ne fournit pas de route de détail par préférence."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          La préférence « {id} » se consulte dans la liste globale et se modifie avec son
          interrupteur.
        </p>
        <Link
          className="hover:bg-muted mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/me/notification-preferences`}
        >
          Voir les préférences
        </Link>
      </div>
    </PageContainer>
  );
}
