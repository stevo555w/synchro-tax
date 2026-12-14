import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewNotificationPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Compte"
        title="Création indisponible"
        description="Les notifications sont générées par les événements du système."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          L’API utilisateur ne propose pas de route pour créer une notification manuellement.
        </p>
        <Link
          className="hover:bg-muted mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/me/notifications`}
        >
          Retour aux notifications
        </Link>
      </div>
    </PageContainer>
  );
}
