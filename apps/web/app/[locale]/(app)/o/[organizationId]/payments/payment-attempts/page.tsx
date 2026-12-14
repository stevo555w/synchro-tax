import Link from 'next/link';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';

type PaymentAttempt = {
  id: string;
  internal_reference: string;
  purpose: string;
  amount: string;
  currency: string;
  method: string;
  status: string;
  requested_at: string;
  provider_reference: string | null;
};

export default async function PaymentAttemptsPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  await requireSession(locale);
  const attempts = await serverHttp.get<PaymentAttempt[]>(
    `/v1/organizations/${organizationId}/payments/payment-attempts`,
    { locale: locale as Locale, query: { limit: 200 } },
  );
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paiements"
        title="Tentatives de paiement"
        description="Tentatives enregistrées pour cette organisation."
      />
      <p className="text-muted-foreground mb-5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
        L’initiation est indisponible : aucun endpoint utilisateur de création n’est exposé et le
        prestataire de paiement n’est pas raccordé.
      </p>
      {attempts.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
          Aucune tentative enregistrée.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Référence</th>
                <th className="p-3">Objet</th>
                <th className="p-3">Montant</th>
                <th className="p-3">Méthode</th>
                <th className="p-3">Statut</th>
                <th className="p-3">Date</th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((attempt) => (
                <tr key={attempt.id} className="border-t">
                  <td className="p-3 font-medium">
                    <Link
                      className="text-primary hover:underline"
                      href={`/${locale}/o/${organizationId}/payments/payment-attempts/${attempt.id}`}
                    >
                      {attempt.internal_reference}
                    </Link>
                  </td>
                  <td className="p-3">{attempt.purpose}</td>
                  <td className="p-3">
                    {new Intl.NumberFormat(locale).format(Number(attempt.amount))}{' '}
                    {attempt.currency}
                  </td>
                  <td className="p-3">{attempt.method}</td>
                  <td className="p-3">{attempt.status}</td>
                  <td className="p-3">{new Date(attempt.requested_at).toLocaleString(locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}
