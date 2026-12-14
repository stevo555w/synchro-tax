'use server';

import type { InvitationsControllerRevokeResponse } from '@workspace/contracts';
import { redirect } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';
import { serverHttp } from '@/lib/api/server';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function revokeOrganizationInvitation(formData: FormData) {
  const organizationId = String(formData.get('organizationId') ?? '');
  const invitationId = String(formData.get('invitationId') ?? '');
  const requestedLocale = String(formData.get('locale') ?? '');
  if (!UUID_PATTERN.test(organizationId) || !UUID_PATTERN.test(invitationId)) {
    throw new Error('Invalid organization or invitation identifier.');
  }

  const locale = routing.locales.includes(requestedLocale as Locale)
    ? (requestedLocale as Locale)
    : routing.defaultLocale;
  await serverHttp.delete<InvitationsControllerRevokeResponse>(
    `/v1/organizations/${organizationId}/invitations/${invitationId}`,
    { locale },
  );
  redirect({ href: `/o/${organizationId}/settings/invitations`, locale });
}
