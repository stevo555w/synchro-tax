/**
 * Rôle : Chargement des messages i18n pour la requête courante.
 * Exécuté une fois par requête par next-intl (via React `cache`).
 *
 * Dépend de :
 *   - `next-intl/server` (getRequestConfig)
 *   - `next-intl` (hasLocale — type guard officiel)
 *   - `next/root-params` (locale — getter du segment `[locale]`)
 *   - `./routing` (routing, Locale)
 *
 * À respecter :
 *   - ⚠️ **`next/root-params` n'exporte PAS un objet `rootParams`.**
 *     Chaque segment racine est exporté comme **fonction asynchrone
 *     nommée** d'après le nom du dossier. Comme le root layout est
 *     `app/[locale]/layout.tsx`, le getter s'appelle `locale` :
 *     `import { locale } from 'next/root-params'`.
 *   - `hasLocale(routing.locales, requested)` valide et narrow le type
 *     vers `Locale` (évite `string not assignable to Locale`).
 *   - `messages` est importé **dynamiquement** pour que Turbopack ne
 *     bundle que la locale active.
 *   - `timeZone: 'Africa/Douala'` DOIT être fourni pour éviter les
 *     mismatches d'hydratation (formatage de dates côté client/serveur).
 *   - `now: new Date()` est optionnel — utile si des composants
 *     utilisent `useNow()`.
 */

import { getRequestConfig } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { locale } from 'next/root-params';

import { routing } from './routing';

export default getRequestConfig(async () => {
  // `locale` est une fonction asynchrone exportée par next/root-params
  // (générée dynamiquement à partir du segment `app/[locale]`).
  const requested = await locale();

  // hasLocale() narrow `requested` vers `Locale` si valide,
  // sinon fallback sur la locale par défaut.
  const resolved = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  return {
    locale: resolved,
    messages: (await import(`../messages/${resolved}.json`)).default,
    // ⚠️ Dette V1.5 — hardcodé Africa/Douala. Les 6 pays CEMAC sont tous
    // en WAT (UTC+1) donc pas de bug fonctionnel aujourd'hui. Dès qu'on
    // ajoute un pays hors WAT ou qu'on supporte le multi-fuseau (utilisateur
    // en Europe consultant une org camerounaise), lire le fuseau depuis
    // `countries.timezone` via l'org active, ou `users.timezone`.
    timeZone: 'Africa/Douala',
    now: new Date(),
  };
});
