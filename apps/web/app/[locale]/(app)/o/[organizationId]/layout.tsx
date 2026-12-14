import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';

import { LoadingState } from '@/components/layout/loading-state';
import { redirect } from '@/i18n/navigation';
import { getAuthenticatedHomePath, requireSession } from '@/lib/auth/session';
import { authPaths, dashboardPaths } from '@/lib/constants/routes';
import { routing } from '@/i18n/routing';

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export default async function OrganizationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState variant="centered" className="min-h-full flex-1" />}>
      <OrganizationLayoutContent params={params}>{children}</OrganizationLayoutContent>
    </Suspense>
  );
}

async function OrganizationLayoutContent({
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

  const normalizedOrganizationId = organizationId.toLowerCase();
  const organization = UUID_PATTERN.test(organizationId)
    ? session.organizations.find(
        (item) => item.id === normalizedOrganizationId && item.kind === 'staff',
      )
    : undefined;

  if (!organization) {
    redirect({ href: dashboardPaths.home, locale });
  }

  return children;
}
