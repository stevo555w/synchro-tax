'use server';

import type {
  MeControllerRevokeSessionBody,
  MeControllerRevokeSessionResponse,
} from '@workspace/contracts';
import { redirect } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { serverHttp } from '@/lib/api/server';

export async function revokeMySession(formData: FormData) {
  const sessionId = String(formData.get('sessionId') ?? '');
  const requestedLocale = String(formData.get('locale') ?? '');
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)
  ) {
    throw new Error('Invalid session identifier.');
  }
  const locale = routing.locales.includes(requestedLocale as Locale)
    ? (requestedLocale as Locale)
    : routing.defaultLocale;
  await serverHttp.delete<MeControllerRevokeSessionResponse>(`/v1/me/sessions/${sessionId}`, {
    body: { reason: 'user_revocation' } satisfies MeControllerRevokeSessionBody,
    locale,
  });
  redirect({ href: '/me/sessions', locale });
}
