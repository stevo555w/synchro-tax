import { http } from '@/lib/api/client';

export type NotificationPreferenceRecord = {
  user_id: string;
  event_type: string;
  channel: 'in_app' | 'email' | 'sms' | 'push';
  is_enabled: boolean;
  updated_at: string;
};

export const notificationPreferencesApi = {
  list: (limit = 200) =>
    http.get<NotificationPreferenceRecord[]>('/v1/me/notification-preferences', {
      query: { limit },
    }),
  setEnabled: (
    eventType: string,
    channel: NotificationPreferenceRecord['channel'],
    isEnabled: boolean,
  ) =>
    http.patch<NotificationPreferenceRecord>(
      `/v1/me/notification-preferences/${encodeURIComponent(eventType)}/${channel}`,
      { isEnabled },
    ),
};
