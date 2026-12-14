import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { serverHttp } from '@/lib/api/server';
import { isNotFound } from '@/lib/api/errors';
import type { Locale } from '@/i18n/routing';

type PaymentEvent = {
  id: string;
  payment_attempt_id: string;
  provider_id: string;
  provider_event_id: string;
  event_type: string;
  reported_status: string | null;
  raw_status: string | null;
  signature_verified: boolean;
  received_at: string;
  processed_at: string | null;
  processing_error: string | null;
};

export default async function PaymentEventDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  let event: PaymentEvent;
  try {
    event = await serverHttp.get<PaymentEvent>(
      `/v1/organizations/${organizationId}/payments/payment-events/${id}`,
      { locale: locale as Locale },
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  const rows = [
    ['ID événement', event.id],
    ['Prestataire', event.provider_id],
    ['Référence prestataire', event.provider_event_id],
    ['Type', event.event_type],
    ['Statut communiqué', event.reported_status ?? 'Non renseigné'],
    ['Statut brut', event.raw_status ?? 'Non renseigné'],
    ['Signature vérifiée', event.signature_verified ? 'Oui' : 'Non'],
    ['Reçu le', new Date(event.received_at).toLocaleString(locale)],
    [
      'Traité le',
      event.processed_at ? new Date(event.processed_at).toLocaleString(locale) : 'En attente',
    ],
    ['Erreur de traitement', event.processing_error ?? 'Aucune'],
  ];
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paiements · Événements"
        title="Détail de l’événement"
        description={event.provider_event_id}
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
        href={`/${locale}/o/${organizationId}/payments/payment-attempts/${event.payment_attempt_id}`}
      >
        Voir la tentative associée
      </Link>
    </PageContainer>
  );
}
