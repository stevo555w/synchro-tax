import { InvoiceCreateForm } from '@/components/invoicing/invoice-create-form';
import { isDemoDataEnabled, DEMO_ORGANIZATION_ID } from '@/lib/demo/demo-mode';

export default async function NewInvoicePage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;

  if (isDemoDataEnabled() && organizationId === DEMO_ORGANIZATION_ID) {
    return <InvoiceCreateForm organizationId={organizationId} />;
  }

  return (
    <main className="mx-auto max-w-3xl space-y-3 p-6 md:p-8">
      <p className="text-primary text-sm font-medium">FACTURATION</p>
      <h1 className="text-2xl font-semibold">Nouvelle facture</h1>
      <p className="text-muted-foreground text-sm">
        La création de factures réelles nécessite le service de facturation. Le formulaire de
        démonstration est disponible dans l’organisation de démonstration.
      </p>
    </main>
  );
}
