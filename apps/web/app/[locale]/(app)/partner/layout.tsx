import type { ReactNode } from 'react';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';

import { redirect } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { isNotFound } from '@/lib/api/errors';
import { serverRequest } from '@/lib/api/server';
import { requireSession } from '@/lib/auth/session';
import { mePaths } from '@/lib/constants/routes';

export default async function PartnerLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  await requireSession(locale);
  try {
    await serverRequest<unknown>('/v1/me/app-partner');
  } catch (error) {
    if (isNotFound(error)) redirect({ href: mePaths.home, locale });
    throw error;
  }

  return children;
}
