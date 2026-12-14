import { DemoNotificationPreferencesPage } from '@/components/notifications/demo-notifications';
import { isDemoDataEnabled } from '@/lib/demo/demo-mode';

export default function NotificationPreferencesPage() {
  if (isDemoDataEnabled()) {
    return <DemoNotificationPreferencesPage />;
  }

  return (
    <main className="mx-auto max-w-5xl p-8">
      <h1 className="text-2xl font-semibold">Preferences de reception</h1>
      <p className="text-muted-foreground mt-2 text-sm">
        Les preferences seront chargees depuis votre compte.
      </p>
    </main>
  );
}
