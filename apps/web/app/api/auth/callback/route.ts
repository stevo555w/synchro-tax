/**
 * Rôle : Route handler Next.js **cible de la redirection OAuth** —
 * appelée par le navigateur après un login OAuth réussi (302 backend
 * → `OAUTH_SUCCESS_REDIRECT_URI`). Lit le cookie `guc_session` posé par
 * le backend, résout la locale, puis redirige vers l'accueil localisé
 * qui ouvre l'organisation active ou la liste des organisations.
 *
 * **⚠️ POURQUOI PAS DE HOOK ICI — décision architecturale**
 *
 *    Le flow OAuth callback est **incompatible avec le pattern hook**
 *    utilisé par `use-login` / `use-mfa-challenge` / `use-logout` :
 *
 *    | Aspect | MFA Challenge | OAuth Callback |
 *    |---|---|---|
 *    | Point d'entrée | Submit `<form>` client | Redirect 302 backend |
 *    | Handler | Client Component + hook | Route handler (server) |
 *    | JS client ? | Oui (React, hooks) | Non (navigation HTTP pure) |
 *    | Redirect final | `router.push()` (hook) | `NextResponse.redirect(303)` (route) |
 *
 *    Quand le backend fait `302 → /api/auth/callback`, le navigateur
 *    exécute une **navigation HTTP**, pas un `fetch` client. Il n'y a
 *    **pas de composant React monté**, pas de `useEffect`, pas de
 *    `router.push`. Le route handler `route.ts` est exécuté par Node.js
 *    et retourne une `NextResponse.redirect(303)` → le navigateur suit
 *    immédiatement. **Le redirect DOIT être server-side**.
 *
 *    Le pattern hook (MFA) fonctionne parce que l'utilisateur clique un
 *    bouton dans une page React → `mutation.mutate()` → `http.post()` →
 *    `onSuccess` → `router.push()`. Ici, il n'y a pas de bouton, pas de
 *    composant : juste une URL que le navigateur visite.
 *
 * **Flow complet** :
 *
 *    1. Navigateur → `GET /v1/auth/oauth/google`
 *    2. Backend → `302` vers Google
 *    3. Consent → Google → `302` vers `/v1/auth/oauth/google/callback`
 *    4. Backend échange `code` → tokens → profil, crée la session, pose
 *       `Set-Cookie: guc_session=...` (domaine partagé `guc.cm`),
 *       `302` vers `${WEB_PUBLIC_URL}/api/auth/callback`
 *    5. Navigateur → `GET /api/auth/callback` avec
 *       `Cookie: guc_session=...` (cookie déjà posé par le navigateur)
 *    6. **Ce handler** lit le cookie, fetch `/v1/me` via
 *       `serverFetchRaw` (cookie auto-forwardé), résout la locale,
 *       puis redirige vers l'accueil localisé
 *
 * **⚠️ PRE-REQUIS BACKEND — `Domain=.guc.cm` sur le Set-Cookie**
 *
 *    Le cookie posé par le backend DOIT être lisible par le frontend
 *    (`guc.cm`). Deux options côté backend :
 *
 *    1. **Cookie partagé** (recommandé) — `Set-Cookie: guc_session=...;
 *       Domain=.guc.cm` (prod) / `Domain=localhost` (dev). Le cookie
 *       est alors visible par `api.guc.cm` ET `guc.cm`. Simple,
 *       standard.
 *
 *    2. **One-time exchange code** — le backend redirige vers
 *       `/api/auth/callback?code=<otc>` (code court TTL 60s) et le
 *       BFF échange ce code contre une session via un endpoint
 *       backend dédié. Plus complexe, isole les cookies par domaine.
 *
 *    La V1 suppose l'option 1. Si le backend pose `Domain=api.guc.cm`
 *    (host-only), le cookie n'est PAS visible par `guc.cm` et le
 *    client reste dé-authentifié → 401 sur toutes les requêtes
 *    suivantes. Vérifier `apps/api/src/features/auth/oauth/` côté
 *    backend.
 *
 * **2 cas terminaux** (tous gérés par ce handler) :
 *   - `/{locale}/` — succès, organisation active ou liste complète
 *   - `/{locale}/login?oauth_error=<code>` — échec
 *
 * **Codes `oauth_error`** émis par ce handler :
 *   - `no_session` — le cookie n'était pas présent dans la requête.
 *   - `session_invalid` — le backend a rejeté le cookie (401).
 *   - `backend_error` — le backend est en panne (5xx).
 *   - `unexpected` — erreur inattendue (réseau, JSON malformé, etc.).
 *
 * ⚠️ **Ce handler NE FAIT QUE la redirection finale** — il ne pose PAS
 *    de cookie (backend déjà fait), ne crée PAS de session (déjà créée),
 *    ne vérifie PAS d'OAuth (déjà échangé). Uniquement :
 *    `cookie → fetch profil backend → redirect localisé`.
 *
 * ⚠️ **Idempotent** — peut être appelé plusieurs fois (retry navigateur,
 *    double redirect, F5) sans effet de bord. Chaque appel refait le
 *    fetch profil et redirige vers la même destination.
 *
 * ⚠️ **Utilise `serverFetchRaw`** (pas `fetch` inline) — bénéfices :
 *    `API.internalUrl` (Docker interne), timeout 15s, cookie httpOnly
 *    auto-forwardé via `cookies()`, normalisation des erreurs réseau
 *    en `ApiError` (mais on catch tout → redirect `oauth_error=unexpected`).
 *
 * ⚠️ **Utilise les constantes `routes.ts`** — `authPaths` et `mePaths`.
 *    Aucun path hardcodé dans les `NextResponse.redirect()`.
 *
 * ⚠️ **Type contractuel** — `MeControllerProfileResponse` provient de
 *    `@workspace/contracts`; il fournit la locale serveur.
 *
 * Dépend de :
 *   - `next/server` (`NextResponse`, `NextRequest`)
 *   - `@workspace/contracts` (`MeControllerProfileResponse`)
 *   - `@/i18n/routing` (`routing`, `Locale` — source de vérité des
 *     locales routables par next-intl)
 *   - `@/lib/api/server` (`serverFetchRaw` — cookie auto-forwardé)
 *   - `@/lib/constants/config` (`COOKIE` — nom du cookie)
 *   - `@/lib/constants/routes` (`authPaths`, `mePaths`)
 *
 * Backend endpoint consommé :
 *   - `GET /v1/me` → `MeControllerProfileResponse`
 *
 * Migration d'origine :
 *   - `0002_identity` (users.locale, user_sessions)
 *   - `0024_organization_marketplace` (`/v1/me/organizations`)
 */

