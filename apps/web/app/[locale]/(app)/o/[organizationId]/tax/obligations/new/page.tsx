import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewObligationPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Fiscalité · Obligations"
        title="Création indisponible"
        description="L’API expose la consultation des obligations, mais aucune route ne permet de les créer."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          Aucune donnée n’a été créée. Les obligations doivent être enregistrées par un processus
          backend autorisé.
        </p>
        <Link
          className="mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/o/${organizationId}/tax/obligations`}
        >
          Retour aux obligations
        </Link>
      </div>
    </PageContainer>
  );
}
