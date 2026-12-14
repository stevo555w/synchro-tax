/**
 * Rôle : Proxy Next.js 16. Combine négociation de langue + vérification
 * **optimiste** de session sur routes protégées.
 *
 * **Philosophie — pas de vérification rudimentaire** :
 *
 *   Ce proxy ne fait **AUCUNE vérification de session** — il se contente
 *   de :
 *     1. **Négocier la locale** via `next-intl/middleware` (redirect
 *        `/` → `/fr`, ou normalisation d'une locale invalide).
 *     2. **Laisser passer toutes les autres routes** à Next.js — y
 *        compris `/login/<slug>`, `/password/*`, `/mfa`, les URLs
 *        invalides (qui afficheront `not-found.tsx`), et les error
 *        boundaries.
 *
 *   **Aucun check `guc_session`** — la présence du cookie ne prouve
 *   rien (peut être expiré, révoqué, forgé). La vraie vérification
 *   est faite :
 *     - **côté serveur** par `requireSession()` / `requireOrganization()`
 *       dans les layouts/pages protégées ;
 *     - **côté backend** par `SessionGuard` (401) + RLS (403).
 *
 *   Le proxy redirigeait auparavant vers `/login` quand le cookie
 *   `guc_session` était absent — c'était **inutile ET buggé** :
 *     - inutile car `requireSession()` redirige déjà côté serveur ;
 *     - buggé car ça interceptait des URLs valides (ex. `/login/<slug>`
 *       avec un slug non publié → 404 correct, mais redirect login
 *       parasite si le cookie manquait).
 *
 * ⚠️ **Ne JAMAIS ajouter un check `request.cookies.has('guc_session')`
 *    ici** — ça recréerait la régression : une route publique comme
 *    `/login/<slug>` (qui n'est PAS protégée mais qui est un point
 *    d'entrée) doit rester accessible même sans cookie. La protection
 *    se fait DANS la page concernée (Server Component + `requireSession`).
 *
 * ⚠️ **`stripLocale` dynamique** — lit `routing.locales` au lieu de
 *    hardcoder `(fr|en|es|pt|ar)`. Si un nouveau locale est ajouté
 *    (ex. `sg`), il est immédiatement reconnu — plus de bug
 *    `stripLocale('/sg/login')` qui retournait `/sg/login` inchangé et
 *    faisait matcher `isProtectedPath` par accident.
 *
 * ⚠️ **`intlMiddleware` d'abord** — peut rediriger `/` → `/fr`, ou
 *    normaliser `/fr-FR` → `/fr`. Son `location` header est respecté
 *    (on ne peut pas court-circuiter un redirect next-intl).
 *
 * ⚠️ **Pas de `<Suspense>` / pas de `useSearchParams`** — le proxy
 *    s'exécute côté Edge avant le rendu. Aucune dépendance client.
 *
 * Dépend de :
 *   - `next-intl/middleware` (`createMiddleware`)
 *   - `next/server` (`NextResponse`, `NextRequest`)
 *   - `./i18n/routing` (`routing` — locales + defaultLocale)
 *
 * Utilisé par : Next.js (auto-mount via `export function proxy`).
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0011_row_level_security` (RLS)
 */

import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { routing } from './i18n/routing';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Préfixes de routes protégées (sans locale).
 *
 * ⚠️ **Seuls ces préfixes** sont redirigés vers `/login` en cas
 *    d'absence de cookie. Tous les autres passent (login, register,
 *    password-reset, mfa, verify, landing, marketplace, etc.).
 *
 * ⚠️ **Pas de préfixe `/login`** — `/login` et `/login/<slug>` sont
 *    des points d'entrée PUBLICS. Y rediriger créerait une boucle.
 */
const PROTECTED_PREFIXES = ['/o', '/me', '/admin', '/dashboard'] as const;

/**
 * Middleware next-intl — instance créée une fois au module load.
 *
 * ⚠️ **Ne PAS réinstancier par requête** — `createMiddleware` compile
 *    un matcher interne ; le recréer par requête gaspille du CPU.
 */
const intlMiddleware = createMiddleware(routing);

/**
 * Regex de strip-locale — construite dynamiquement depuis
 * `routing.locales`.
 *
 * ⚠️ **`(?:${locales.join('|')})`** — non-capturing group pour ne pas
 *    décaler les indexes des groupes suivants. Le groupe capturant est
 *    le path résiduel `(.*)?`.
 */
const LOCALE_STRIP_REGEX = new RegExp(`^/(?:${routing.locales.join('|')})(/.*)?$`);

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Retire le préfixe de locale d'un pathname.
 *
 * ⚠️ **Dynamique** — utilise `routing.locales` (source unique de
 *    vérité). Ajouter une locale à `routing.locales` la fait
 *    reconnaître immédiatement, sans toucher ce fichier.
 *
 * @example
 *   stripLocale('/fr/login/acm')   // → '/login/acm'
 *   stripLocale('/fr')             // → '/'
 *   stripLocale('/xyz/foo')        // → '/xyz/foo' (pas une locale connue)
 */
