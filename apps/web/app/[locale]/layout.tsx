/**
 * Rôle : Layout localisé — **root layout effectif** de l'application.
 * Pose `<html lang dir>`, `<body>`, importe les styles globaux,
 * monte `NextIntlClientProvider` et `AppProviders`.
 *
 * Dépend de :
 *   - `../globals.css` (Tailwind + tokens)
 *   - `@/providers/app-providers` (AppProviders)
 *   - `@/i18n/routing` (routing, hasLocale)
 *   - `next-intl/server` (getMessages)
 *   - `next-intl` (NextIntlClientProvider, hasLocale)
 *
 * À respecter :
 *   - ⚠️ **`setRequestLocale` est SUPPRIMÉ.** Depuis next-intl 4.13.5,
 *     il est déprécié et remplacé par `next/root-params`, que
 *     `i18n/request.ts` utilise déjà. Sur Next.js 16.4, le rendu
 *     statique fonctionne sans cet appel.
 *   - `hasLocale(routing.locales, locale)` — type guard officiel.
 *   - `dir="rtl"` pour l'arabe.
 *   - `NextIntlClientProvider` DOIT recevoir `locale` ET `messages`
 *     explicitement (les Client Components n'héritent pas du
 *     `requestLocale` serveur).
 *   - `suppressHydrationWarning` sur `<html>` — nécessaire car
 *     next-themes ajoute la classe `.dark` côté client après hydratation.
 */

import '@workspace/ui/globals.css';
import type { ReactNode } from 'react';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { Manrope } from 'next/font/google';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getMessages } from 'next-intl/server';

import { routing } from '@/i18n/routing';
import { AppProviders } from '@/providers/app-providers';
import { PageNavigationProgress } from '@/components/layout/page-navigation-progress';

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
});

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  // 1. Résout et valide la locale
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // 2. Charge les messages de la locale
  //    (next-intl lit `root-params` en interne — pas besoin de setRequestLocale)
  const messages = await getMessages();

  // 3. Direction RTL pour l'arabe
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <html lang={locale} dir={dir} className={manrope.variable} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AppProviders initialSession={null}>
            <Suspense fallback={null}>
              <PageNavigationProgress />
            </Suspense>
            {children}
          </AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
