import { redirect } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { requireSession } from '@/lib/auth/session';

export default async function NewMfaFactorPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  await requireSession(locale);
  redirect({ href: '/me/security/mfa', locale: locale as Locale });
}
