import { ReadOnlyWriteUnavailable } from '@/features/admin/read-only-records';

export default async function NewPaymentProviderPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <ReadOnlyWriteUnavailable
      title="Créer un fournisseur de paiement"
      listPath={`/${locale}/admin/payments/providers`}
    />
  );
}
