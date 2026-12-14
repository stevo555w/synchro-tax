import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';

type PayrollLine = {
  id: string;
  payroll_run_id: string;
  employee_id: string;
  gross_amount: string;
  deductions_total: string;
  net_amount: string;
  deductions_detail: Record<string, unknown>;
};

export default async function PayrollLinesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
  searchParams: Promise<{ runId?: string }>;
}) {
  const [{ locale, organizationId }, { runId }] = await Promise.all([params, searchParams]);
  await requireSession(locale);
  const lines = await serverHttp.get<PayrollLine[]>(
    `/v1/organizations/${organizationId}/payroll/payroll-lines`,
    { locale: locale as Locale, query: { limit: 200 } },
  );
  const visibleLines = runId ? lines.filter((line) => line.payroll_run_id === runId) : lines;
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paie"
        title="Lignes de paie"
        description={
          runId
            ? `Lignes du lot ${runId}. Les données proviennent des 200 lignes les plus récentes renvoyées par l’API.`
            : 'Jusqu’aux 200 lignes les plus récentes enregistrées par le backend.'
        }
      />
      {visibleLines.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
          Aucune ligne ne correspond aux données retournées par l’API.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Lot</th>
                <th className="p-3">Salarié</th>
                <th className="p-3">Brut</th>
                <th className="p-3">Retenues</th>
                <th className="p-3">Net</th>
              </tr>
            </thead>
            <tbody>
              {visibleLines.map((line) => (
                <tr key={line.id} className="border-t">
                  <td className="p-3">
                    <Link
                      className="text-primary hover:underline"
                      href={`/${locale}/o/${organizationId}/payroll/payroll-runs/${line.payroll_run_id}`}
                    >
                      {line.payroll_run_id}
                    </Link>
                  </td>
                  <td className="p-3">
                    <Link
                      className="text-primary hover:underline"
                      href={`/${locale}/o/${organizationId}/payroll/employees/${line.employee_id}`}
                    >
                      {line.employee_id}
                    </Link>
                  </td>
                  <td className="p-3">{line.gross_amount}</td>
                  <td className="p-3">{line.deductions_total}</td>
                  <td className="p-3 font-medium">{line.net_amount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}
