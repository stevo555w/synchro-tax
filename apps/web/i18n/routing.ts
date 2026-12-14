/**
 * Rôle : Configuration centralisée de next-intl.
 * Définit les locales supportées, la locale par défaut, et la stratégie
 * de préfixe d'URL. Ce fichier est importé par :
 *   - `proxy.ts` (createMiddleware)
 *   - `i18n/request.ts` (validation de locale)
 *   - `i18n/navigation.ts` (Link/useRouter localisés)
 *   - `app/[locale]/layout.tsx` (validation + notFound)
 *
 * Dépend de :
 *   - `next-intl/routing` (defineRouting)
 *
 * À respecter :
 *   - `locales` DOIT être déclaré `as const` pour que `Locale` soit
 *     un union littéral (`'fr' | 'en' | …`) et non `string`.
 *   - `defaultLocale` DOIT être inclus dans `locales`.
 *   - `localePrefix: 'always'` → TOUTES les URLs commencent par
 *     `/fr/…`, `/en/…`. Aucune exception. Le proxy redirige `/` vers
 *     `/fr` automatiquement.[reference:3]
 *   - Toute nouvelle locale DOIT être ajoutée ici ET dans
 *     `apps/web/messages/{locale}.json` ET dans `apps/api/messages/`.
 */

import { defineRouting } from 'next-intl/routing';

/**
 * Configuration next-intl partagée par le proxy, le layout localisé,
 * la navigation et les Server Actions.
 *
 * - 5 locales : français (défaut), anglais, espagnol, portugais, arabe.
 * - `localePrefix: 'always'` → URLs préfixées (`/fr/...`, `/ar/...`).
 *   Bon pour le SEO et le cache CDN (une URL = une locale).
 * - L'arabe est `RTL` — géré dans `[locale]/layout.tsx` via `dir="rtl"`.
 */
export const routing = defineRouting({
  locales: ['fr', 'en', 'es', 'pt', 'ar', 'sg'] as const,
  defaultLocale: 'fr',
  localePrefix: 'always',
});

/**
 * Type union des locales supportées (`'fr' | 'en' | 'es' | 'pt' | 'ar'`).
 *
 * Utilisé partout où une locale doit être typée strictement :
 *   - `getRequestConfig` (retour `locale`),
 *   - `NextIntlClientProvider` (prop `locale`),
 *   - `setRequestLocale(locale)`.
 */
export type Locale = (typeof routing.locales)[number];
