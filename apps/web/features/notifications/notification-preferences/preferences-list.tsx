'use client';

import { useState } from 'react';
import { notificationPreferencesApi, type NotificationPreferenceRecord } from './api';

const CHANNELS = [
  { value: 'in_app', fr: 'Dans l’application', en: 'In app' },
  { value: 'email', fr: 'E-mail', en: 'Email' },
  { value: 'sms', fr: 'SMS', en: 'SMS' },
  { value: 'push', fr: 'Notification push', en: 'Push notification' },
] as const;

export function PreferencesList({
  initialItems,
  eventTypes,
  locale = 'fr',
}: {
  initialItems: NotificationPreferenceRecord[];
  eventTypes: string[];
  locale?: string;
}) {
  const itemsByKey = new Map(
    initialItems.map((item) => [`${item.event_type}:${item.channel}`, item]),
  );
  const [items, setItems] = useState(initialItems);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState('');
  const isFrench = locale === 'fr';

  async function change(
    eventType: string,
    channel: NotificationPreferenceRecord['channel'],
    isEnabled: boolean,
  ) {
    const key = `${eventType}:${channel}`;
    setSaving(key);
    setError('');
    try {
      const saved = await notificationPreferencesApi.setEnabled(eventType, channel, isEnabled);
      setItems((current) =>
        current.some((item) => `${item.event_type}:${item.channel}` === key)
          ? current.map((item) => (`${item.event_type}:${item.channel}` === key ? saved : item))
          : [...current, saved].sort((left, right) =>
              `${left.event_type}:${left.channel}`.localeCompare(
                `${right.event_type}:${right.channel}`,
              ),
            ),
      );
    } catch {
      setError(
        isFrench
          ? 'Le réglage n’a pas pu être enregistré. Réessayez.'
          : 'Could not save this setting. Please try again.',
      );
    } finally {
      setSaving(null);
    }
  }

  if (!eventTypes.length) {
    return (
      <div className="rounded-xl border border-dashed px-5 py-10 text-center">
        <p className="font-medium">
          {isFrench ? 'Aucun événement disponible' : 'No events available yet'}
        </p>
        <p className="text-muted-foreground mt-1 text-sm">
          {isFrench
            ? 'Les préférences apparaîtront ici lorsque votre compte recevra des notifications.'
            : 'Preferences will appear here after your account receives notifications.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <p
          role="alert"
          className="border-destructive/30 bg-destructive/5 text-destructive rounded-lg border px-4 py-3 text-sm"
        >
          {error}
        </p>
      )}
      <div className="space-y-3">
        {eventTypes.map((eventType) => (
          <article key={eventType} className="rounded-xl border p-4 sm:p-5">
            <h3 className="break-all text-sm font-semibold">{eventType.replaceAll('.', ' · ')}</h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {CHANNELS.map(({ value: channel, fr, en }) => {
                const key = `${eventType}:${channel}`;
                const preference =
                  items.find((item) => `${item.event_type}:${item.channel}` === key) ??
                  itemsByKey.get(key);
                const enabled = preference?.is_enabled ?? false;
                const pending = saving === key;
                return (
                  <label
                    key={channel}
                    className="bg-muted/40 hover:bg-muted/70 flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 transition-colors"
                  >
                    <input
                      type="checkbox"
                      className="accent-primary size-4"
                      checked={enabled}
                      disabled={saving !== null}
                      onChange={(event) => void change(eventType, channel, event.target.checked)}
                      aria-label={`${eventType} — ${isFrench ? fr : en}`}
                    />
                    <span className="min-w-0 flex-1 text-sm">{isFrench ? fr : en}</span>
                    <span className="text-muted-foreground text-[11px]">
                      {pending
                        ? isFrench
                          ? '…'
                          : '…'
                        : enabled
                          ? isFrench
                            ? 'Activé'
                            : 'On'
                          : isFrench
                            ? 'Désactivé'
                            : 'Off'}
                    </span>
                  </label>
                );
              })}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
