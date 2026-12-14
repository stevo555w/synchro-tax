import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewPayrollLinePage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paie · Lignes"
        title="Création indisponible"
        description="Les lignes sont consultables, mais leur création n’est pas exposée par l’API."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          Aucun montant n’a été saisi ou calculé. Les lignes affichées proviennent uniquement des
          résultats déjà enregistrés par le backend.
        </p>
        <Link
          className="mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/o/${organizationId}/payroll/payroll-lines`}
        >
          Retour aux lignes
        </Link>
      </div>
    </PageContainer>
  );
}
