import { AdminRouteUnavailable } from '@/features/admin/read-only-records';

export default async function MessageTemplatesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <AdminRouteUnavailable title="Modèles de notification" backPath={`/${locale}/admin`} />;
}
