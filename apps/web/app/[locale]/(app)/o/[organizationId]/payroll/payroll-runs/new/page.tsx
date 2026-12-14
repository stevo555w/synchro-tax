import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';

export default async function NewPayrollRunPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paie"
        title="Préparation indisponible"
        description="L’API ne permet pas encore de créer ou calculer un nouveau lot de paie."
      />
      <div className="max-w-2xl rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">
          Aucun lot ni montant n’a été généré. Cette page permet uniquement de consulter les lots
          existants et de finaliser un lot brouillon déjà enregistré avec ses salariés.
        </p>
        <Link
          className="mt-4 inline-flex rounded-md border px-4 py-2 text-sm"
          href={`/${locale}/o/${organizationId}/payroll/payroll-runs`}
        >
          Retour aux lots
        </Link>
      </div>
    </PageContainer>
  );
}
