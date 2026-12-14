import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';
import Link from 'next/link';

type PaymentReceipt = {
  id: string;
  receipt_number: string;
  payment_attempt_id: string;
  amount: string;
  currency: string;
  is_sandbox: boolean;
  issued_at: string;
};

export default async function PaymentReceiptsPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  await requireSession(locale);
  const receipts = await serverHttp.get<PaymentReceipt[]>(
    `/v1/organizations/${organizationId}/payments/payment-receipts`,
    { locale: locale as Locale, query: { limit: 200 } },
  );
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paiements"
        title="Reçus"
        description="Reçus émis pour les paiements confirmés."
      />
      {receipts.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
          Aucun reçu disponible.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Numéro</th>
                <th className="p-3">Tentative</th>
                <th className="p-3">Montant</th>
                <th className="p-3">Émis le</th>
                <th className="p-3">Environnement</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((receipt) => (
                <tr key={receipt.id} className="border-t">
                  <td className="p-3 font-medium">
                    <Link
                      className="text-primary hover:underline"
                      href={`/${locale}/o/${organizationId}/payments/payment-receipts/${receipt.id}`}
                    >
                      {receipt.receipt_number}
                    </Link>
                  </td>
                  <td className="p-3">
                    <Link
                      className="text-primary hover:underline"
                      href={`/${locale}/o/${organizationId}/payments/payment-attempts/${receipt.payment_attempt_id}`}
                    >
                      {receipt.payment_attempt_id}
                    </Link>
                  </td>
                  <td className="p-3">
                    {new Intl.NumberFormat(locale).format(Number(receipt.amount))}{' '}
                    {receipt.currency}
                  </td>
                  <td className="p-3">{new Date(receipt.issued_at).toLocaleString(locale)}</td>
                  <td className="p-3">{receipt.is_sandbox ? 'Test' : 'Réel'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}
