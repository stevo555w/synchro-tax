import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { serverHttp } from '@/lib/api/server';
import { isNotFound } from '@/lib/api/errors';
import type { Locale } from '@/i18n/routing';

type Attempt = {
  id: string;
  organization_id: string;
  purpose: string;
  declaration_case_id: string | null;
  provider_id: string;
  internal_reference: string;
  amount: string;
  currency: string;
  method: string;
  provider_reference: string | null;
  status: string;
  requested_at: string;
  confirmed_at: string | null;
};

export default async function PaymentAttemptDetailPage({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string; id: string }>;
}) {
  const { locale, organizationId, id } = await params;
  let attempt: Attempt;
  try {
    attempt = await serverHttp.get<Attempt>(
      `/v1/organizations/${organizationId}/payments/payment-attempts/${id}`,
      { locale: locale as Locale },
    );
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  const rows = [
    ['Référence interne', attempt.internal_reference],
    ['Objet', attempt.purpose],
    ['Montant', `${attempt.amount} ${attempt.currency}`],
    ['Méthode', attempt.method],
    ['Statut', attempt.status],
    ['Prestataire', attempt.provider_id],
    ['Référence prestataire', attempt.provider_reference ?? 'Non renseignée'],
    ['Dossier de déclaration', attempt.declaration_case_id ?? 'Aucun'],
    ['Demandée le', new Date(attempt.requested_at).toLocaleString(locale)],
    [
      'Confirmée le',
      attempt.confirmed_at
        ? new Date(attempt.confirmed_at).toLocaleString(locale)
        : 'Non confirmée',
    ],
  ];
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Paiements · Tentatives"
        title="Détail de la tentative"
        description={attempt.id}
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
        href={`/${locale}/o/${organizationId}/payments/payment-events`}
      >
        Voir les événements prestataire
      </Link>
    </PageContainer>
  );
}
