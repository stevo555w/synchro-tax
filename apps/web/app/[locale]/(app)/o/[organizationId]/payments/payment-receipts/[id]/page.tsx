import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { serverHttp } from '@/lib/api/server';
import { isNotFound } from '@/lib/api/errors';
import type { Locale } from '@/i18n/routing';

type PaymentReceipt = {
  id: string;
  organization_id: string;
  payment_attempt_id: string;
  receipt_number: string;
  provider_receipt_reference: string | null;
  amount: string;
  currency: string;
  is_sandbox: boolean;
  document_id: string | null;
  issued_at: string;
};

export default async function PaymentReceiptDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  let receipt: PaymentReceipt;
  try {
    receipt = await serverHttp.get<PaymentReceipt>(
      `/v1/organizations/${organizationId}/payments/payment-receipts/${id}`,
      { locale: locale as Locale },
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  const rows = [
    ['Numéro de reçu', receipt.receipt_number],
    ['Montant', `${receipt.amount} ${receipt.currency}`],
    ['Environnement', receipt.is_sandbox ? 'Test' : 'Réel'],
    ['Référence du prestataire', receipt.provider_receipt_reference ?? 'Non renseignée'],
    ['Document associé', receipt.document_id ?? 'Aucun'],
    ['Émis le', new Date(receipt.issued_at).toLocaleString(locale)],
  ];
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paiements · Reçus"
        title="Détail du reçu"
        description={receipt.receipt_number}
      />
      <dl className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground text-sm">{label}</dt>
            <dd className="mt-1 break-all font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <Link
        className="mt-5 inline-flex rounded-md border px-4 py-2 text-sm"
        href={`/${locale}/o/${organizationId}/payments/payment-attempts/${receipt.payment_attempt_id}`}
      >
        Voir la tentative associée
      </Link>
    </PageContainer>
  );
}