function stripLocale(pathname: string): string {
  const match = pathname.match(LOCALE_STRIP_REGEX);
  if (!match) return pathname;
  return match[1] ?? '/';
}

/**
 * Vérifie si un path (déjà strip-locale) est une route protégée.
 *
 * ⚠️ **Match par préfixe exact ou préfixe + `/`** — évite que
 *    `/organization` (public) matche `/o` par accident.
 */
function isProtectedPath(relativePath: string): boolean {
  return PROTECTED_PREFIXES.some((p) => relativePath === p || relativePath.startsWith(`${p}/`));
}

// ════════════════════════════════════════════════════════════════════════════
// PROXY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Proxy Next.js — négociation de langue + redirection optimiste des
 * routes protégées.
 *
 * **Séquence** :
 *   1. `intlMiddleware(request)` — applique la négociation de langue.
 *      Si la réponse contient un `location` header (redirect vers
 *      `/fr`, normalisation, etc.), on la retourne telle quelle.
 *   2. `stripLocale(request.nextUrl.pathname)` → path sans locale.
 *   3. Si le path n'est PAS protégé → retour `intlResponse` (Next.js
 *      continue vers la page concernée — qui fera SES PROPRES vérifs
 *      si nécessaire).
 *   4. Si le path EST protégé et qu'aucun cookie `guc_session`
 *      n'existe → redirect vers `/{locale}/login`.
 *   5. Sinon → retour `intlResponse` (le cookie existe, la page fera
 *      la vérif RÉELLE via `requireSession()`).
 *
 * ⚠️ **Le check cookie est PRÉSERVÉ uniquement pour les routes
 *    protégées** — c'est une optimisation de latence (évite de
 *    charger le Server Component + faire un fetch `/v1/me` pour
 *    ensuite rediriger). La vraie sécurité reste côté page.
 *
 * ⚠️ **NE PAS étendre ce check à d'autres routes** — `/login`,
 *    `/password/*`, `/mfa`, `/verify`, `/marketplace`, etc.
 *    doivent rester accessibles sans cookie.
 */
export function proxy(request: NextRequest): NextResponse {
  // ── 1. Négociation de langue ──────────────────────────────────────
  const intlResponse = intlMiddleware(request);

  // Si next-intl a décidé de rediriger (ex. `/` → `/fr`), respecter.
  if (intlResponse.headers.has('location')) {
    return intlResponse;
  }

  // ── 2. Strip locale pour matcher les préfixes ─────────────────────
  const { pathname } = request.nextUrl;
  const relativePath = stripLocale(pathname);

  // ── 3. Route non protégée → passer à Next.js ──────────────────────
  //
  // ⚠️ **Toutes les routes publiques passent ici** — `/login`,
  //    `/login/<slug>`, `/password/forgot`, `/password/reset`,
  //    `/password/new`, `/mfa`, `/verify`, `/register`,
  //    `/register/<slug>`, `/marketplace`, `/`, `/support`, etc.
  //    Y compris les URLs invalides (`/fr/xyz`) qui afficheront
  //    `not-found.tsx`.
  if (!isProtectedPath(relativePath)) {
    return intlResponse;
  }

  // ── 4. Route protégée SANS cookie → login (optimisation latence) ──
  //
  // ⚠️ **`guc_session` présent ne prouve RIEN** — le cookie peut être
  //    expiré, révoqué, forgé. On redirige UNIQUEMENT si ABSENT, pour
  //    éviter de charger inutilement un Server Component + fetch
  //    `/v1/me` qui aboutirait à un `requireSession()` → redirect
  //    `/login` de toute façon. Le cas « cookie présent mais invalide »
  //    est géré par la page (via `requireSession`).
  if (!request.cookies.has('guc_session')) {
    const locale = pathname.split('/')[1] || routing.defaultLocale;
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}/login`;
    return NextResponse.redirect(url);
  }

  // ── 5. Route protégée AVEC cookie → passer (page fera la vraie
  //       vérif via `requireSession()`) ─────────────────────────────
  return intlResponse;
}

// ════════════════════════════════════════════════════════════════════════════
// MATCHER
// ════════════════════════════════════════════════════════════════════════════

/**
 * Matcher Next.js — exclusions :
 *   - `api` : routes API Next.js (BFF, auth callback, etc.) — ne doivent
 *     pas passer par le proxy de locale.
 *   - `trpc` : (futur) routes tRPC.
 *   - `_next` : assets compilés Next.js.
 *   - `_vercel` : internals Vercel.
 *   - `.*\..*` : tout path contenant un `.` (fichiers statiques :
 *     `.svg`, `.png`, `.json`, `.txt`, etc.).
 *
 * ⚠️ **`/fr/login/acm-enterprise`** — pas de `.`, donc pas exclu → proxy
 *    s'exécute → `intlMiddleware` (no-op, locale déjà présente) →
 *    `stripLocale` → `/login/acm-enterprise` → `!isProtectedPath` →
 *    retourne `intlResponse` → Next.js rend
 *    `[locale]/(auth)/login/[slug]/page.tsx` avec `slug='acm-enterprise'`.
 */
export const config = {
  matcher: '/((?!api|trpc|_next|_vercel|.*\\..*).*)',
};
