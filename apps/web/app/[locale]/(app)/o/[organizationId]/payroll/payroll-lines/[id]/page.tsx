import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { serverHttp } from '@/lib/api/server';
import { isNotFound } from '@/lib/api/errors';
import type { Locale } from '@/i18n/routing';

type PayrollLine = {
  id: string;
  organization_id: string;
  payroll_run_id: string;
  employee_id: string;
  gross_amount: string;
  deductions_total: string;
  net_amount: string;
  deductions_detail: Record<string, unknown>;
};

export default async function PayrollLineDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  let line: PayrollLine;
  try {
    line = await serverHttp.get<PayrollLine>(
      `/v1/organizations/${organizationId}/payroll/payroll-lines/${id}`,
      { locale: locale as Locale },
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  return (
    <PageContainer size="default">
      <PageHeader eyebrow="Paie · Lignes" title="Détail de la ligne" description={line.id} />
      <dl className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground text-sm">Lot de paie</dt>
          <dd className="mt-1 break-all font-medium">
            <Link
              className="text-primary hover:underline"
              href={`/${locale}/o/${organizationId}/payroll/payroll-runs/${line.payroll_run_id}`}
            >
              {line.payroll_run_id}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Salarié</dt>
          <dd className="mt-1 break-all font-medium">
            <Link
              className="text-primary hover:underline"
              href={`/${locale}/o/${organizationId}/payroll/employees/${line.employee_id}`}
            >
              {line.employee_id}
            </Link>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Brut enregistré</dt>
          <dd className="mt-1 font-medium">{line.gross_amount}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Retenues enregistrées</dt>
          <dd className="mt-1 font-medium">{line.deductions_total}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-sm">Net enregistré</dt>
          <dd className="mt-1 font-medium">{line.net_amount}</dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="text-muted-foreground text-sm">Détail des retenues enregistré</dt>
          <dd className="mt-1 break-all font-mono text-sm">
            {JSON.stringify(line.deductions_detail)}
          </dd>
        </div>
      </dl>
    </PageContainer>
  );
}
