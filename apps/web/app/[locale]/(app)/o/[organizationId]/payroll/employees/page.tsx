import { DemoEmployeesPage } from '@/components/payroll/demo-employees-page';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function EmployeesPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoEmployeesPage organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6 md:p-8">
      <p className="text-primary text-sm font-medium">REGISTRE DU PERSONNEL</p>
      <h1 className="text-2xl font-semibold">Salariés</h1>
      <p className="text-muted-foreground text-sm">
        Les fiches réelles seront chargées depuis le service de données.
      </p>
    </main>
  );
}
