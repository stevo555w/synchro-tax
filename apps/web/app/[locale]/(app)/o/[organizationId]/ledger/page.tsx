import { DemoLedgerPage } from '@/components/accounting/demo-ledger-page';
import { DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function LedgerPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  if (organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoLedgerPage organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6 md:p-8">
      <p className="text-primary text-sm font-medium">COMPTABILITÉ GÉNÉRALE</p>
      <h1 className="text-2xl font-semibold">Grand livre</h1>
      <p className="text-muted-foreground text-sm">
        Le grand livre réel sera chargé depuis le service comptable.
      </p>
    </main>
  );
}
