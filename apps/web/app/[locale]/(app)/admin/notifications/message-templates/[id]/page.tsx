import { AdminRouteUnavailable } from '@/features/admin/read-only-records';

export default async function MessageTemplateDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale } = await params;
  return (
    <AdminRouteUnavailable
      title="Détail du modèle de notification"
      backPath={`/${locale}/admin/notifications/message-templates`}
    />
  );
}
