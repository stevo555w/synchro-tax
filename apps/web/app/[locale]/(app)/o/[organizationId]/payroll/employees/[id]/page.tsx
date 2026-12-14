import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { serverHttp } from '@/lib/api/server';
import { isNotFound } from '@/lib/api/errors';
import type { Locale } from '@/i18n/routing';

type Employee = {
  id: string;
  organization_id: string;
  employee_number: string;
  full_name: string;
  position_title: string | null;
  hire_date: string;
  end_date: string | null;
  created_at: string;
};

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  let employee: Employee;
  try {
    employee = await serverHttp.get<Employee>(
      `/v1/organizations/${organizationId}/payroll/employees/${id}`,
      { locale: locale as Locale },
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  const rows = [
    ['Matricule', employee.employee_number],
    ['Nom complet', employee.full_name],
    ['Fonction', employee.position_title ?? 'Non renseignée'],
    ['Date d’embauche', employee.hire_date],
    ['Date de fin', employee.end_date ?? 'En poste'],
    ['Enregistré le', new Date(employee.created_at).toLocaleString(locale)],
  ];
  return (
    <PageContainer size="default">
      <Link
        className="text-primary text-sm hover:underline"
        href={`/${locale}/o/${organizationId}/payroll/employees`}
      >
        ← Registre des salariés
      </Link>
      <PageHeader
        eyebrow="Paie · Salariés"
        title={employee.full_name}
        description={`Matricule ${employee.employee_number}`}
      />
      <dl className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground text-sm">{label}</dt>
            <dd className="mt-1 break-all font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </PageContainer>
  );
}
