import { redirect } from 'next/navigation';
import { notFound } from 'next/navigation';

import { AdminDashboardContent } from '../_components/admin-dashboard-content';
import { getAuthenticatedHomePath } from '@/lib/auth/session';
import { adminPaths, authPaths } from '@/lib/constants/routes';

/**
 * Renders the dashboard for the country currently selected by the tax session.
 *
 * @param props Locale and country route parameters.
 * @returns A country-scoped dashboard or a redirect to the session's scope.
 */
export default async function CountryAdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string; countryCode: string }>;
}) {
  const { locale, countryCode: requestedCountryCode } = await params;
  if (!/^[A-Za-z]{2}$/.test(requestedCountryCode)) notFound();

  const countryCode = requestedCountryCode.toUpperCase();
  const countryHomePath = adminPaths.countryHome(countryCode);
  const homePath = await getAuthenticatedHomePath(locale);

  if (!homePath) redirect(`/${locale}${authPaths.login}`);
  if (requestedCountryCode !== countryCode || homePath !== countryHomePath) {
    redirect(`/${locale}${homePath}`);
  }

  return <AdminDashboardContent locale={locale} countryCode={countryCode} />;
}
