'use server';

import type {
  MfaFactorsControllerRevokeBody,
  MfaFactorsControllerRevokeResponse,
} from '@workspace/contracts';
import { redirect } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { serverHttp } from '@/lib/api/server';

export async function revokeOwnMfaFactor(formData: FormData) {
  const factorId = String(formData.get('factorId') ?? '');
  const requestedLocale = String(formData.get('locale') ?? '');
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(factorId)
  ) {
    throw new Error('Invalid MFA factor identifier.');
  }

  const locale = routing.locales.includes(requestedLocale as Locale)
    ? (requestedLocale as Locale)
    : routing.defaultLocale;
  await serverHttp.delete<MfaFactorsControllerRevokeResponse>(`/v1/me/mfa/factors/${factorId}`, {
    body: { reason: 'user_revocation' } satisfies MfaFactorsControllerRevokeBody,
    locale,
  });
  redirect({ href: '/me/mfa-factors', locale });
}
