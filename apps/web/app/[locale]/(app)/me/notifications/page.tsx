import { DemoNotificationsPage } from '@/components/notifications/demo-notifications';
import { isDemoDataEnabled } from '@/lib/demo/demo-mode';

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string | string[] }>;
}) {
  const { filter } = await searchParams;
  if (isDemoDataEnabled()) {
    return (
      <DemoNotificationsPage filter={Array.isArray(filter) ? (filter[0] ?? '') : (filter ?? '')} />
    );
  }

  return (
    <main className="mx-auto max-w-5xl p-8">
      <h1 className="text-2xl font-semibold">Notifications</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Les notifications seront chargees depuis votre compte.
      </p>
    </main>
  );
}
