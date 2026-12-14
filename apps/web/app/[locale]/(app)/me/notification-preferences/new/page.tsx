import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewNotificationPreferencePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Compte"
        title="Préférences à configurer depuis la liste"
        description="Les préférences se règlent par événement et par canal."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          Aucun endpoint de catalogue n’existe. Depuis la liste, vous pouvez modifier les
          préférences existantes ou enregistrer un réglage pour un type déjà reçu par votre compte.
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
