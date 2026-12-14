import { http } from '@/lib/api/client';

export type NotificationRecord = {
  id: string;
  user_id: string;
  organization_id: string | null;
  type: string;
  params: Record<string, string | number | boolean | null>;
  related_object_type: string | null;
  related_object_id: string | null;
  created_at: string;
  read_at: string | null;
};

export const notificationsApi = {
  list: (limit = 50) =>
    http.get<NotificationRecord[]>('/v1/me/notifications', { query: { limit } }),
  get: (id: string) => http.get<NotificationRecord>(`/v1/me/notifications/${id}`),
  markRead: (id: string) => http.patch<NotificationRecord>(`/v1/me/notifications/${id}/read`, {}),
};
