import { ReadOnlyWriteUnavailable } from '@/features/admin/read-only-records';

export default async function NewMessageTemplatePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return (
    <ReadOnlyWriteUnavailable
      title="Créer un modèle de notification"
      listPath={`/${locale}/admin/notifications/message-templates`}
    />
  );
}
