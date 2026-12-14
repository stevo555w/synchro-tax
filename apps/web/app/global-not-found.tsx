/**
 * Rôle : **404 globale** — rendue pour TOUTE URL non matchée (avec
 * `experimental.globalNotFound: true`). Remplace le 404 hardcodé de
 * Next.js. Inclut :
 *
 *   - `/fr/xyz` — locale valide, mais aucun `page.tsx` ne matche ;
 *   - `/wrong` — pas de locale, middleware redirige ou pas ;
 *   - `/xyz/foo` — locale invalide.
 *
 * ⚠️ **Ne PAS confondre avec `[locale]/not-found.tsx`** — ce dernier
 *    n'est déclenché QUE par `notFound()` explicites (rare dans ce
 *    projet). Le présent fichier gère TOUTES les routes non matchées.
 *
 * **Contraintes dures** :
 *
 *   ⚠️ **DOIT rendre `<html>` + `<body>`** — le layout `[locale]`
 *      ne s'exécute pas ici.
 *
 *   ⚠️ **DOIT importer `@workspace/ui/globals.css`** — sans lui,
 *      aucune classe Tailwind ne fonctionne.
 *
 *   ⚠️ **PAS de `useTranslations` / `<Link>` de `@/i18n/navigation`** —
 *      pas de `NextIntlClientProvider`. Les strings sont hardcodées
 *      via `STRINGS[lang]` dans le Client Component.
 *
 * **Architecture Server + Client** :
 *   - Ce fichier = shell Server (html, body, locale detection) ;
 *   - `GlobalNotFoundContent` (Client) = illustration + motion + actions.
 *
 * Dépend de :
 *   - `next/headers` (`headers`)
 *   - `@/lib/auth/session` (`getAuthenticatedHomePath`)
 *   - `@/components/layout/global-not-found-content`
 *   - `@workspace/ui/globals.css`
 *
 * Migrations d'origine : aucune.
 */

import '@workspace/ui/globals.css';

import { headers } from 'next/headers';

import { GlobalNotFoundContent } from '@/components/layout/global-not-found-content';
import { getAuthenticatedHomePath } from '@/lib/auth/session';

export const metadata = {
  title: 'Page introuvable — GUC',
  description: "La page demandée n'existe pas ou a été déplacée.",
};

async function detectLocale(): Promise<'fr' | 'en'> {
  try {
    const acceptLanguage = (await headers()).get('accept-language') ?? '';
    if (/^en(?:[-;,]|$)/i.test(acceptLanguage)) return 'en';
  } catch {
    /* headers() indisponible — fallback fr */
  }
  return 'fr';
}

export default async function GlobalNotFound() {
  const lang = await detectLocale();
  const authenticatedHomePath = await getAuthenticatedHomePath(lang);
  const homeHref = authenticatedHomePath ? `/${lang}${authenticatedHomePath}` : `/${lang}`;

  return (
    <html lang={lang} dir="ltr">
      <body className="antialiased">
        <GlobalNotFoundContent lang={lang} homeHref={homeHref} />
      </body>
    </html>
  );
}
