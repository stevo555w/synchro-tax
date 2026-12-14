'use server';

import type {
  DevicesControllerRevokeBody,
  DevicesControllerRevokeResponse,
} from '@workspace/contracts';
import { redirect } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { serverHttp } from '@/lib/api/server';

export async function revokeMyDevice(formData: FormData) {
  const deviceId = String(formData.get('deviceId') ?? '');
  const requestedLocale = String(formData.get('locale') ?? '');
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(deviceId)
  ) {
    throw new Error('Invalid device identifier.');
  }
  const locale = routing.locales.includes(requestedLocale as Locale)
    ? (requestedLocale as Locale)
    : routing.defaultLocale;
  await serverHttp.delete<DevicesControllerRevokeResponse>(`/v1/me/devices/${deviceId}`, {
    body: {} satisfies DevicesControllerRevokeBody,
    locale,
  });
  redirect({ href: '/me/devices', locale });
}
