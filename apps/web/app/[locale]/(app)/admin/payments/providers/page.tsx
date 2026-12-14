import type { Locale } from '@/i18n/routing';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import { ReadOnlyRecordList, type ReadOnlyRecord } from '@/features/admin/read-only-records';

export default async function PaymentProvidersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireSession(locale);
  const rows = await serverHttp.get<ReadOnlyRecord[]>('/v1/platform/payments/payment-providers', {
    locale: locale as Locale,
    query: { limit: 100 },
  });
  return (
    <ReadOnlyRecordList
      title="Fournisseurs de paiement"
      description="Fournisseurs configurés sur la plateforme."
      rows={rows}
      detailBasePath={`/${locale}/admin/payments/providers`}
    />
  );
}
