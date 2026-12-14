'use server';

import type {
  MeControllerProfileResponse,
  MeControllerUpdateProfileBody,
} from '@workspace/contracts';
import { redirect } from '@/i18n/navigation';
import { serverHttp } from '@/lib/api/server';
import { routing, type Locale } from '@/i18n/routing';

export async function updateOwnProfile(formData: FormData) {
  const fullName = String(formData.get('fullName') ?? '').trim();
  const requestedLocale = String(formData.get('locale') ?? '');

  if (fullName.length < 2 || fullName.length > 200) {
    throw new Error('Full name must contain between 2 and 200 characters.');
  }
  if (!routing.locales.includes(requestedLocale as Locale)) {
    throw new Error('Choose a supported language.');
  }

  const body: MeControllerUpdateProfileBody = {
    fullName,
    locale: requestedLocale as MeControllerUpdateProfileBody['locale'],
  };
  await serverHttp.patch<MeControllerProfileResponse>('/v1/me', body);
  redirect({ href: '/me/profile?saved=1', locale: requestedLocale as Locale });
}
