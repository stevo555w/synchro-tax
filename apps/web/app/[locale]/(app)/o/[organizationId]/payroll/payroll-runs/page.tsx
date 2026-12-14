import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';
import Link from 'next/link';

type PayrollRun = {
  id: string;
  period_start: string;
  period_end: string;
  status: string;
  currency: string;
  employee_count: number;
  gross_total: string;
  deductions_total: string;
  created_at: string;
  finalized_at: string | null;
};

export default async function PayrollRunsPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  await requireSession(locale);
  const runs = await serverHttp.get<PayrollRun[]>(
    `/v1/organizations/${organizationId}/payroll/payroll-runs`,
    { locale: locale as Locale, query: { limit: 200 } },
  );
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paie"
        title="Lots de paie"
        description="Historique des périodes de paie enregistrées."
      />
      {runs.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
          Aucun lot de paie enregistré.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Début</th>
                <th className="p-3">Fin</th>
                <th className="p-3">Salariés</th>
                <th className="p-3">Brut</th>
                <th className="p-3">Retenues</th>
                <th className="p-3">Statut</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((run) => (
                <tr key={run.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary hover:underline"
                      href={`/${locale}/o/${organizationId}/payroll/payroll-runs/${run.id}`}
                    >
                      {run.period_start}
                    </Link>
                  </td>
                  <td className="p-3">{run.period_end}</td>
                  <td className="p-3">{run.employee_count}</td>
                  <td className="p-3">
                    {new Intl.NumberFormat(locale).format(Number(run.gross_total))} {run.currency}
                  </td>
                  <td className="p-3">
                    {new Intl.NumberFormat(locale).format(Number(run.deductions_total))}{' '}
                    {run.currency}
                  </td>
                  <td className="p-3">{run.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}
