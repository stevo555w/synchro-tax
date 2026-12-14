import { DemoJournalEntriesPage } from '@/components/accounting/demo-journal-entries-page';
import { DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function JournalEntriesPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  if (organizationId === DEMO_ORGANIZATION_ID) {
    return <DemoJournalEntriesPage organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6 md:p-8">
      <p className="text-primary text-sm font-medium">COMPTABILITÉ GÉNÉRALE</p>
      <h1 className="text-2xl font-semibold">Journal des écritures</h1>
      <p className="text-muted-foreground text-sm">
        Les écritures réelles seront chargées depuis le service comptable.
      </p>
    </main>
  );
}
