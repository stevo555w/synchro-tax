import type { ReactNode } from 'react';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';

import { routing } from '@/i18n/routing';
import { redirect } from '@/i18n/navigation';
import { getAuthenticatedHomePath, requireSession } from '@/lib/auth/session';
import { PERMISSION } from '@/lib/constants/permissions';
import { authPaths } from '@/lib/constants/routes';

export default async function OrganizationDashboardLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const session = await requireSession(locale);
  if (session.platformPermissions.size > 0) {
    const homePath = await getAuthenticatedHomePath(locale);
    redirect({ href: homePath ?? authPaths.login, locale });
  }
  if (
    !session.organizationPermissions[organizationId.toLowerCase()]?.includes(
      PERMISSION.ORGANIZATION_READ,
    )
  ) {
    notFound();
  }

  return children;
}
