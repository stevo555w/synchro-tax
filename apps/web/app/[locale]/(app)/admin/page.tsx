import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';

import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { getAuthenticatedHomePath } from '@/lib/auth/session';
import { adminPaths } from '@/lib/constants/routes';
import { AdminDashboardContent } from './_components/admin-dashboard-content';

/**
 * Renders the platform dashboard or forwards a country-scoped tax session to
 * its canonical dashboard URL.
 *
 * @param props Locale route parameters.
 * @returns The platform dashboard or a redirect to the active country scope.
 */
export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const homePath = await getAuthenticatedHomePath(locale);

  if (homePath && homePath !== adminPaths.home) {
    redirect({ href: homePath, locale });
  }

  return <AdminDashboardContent locale={locale} />;
}
