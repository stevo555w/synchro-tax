import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewPaymentAttemptPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paiements"
        title="Initiation indisponible"
        description="Le prestataire de paiement n’est pas raccordé à un flux d’initiation utilisable."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          L’API ne propose pas de route utilisateur pour créer une tentative de paiement. Aucun
          paiement ne sera envoyé ni simulé depuis cette page.
        </p>
        <Link
          className="mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/o/${organizationId}/payments/payment-attempts`}
        >
          Retour aux tentatives
        </Link>
      </div>
    </PageContainer>
  );
}
