import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewEmployeePage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paie · Salariés"
        title="Ajout indisponible"
        description="L’API permet de consulter les salariés, mais n’expose pas de route pour en créer."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          Aucun salarié n’a été ajouté. La création sera possible lorsque le backend exposera cette
          opération.
        </p>
        <Link
          className="mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/o/${organizationId}/payroll/employees`}
        >
          Retour au registre
        </Link>
      </div>
    </PageContainer>
  );
}
