import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import Link from 'next/link';
import type { Locale } from '@/i18n/routing';

type PaymentEvent = {
  id: string;
  payment_attempt_id: string;
  provider_id: string;
  provider_event_id: string;
  event_type: string;
  reported_status: string | null;
  signature_verified: boolean;
  received_at: string;
  processed_at: string | null;
  processing_error: string | null;
};

export default async function PaymentEventsPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  await requireSession(locale);
  const events = await serverHttp.get<PaymentEvent[]>(
    `/v1/organizations/${organizationId}/payments/payment-events`,
    { locale: locale as Locale, query: { limit: 200 } },
  );
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paiements"
        title="Événements prestataire"
        description="Historique des notifications reçues des prestataires de paiement."
      />
      {events.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center">
          Aucun événement de paiement.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3">Événement prestataire</th>
                <th className="p-3">Tentative</th>
                <th className="p-3">Type</th>
                <th className="p-3">Statut</th>
                <th className="p-3">Signature</th>
                <th className="p-3">Reçu le</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id} className="border-t">
                  <td className="p-3 font-medium">
                    <Link
                      className="text-primary hover:underline"
                      href={`/${locale}/o/${organizationId}/payments/payment-events/${event.id}`}
                    >
                      {event.provider_event_id}
                    </Link>
                  </td>
                  <td className="p-3">
                    <Link
                      className="text-primary hover:underline"
                      href={`/${locale}/o/${organizationId}/payments/payment-attempts/${event.payment_attempt_id}`}
                    >
                      {event.payment_attempt_id}
                    </Link>
                  </td>
                  <td className="p-3">{event.event_type}</td>
                  <td className="p-3">{event.reported_status ?? '—'}</td>
                  <td className="p-3">{event.signature_verified ? 'Vérifiée' : 'Non vérifiée'}</td>
                  <td className="p-3">{new Date(event.received_at).toLocaleString(locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageContainer>
  );
}