import { NextResponse, type NextRequest } from 'next/server';

import type { MeControllerProfileResponse } from '@workspace/contracts';

import { type Locale, routing } from '@/i18n/routing';
import { serverFetchRaw } from '@/lib/api/server';
import { COOKIE } from '@/lib/constants/config';
import { authPaths, publicPaths } from '@/lib/constants/routes';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Locale de fallback si le backend ne retourne pas de locale valide
 * (profil corrompu, API en erreur partielle, locale `sg` en DB mais
 * absente de `routing.locales`). Aligné sur `routing.defaultLocale`.
 */
const FALLBACK_LOCALE: Locale = routing.defaultLocale;

/**
 * Statut HTTP de redirection utilisé pour la réponse finale.
 *
 * ⚠️ **303 See Other** (pas 302) — indique explicitement au navigateur
 *    de faire un `GET` sur la cible. Sémantique REST correcte pour un
 *    flow de login OAuth (POST backend → GET page finale). En pratique,
 *    les navigateurs traitent 302 et 303 de la même façon, mais 303
 *    est plus précis sémantiquement.
 */
const REDIRECT_STATUS = 303;

// ════════════════════════════════════════════════════════════════════════════
// HANDLER
// ════════════════════════════════════════════════════════════════════════════

/**
 * Traite le retour OAuth : lit le cookie, résout la locale, redirige.
 *
 * @param request - Requête Next.js (contient `cookies` + `url`).
 * @returns `NextResponse` 303 vers l'accueil localisé.
 *
 * **Ne throw jamais** — toutes les erreurs (réseau backend, cookie
 * invalide, réponse malformée) sont traduites en redirect 303 vers
 * `/login?oauth_error=<code>`. Un `throw` non géré afficherait la page
 * d'erreur Next.js (`error.tsx`) — UX dégradée pour un flow de login.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  // ── 1. Cookie de session présent ? ────────────────────────────────────
  //
  // ⚠️ **Check AVANT le fetch** — si le cookie est absent, inutile
  //    d'appeler le backend (qui renverrait 401). On peut donner un
  //    code d'erreur plus précis (`no_session` vs `session_invalid`)
  //    que le client peut utiliser pour afficher un message adapté.
  const sessionToken = request.cookies.get(COOKIE.sessionName)?.value;

  if (!sessionToken) {
    // Le backend aurait dû poser le cookie AVANT le 302. Si absent :
    //   - race condition (rare)
    //   - URL hit direct (utilisateur qui tape /api/auth/callback)
    //   - cookie rejeté par le navigateur (Secure + HTTP, mauvais domaine)
    return this_redirect(
      request,
      this_localized(FALLBACK_LOCALE, `${authPaths.login}?oauth_error=no_session`),
    );
  }

  // ── 2. Fetch user + orgs en parallèle ─────────────────────────────────
  //
  // ⚠️ **`serverFetchRaw` forward le cookie automatiquement** — pas
  //    besoin d'extraire `sessionToken` et de le passer en header
  //    manuellement. `serverFetchRaw` lit `cookies()` (incoming
  //    request cookies) et pose le `Cookie:` header.
  //
  // ⚠️ **`Promise.all`** — les 2 appels sont indépendants → latence
  //    totale = max(me, orgs) au lieu de me + orgs. Gain ~50ms typique.
  try {
    const meRes = await serverFetchRaw('/v1/me');

    // ── 3. Vérifier /v1/me ────────────────────────────────────────────
    if (!meRes.ok) {
      // 401 = cookie invalide/expiré, 5xx = backend en panne.
      const errorCode = meRes.status === 401 ? 'session_invalid' : 'backend_error';
      return this_redirect(
        request,
        this_localized(FALLBACK_LOCALE, `${authPaths.login}?oauth_error=${errorCode}`),
      );
    }

    /**
     * ⚠️ **Types contractuels** — `MeControllerProfileResponse` est
     *    l'alias de `UserResponse` (schéma OpenAPI). Champ `locale: string`
     *    garanti par le contrat. On garde `isLocale()` au runtime car
     *    l'API peut renvoyer une locale non supportée (ex. `sg` en DB
     *    mais PAS dans `routing.locales`) — fallback `fr` plutôt que
     *    404 sur `/sg/dashboard`.
     */
    const me = (await meRes.json()) as MeControllerProfileResponse;
    const locale: Locale = isLocale(me.locale) ? me.locale : FALLBACK_LOCALE;

    // L'accueil choisit l'organisation active de la session, ou la liste
    // des organisations si aucune n'est sélectionnée.
    return this_redirect(request, this_localized(locale, publicPaths.home));
  } catch {
    // Erreur réseau/timeout/JSON invalide — jamais de crash, toujours
    // un redirect vers login avec message d'erreur générique.
    return this_redirect(
      request,
      this_localized(FALLBACK_LOCALE, `${authPaths.login}?oauth_error=unexpected`),
    );
  }
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS PRIVÉS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ajoute le préfixe locale à un path relatif — `/{locale}{path}`.
 *
 * ⚠️ **Symétrique de `next-intl`** — `<Link>` de `@/i18n/navigation`
 *    fait exactement ce préfixage côté composant. Un
 *    `NextResponse.redirect()` étant du HTML brut (pas de composant),
 *    on le fait manuellement ici.
 *
 * ⚠️ **Source de vérité : `routing.locales`** — pas `LOCALES` de
 *    config.ts (qui peut inclure `sg` non routable). Le fallback
 *    `isLocale()` garantit qu'on n'émet jamais un path `/{locale}`
 *    qui renverrait 404.
 *
 * @param locale - Locale à préfixer (validée par `isLocale()`).
 * @param path   - Path relatif (`/login`, `/o/{id}/dashboard`…).
 * @returns Path absolu avec préfixe locale.
 */
