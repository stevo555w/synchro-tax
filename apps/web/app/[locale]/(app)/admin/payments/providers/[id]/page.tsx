import { notFound } from 'next/navigation';
import type { Locale } from '@/i18n/routing';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import { ReadOnlyRecordDetail, type ReadOnlyRecord } from '@/features/admin/read-only-records';

export default async function PaymentProviderDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  await requireSession(locale);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))
    notFound();
  const row = await serverHttp.get<ReadOnlyRecord>(
    `/v1/platform/payments/payment-providers/${encodeURIComponent(id)}`,
    { locale: locale as Locale },
  );
  return (
    <ReadOnlyRecordDetail
      title="Détail du fournisseur de paiement"
      record={row}
      listPath={`/${locale}/admin/payments/providers`}
    />
  );
}
