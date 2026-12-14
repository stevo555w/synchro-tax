import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';

import { LoadingState } from '@/components/layout/loading-state';
import { routing } from '@/i18n/routing';
import { requireSession } from '@/lib/auth/session';

export default function MeLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return (
    <Suspense fallback={<LoadingState variant="centered" className="min-h-full flex-1" />}>
      <AuthenticatedMeLayout params={params}>{children}</AuthenticatedMeLayout>
    </Suspense>
  );
}

async function AuthenticatedMeLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  await requireSession(locale);
  return children;
}
