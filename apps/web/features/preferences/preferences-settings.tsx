'use client';

import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { LOCALES } from '@/lib/constants/config';
import { authApi } from '@/features/auth/api/api';
import type { NotificationPreferenceRecord } from '@/features/notifications/notification-preferences/api';
import { PreferencesList } from '@/features/notifications/notification-preferences/preferences-list';
import { ThemeToggle } from '@/components/layout/theme-toggle';

export function PreferencesSettings({
  locale,
  initialPreferences,
  eventTypes,
}: {
  locale: string;
  initialPreferences: NotificationPreferenceRecord[];
  eventTypes: string[];
}) {
  const router = useRouter();
  const [savingLocale, setSavingLocale] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const isFrench = locale === 'fr';

  async function changeLocale(nextLocale: string) {
    if (nextLocale === locale || savingLocale) return;
    setSavingLocale(true);
    setError('');
    setSaved(false);
    try {
      await authApi.updateProfile({ locale: nextLocale as Locale });
      setSaved(true);
      router.replace('/me/preferences', { locale: nextLocale as Locale });
    } catch {
      setError(
        isFrench
          ? 'La langue n’a pas pu être enregistrée. Réessayez.'
          : 'Could not save your language. Please try again.',
      );
    } finally {
      setSavingLocale(false);
    }
  }

  return (
    <div className="space-y-6 pb-10">
      <section
        className="bg-card overflow-hidden rounded-2xl border shadow-sm"
        aria-labelledby="appearance-heading"
      >
        <div className="border-b px-5 py-4 sm:px-6">
          <p className="text-primary text-xs font-semibold uppercase tracking-[0.16em]">
            {isFrench ? 'Interface' : 'Interface'}
          </p>
          <h2 id="appearance-heading" className="mt-1 text-lg font-semibold">
            {isFrench ? 'Apparence et langue' : 'Appearance and language'}
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">
            {isFrench
              ? 'Ces choix s’appliquent à votre espace personnel.'
              : 'These choices apply to your personal workspace.'}
          </p>
        </div>
        <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-2">
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-medium">{isFrench ? 'Thème' : 'Theme'}</h3>
              <p className="text-muted-foreground mt-1 text-xs leading-5">
                {isFrench
                  ? 'Choisissez un thème clair, sombre ou celui de votre appareil.'
                  : 'Choose light, dark, or follow your device setting.'}
              </p>
            </div>
            <ThemeToggle variant="segmented" />
          </div>
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-medium">{isFrench ? 'Langue' : 'Language'}</h3>
              <p className="text-muted-foreground mt-1 text-xs leading-5">
                {isFrench
                  ? 'Enregistrée dans votre profil et appliquée à cette page.'
                  : 'Saved to your profile and applied to this page.'}
              </p>
            </div>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label={isFrench ? 'Choisir une langue' : 'Choose a language'}
            >
              {routing.locales.map((code) => {
                const item = LOCALES[code];
                const active = code === locale;
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={savingLocale}
                    aria-pressed={active}
                    onClick={() => void changeLocale(code)}
                    className={`inline-flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors disabled:cursor-wait disabled:opacity-60 ${active ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-background hover:bg-muted'}`}
                  >
                    <span aria-hidden="true">{item.flag}</span>
                    <span>{item.nativeLabel}</span>
                    {active && (
                      <span className="sr-only">{isFrench ? ' (actuelle)' : ' (current)'}</span>
                    )}
                  </button>
                );
              })}
            </div>
            {savingLocale && (
              <p className="text-muted-foreground text-xs" role="status">
                {isFrench ? 'Enregistrement…' : 'Saving…'}
              </p>
            )}
            {saved && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400" role="status">
                {isFrench ? 'Préférence enregistrée.' : 'Preference saved.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {error && (
        <p
          className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border px-4 py-3 text-sm"
          role="alert"
        >
          {error}
        </p>
      )}

      <section
        className="bg-card overflow-hidden rounded-2xl border shadow-sm"
        aria-labelledby="notifications-heading"
      >
        <div className="border-b px-5 py-4 sm:px-6">
          <p className="text-primary text-xs font-semibold uppercase tracking-[0.16em]">
            {isFrench ? 'Notifications' : 'Notifications'}
          </p>
          <h2 id="notifications-heading" className="mt-1 text-lg font-semibold">
            {isFrench ? 'Canaux de réception' : 'Delivery channels'}
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">
            {isFrench
              ? 'Activez ou désactivez les canaux proposés pour les événements de votre compte.'
              : 'Turn available channels on or off for events on your account.'}
          </p>
        </div>
        <div className="p-5 sm:p-6">
          <PreferencesList
            initialItems={initialPreferences}
            eventTypes={eventTypes}
            locale={locale}
          />
        </div>
      </section>
    </div>
  );
}