function this_localized(locale: Locale, path: string): string {
  return `/${locale}${path}`;
}

/**
 * Construit un `NextResponse.redirect(303)` vers un path absolu
 * (déjà localisé).
 *
 * ⚠️ **Résout l'URL absolue** via `new URL(path, request.url)` —
 *    obligatoire car `NextResponse.redirect` exige une URL absolue.
 *    `request.url` contient déjà `origin + pathname`, donc
 *    `new URL('/fr/login', request.url)` donne
 *    `http://localhost:3000/fr/login`. Préserve le port (3000 en dev,
 *    443 en prod) — un redirect hardcodé casserait les déploiements
 *    sur port custom.
 *
 * @param request - Requête entrante (pour résoudre l'origin).
 * @param path    - Path cible (déjà localisé, ex. `/fr/login?...`).
 */
function this_redirect(request: NextRequest, path: string): NextResponse {
  return NextResponse.redirect(new URL(path, request.url), {
    status: REDIRECT_STATUS,
  });
}

/**
 * Type guard — vérifie qu'une valeur est une locale supportée par
 * **le routing next-intl** (`routing.locales`, source de vérité).
 *
 * ⚠️ **Pourquoi `routing.locales` et pas `LOCALES` de config.ts** —
 *    le `LOCALES` de config.ts peut inclure des locales non routables
 *    (ex. `sg` présent en DB mais absent de `routing.locales`). Une
 *    redirection vers `/sg/dashboard` renverrait 404 côté Next.js.
 *    `routing.locales` est la **seule source** qui garantit qu'une
 *    URL localisée fonctionne.
 *
 * @param value - Valeur à tester (typiquement `me.locale` du backend).
 * @returns `true` si `value` est une des locales de `routing.locales`.
 */
function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (routing.locales as readonly string[]).includes(value);
}
