import { getTranslations } from 'next-intl/server';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PreferencesSettings } from '@/features/preferences/preferences-settings';
import type { NotificationPreferenceRecord } from '@/features/notifications/notification-preferences/api';
import type { NotificationRecord } from '@/features/notifications/notifications/api';
import { serverHttp } from '@/lib/api/server';
import { requireSession } from '@/lib/auth/session';
import type { Locale } from '@/i18n/routing';

export default async function PreferencesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireSession(locale);
  const t = await getTranslations('navigation.sidebar');
  const [preferences, notifications] = await Promise.all([
    serverHttp.get<NotificationPreferenceRecord[]>('/v1/me/notification-preferences', {
      locale: locale as Locale,
      query: { limit: 200 },
    }),
    serverHttp.get<NotificationRecord[]>('/v1/me/notifications', {
      locale: locale as Locale,
      query: { limit: 200 },
    }),
  ]);
  const eventTypes = [
    ...new Set([
      ...preferences.map((item) => item.event_type),
      ...notifications.map((item) => item.type),
    ]),
  ].sort();

  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow={t('account')}
        title={locale === 'fr' ? 'Préférences' : 'Preferences'}
        description={
          locale === 'fr'
            ? 'Personnalisez votre expérience, votre langue et les notifications de votre compte.'
            : 'Customize your experience, language, and account notifications.'
        }
      />
      <PreferencesSettings
        locale={locale}
        initialPreferences={preferences}
        eventTypes={eventTypes}
      />
    </PageContainer>
  );
}
