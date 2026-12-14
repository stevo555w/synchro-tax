/**
 * Rôle : redirection de l'URL racine d'une organisation vers son accueil.
 * Les routes descendantes restent gérées par leurs pages dédiées; elles
 * ne sont pas redirigées ici.
 */
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';

import { redirect } from '@/i18n/navigation';
import { orgPaths } from '@/lib/constants/routes';
import { routing } from '@/i18n/routing';

export default async function OrganizationHomeRedirect({
  params,
}: {
  params: Promise<{ locale: string; organizationId: string }>;
}) {
  const { locale, organizationId } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  redirect({ href: orgPaths(organizationId).dashboard, locale });
}
