import { DemoPayrollPage } from '@/components/payroll/demo-payroll-page';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function PayrollPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoPayrollPage organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6 md:p-8">
      <p className="text-primary text-sm font-medium">GESTION DU PERSONNEL</p>
      <h1 className="text-2xl font-semibold">Paie</h1>
      <p className="text-muted-foreground text-sm">
        Les lots de paie réels seront chargés depuis le service de données.
      </p>
    </main>
  );
}
