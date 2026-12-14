import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { serverHttp } from '@/lib/api/server';
import { isNotFound } from '@/lib/api/errors';
import { requireSession } from '@/lib/auth/session';
import { NotificationReadButton } from '@/features/notifications/notifications/notification-read-button';
import type { NotificationRecord } from '@/features/notifications/notifications/api';
import type { Locale } from '@/i18n/routing';

export default async function NotificationDetailPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  await requireSession(locale);
  let notification: NotificationRecord;
  try {
    notification = await serverHttp.get<NotificationRecord>(`/v1/me/notifications/${id}`, {
      locale: locale as Locale,
    });
  } catch (error) {
    if (isNotFound(error)) notFound();
    throw error;
  }
  return (
    <PageContainer size="default">
      <Link className="text-primary text-sm hover:underline" href={`/${locale}/me/notifications`}>
        ← Notifications
      </Link>
      <PageHeader
        eyebrow="Notifications"
        title={notification.type.replaceAll('.', ' · ')}
        description={new Date(notification.created_at).toLocaleString(locale)}
      />
      <dl className="grid gap-4 rounded-xl border p-5 sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground text-sm">État</dt>
          <dd className="mt-1 font-medium">
            {notification.read_at
              ? `Lue le ${new Date(notification.read_at).toLocaleString(locale)}`
              : 'Non lue'}
          </dd>
        </div>
        {notification.organization_id && (
          <div>
            <dt className="text-muted-foreground text-sm">Organisation</dt>
            <dd className="mt-1 break-all font-medium">{notification.organization_id}</dd>
          </div>
        )}
        {notification.related_object_type && (
          <div>
            <dt className="text-muted-foreground text-sm">Élément associé</dt>
            <dd className="mt-1 break-all font-medium">
              {notification.related_object_type} · {notification.related_object_id}
            </dd>
          </div>
        )}
        <div className="sm:col-span-2">
          <dt className="text-muted-foreground text-sm">Paramètres</dt>
          <dd className="mt-1 break-all font-mono text-sm">
            {JSON.stringify(notification.params)}
          </dd>
        </div>
      </dl>
      {!notification.read_at && (
        <div className="mt-5">
          <NotificationReadButton id={notification.id} />
        </div>
      )}
    </PageContainer>
  );
}
