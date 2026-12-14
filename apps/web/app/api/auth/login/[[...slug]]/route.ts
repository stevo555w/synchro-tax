/**
 * Rôle : **BFF de login** — proxy `POST /api/auth/login` **ET**
 * `POST /api/auth/login/{slug}` vers `POST /v1/auth/login` /
 * `POST /v1/auth/login/{slug}` (backend NestJS).
 *
 * ⚠️ **DEUX SHAPES DE SUCCÈS DISTINCTS** — le retour dépend du path :
 *
 *   - **`POST /v1/auth/login`** (générique, slug absent) →
 *     `LoginResponse` = `{ user, session }`.
 *   - **`POST /v1/auth/login/{slug}`** (org-scoped) →
 *     `LoginWithOrganizationResponse` = `LoginResponse` +
 *     `{ organization, isStaff, isCustomer, needsOnboarding }`.
 *     `LoginWithOrganizationResponse extends LoginResponse`, donc
 *     l'union runtime est `LoginResponse | LoginWithOrganizationResponse`
 *     (TS collapse la sous-classe en `LoginResponse` pour l'accès aux
 *     champs de base, mais le body runtime conserve les 4 champs
 *     supplémentaires).
 *
 * Traite les 3 cas terminaux :
 *   1. **Succès** (200) — le backend a posé `Set-Cookie: guc_session`,
 *      le BFF extrait le token et le re-pose sur le domaine frontend
 *      (le navigateur refuserait un cookie `api.guc.cm`). Le body
 *      exact (`LoginResponse` ou `LoginWithOrganizationResponse`)
 *      est forwardé tel quel.
 *   2. **MFA requise** (401 `MfaRequiredResponse`) — relaie tel quel,
 *      AUCUN cookie. Le client lit `err.problem.challengeToken` et
 *      redirige vers `/mfa?token=<challengeToken>` (hook `use-login`).
 *   3. **Erreur backend** (4xx/5xx) — relaie tel quel, AUCUN cookie.
 *
 * ⚠️ **Locale** — relaie l'en-tête `Accept-Language` du navigateur au
 *    backend pour que ses problem-details utilisent la langue de la page.
 *
 * ⚠️ **Optional catch-all `[[...slug]]`** — 1 fichier gère les 2 routes :
 *      - `/api/auth/login`          → `params.slug === undefined`
 *      - `/api/auth/login/acme-cm`  → `params.slug === ['acme-cm']`
 *
 * ⚠️ **Narrowing runtime du `data`** — après `isMfaRequired(data)` et
 *    `!backendRes.ok`, `data` est typé
 *    `LoginResponse | LoginWithOrganizationResponse`. L'accès à
 *    `data.session.expiresAt` fonctionne sur les 2 (sous-classe). Si
 *    on avait besoin des champs org-scoped (`organization`, `isStaff`,
 *    etc.), un `if (slug !== undefined)` avec un `'needsOnboarding' in data`
 *    permettrait de narrow davantage. Pas nécessaire ici — le BFF ne
 *    fait QUE forward `data` tel quel dans `NextResponse.json()`.
 *
 * ⚠️ **Réutilise `serverFetchRaw`** (`@/lib/api/server`) — pas de `fetch`
 *    inline. Bénéfices : URL interne Docker, timeout dédié au login,
 *    `cache: 'no-store'`, normalisation `ApiError`, `Idempotency-Key`
 *    UUID v4 auto sur POST.
 *
 * ⚠️ **Réutilise `bff.ts`** — `problemResponse`, `extractSessionToken`,
 *    `computeMaxAgeSeconds`, `setSessionCookie`, `isMfaRequired`,
 *    `relayBackendResponse`. Aucun helper inline (DRY).
 *
 * ⚠️ **Order of checks** — `isMfaRequired(data)` AVANT
 *    `!backendRes.ok`. Le backend actuel renvoie 401 pour MFA requise,
 *    donc `!backendRes.ok` couvrirait le cas. Mais un futur backend
 *    qui renverrait 200 + `requiresMfa: true` (changement de
 *    sémantique) serait correctement géré par ce check préventif :
 *    sans lui, le BFF tenterait de poser un cookie inexistant
 *    (502 `missing_session_cookie` au lieu du 200 MFA attendu).
 *
 * ⚠️ **Pas de validation Zod côté BFF** — le backend valide déjà avec
 *    `LoginSchema` (`ZodValidationPipe`). Dupliquer créerait un drift
 *    silencieux. Le BFF ne fait QUE forward.
 *
 * ⚠️ **`encodeURIComponent(slug)`** — path traversal protection
 *    (`../admin` ne peut pas remonter la hiérarchie backend).
 *
 * Dépend de :
 *   - `next/server` (`NextResponse`, `NextRequest`)
 *   - `@workspace/contracts` (`AuthControllerLoginEndpointBody`,
 *     `AuthControllerLoginEndpointResponse` = `LoginResponse`,
 *     `LoginWithOrganizationResponse` — shape org-scoped,
 *     `MfaRequiredResponse` — 401 MFA)
 *   - `@/lib/api/bff` (6 helpers : `problemResponse`,
 *     `extractSessionToken`, `computeMaxAgeSeconds`, `setSessionCookie`,
 *     `isMfaRequired`, `relayBackendResponse`)
 *   - `@/lib/api/server` (`serverFetchRaw`)
 *   - `@/lib/constants/config` (`APP`, `COOKIE`)
 *
 * Backend consommés :
 *   - `POST /v1/auth/login`         → `LoginResponse`               | `MfaRequiredResponse`
 *   - `POST /v1/auth/login/{slug}`  → `LoginWithOrganizationResponse` | `MfaRequiredResponse`
 *                                     (= `LoginResponse` + `organization` + `isStaff`
 *                                      + `isCustomer` + `needsOnboarding`)
 *
 * ⚠️ **Shapes différents au retour** — `LoginWithOrganizationResponse`
 *    étend `LoginResponse` avec 4 champs org-scoped. Le BFF forward le
 *    shape EXACT renvoyé par le backend (pas d'uniformisation). Le
 *    typage union permet au caller (frontend) de narrow correctement :
 *    - `authApi.login()`      → `LoginResponse` ;
 *    - `authApi.loginByOrg()` → `LoginWithOrganizationResponse`.
 *
 * Migration d'origine : `0002_identity` (users, user_sessions,
 *   organizations, organization_memberships, business_parties).
 */

import { NextResponse, type NextRequest } from 'next/server';

import type {
  AuthControllerLoginEndpointBody,
  AuthControllerLoginEndpointResponse,
  LoginWithOrganizationResponse,
  MfaRequiredResponse,
} from '@workspace/contracts';

import {
  computeMaxAgeSeconds,
  extractSessionToken,
  isMfaRequired,
  problemResponse,
  relayBackendResponse,
  resolveDeviceId,
  setDeviceIdCookie,
  setSessionCookie,
} from '@/lib/api/bff';
import { serverFetchRaw } from '@/lib/api/server';
import { APP, COOKIE } from '@/lib/constants/config';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Union du body de réponse du BFF login — 3 shapes possibles selon le
 * path et le résultat backend.
 *
 * ⚠️ **Narrowing automatique** — TypeScript distingue les 3 cas via
 *    les guards `isMfaRequired()` (narrow vers `MfaRequiredResponse`)
 *    et `!backendRes.ok` (early-return sur erreur). Après les 2
 *    checks, `data` est typé `LoginResponse | LoginWithOrganizationResponse`
 *    et `.session.expiresAt` est accessible sur les 2 (sous-classe).
 *
 * ⚠️ **`LoginWithOrganizationResponse` étend `LoginResponse`** — au
 *    niveau type, TS collapse l'union vers `LoginResponse` (accès de
 *    base). Au niveau runtime, les 4 champs org-scoped
 *    (`organization`, `isStaff`, `isCustomer`, `needsOnboarding`)
 *    sont PRÉSENTS si `slug` était fourni. Le caller qui veut les
 *    exploiter doit soit `narrow` par `slug`, soit passer par
 *    `authApi.loginByOrg()` (typé `LoginWithOrganizationResponse`).
 */
type LoginResponse =
  AuthControllerLoginEndpointResponse | LoginWithOrganizationResponse | MfaRequiredResponse;

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Durée de repli du cookie (30 j + grâce de récupération) — utilisée
 * UNIQUEMENT si `session.expiresAt` est absent/malformé.
 */
const SESSION_FALLBACK_MAX_AGE_S = 60 * 60 * 24 * 30;

// ════════════════════════════════════════════════════════════════════════════
// HANDLER
// ════════════════════════════════════════════════════════════════════════════

/**
 * Traite une demande de login (générique OU org-scoped).
 *
 * ⚠️ **Retour variable selon `slug`** :
 *   - `slug === undefined` → body succès = `LoginResponse` ;
 *   - `slug !== undefined` → body succès = `LoginWithOrganizationResponse`
 *     (superset de `LoginResponse`).
 *   Le typage du handler reste `Promise<NextResponse>` — le body exact
 *   est opaque pour Next.js (retourné via `NextResponse.json(data)`).
 *   Le caller (hook `use-login` ou `authApi.loginByOrg`) narrow au
 *   call site.
 *
 * @param request - Requête Next.js entrante (body JSON
 *                  `AuthControllerLoginEndpointBody`).
 * @param context - Params Next.js (App Router) :
 *                  `{ params: Promise<{ slug?: string[] }> }`.
 * @returns `NextResponse` :
 *   - **200 + `LoginResponse` + `Set-Cookie`** si succès générique.
 *   - **200 + `LoginWithOrganizationResponse` + `Set-Cookie`** si succès
 *     org-scoped.
 *   - **401 + `MfaRequiredResponse`** si MFA requise (pas de cookie).
 *   - **4xx / 5xx + problem-details** si erreur backend (relayé AS-IS).
 *   - **400 `bff.invalid_json`** si body non-JSON.
 *   - **502 `bff.backend_unreachable`** si backend injoignable.
 *   - **502 `bff.invalid_backend_response`** si backend retourne une
 *     réponse illisible.
 *   - **502 `bff.missing_session_cookie`** si backend 200 sans
 *     `Set-Cookie` (bug backend — ne devrait jamais arriver).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug?: string[] }> },
): Promise<NextResponse> {
  // ── 0. Résoudre le slug (path param optionnel) ───────────────────────
  //
  // ⚠️ **`slug` influe sur 2 choses** :
  //    1. le path backend (`/v1/auth/login` vs `/v1/auth/login/{slug}`) ;
  //    2. la SHAPE de succès attendue (`LoginResponse` vs
  //       `LoginWithOrganizationResponse`). Voir JSDoc du handler.
  const { slug: slugSegments } = await params;
  const slug = slugSegments?.[0];

  // ── 1. Parser le body (rejet local si malformé) ──────────────────────
  let body: AuthControllerLoginEndpointBody;
  try {
    body = (await request.json()) as AuthControllerLoginEndpointBody;
  } catch {
    return problemResponse({
      type: 'https://guc.cm/errors/bad-request',
      title: 'Corps de requête invalide',
      status: 400,
      detail: 'Le body n’est pas un JSON valide.',
      code: 'bff.invalid_json',
    });
  }

  const deviceId = resolveDeviceId(request.cookies.get(COOKIE.deviceIdName)?.value);

  // ── 2. Forward au backend via serverFetchRaw ─────────────────────────
  //
  // ⚠️ **`encodeURIComponent(slug)`** — path traversal protection :
  //    un slug `../admin` deviendrait `..%2Fadmin` côté backend (404
  //    au lieu d'une remontée de hiérarchie).
  const backendPath = slug ? `/v1/auth/login/${encodeURIComponent(slug)}` : '/v1/auth/login';
  const acceptLanguage = request.headers.get('accept-language');
  const userAgent = request.headers.get('user-agent');

  let backendRes: Response;
  try {
    backendRes = await serverFetchRaw(backendPath, {
      method: 'POST',
      body,
      timeoutMs: 60_000,
      headers: {
        'X-Device-Id': deviceId,
        ...(acceptLanguage ? { 'Accept-Language': acceptLanguage } : {}),
        ...(userAgent ? { 'User-Agent': userAgent.slice(0, 512) } : {}),
      },
    });
  } catch {
    return problemResponse({
      type: 'https://guc.cm/errors/bad-gateway',
      title: 'Backend injoignable',
      status: 502,
      detail:
        'Le service d’authentification est temporairement indisponible. ' +
        'Réessayez dans quelques instants.',
      code: 'bff.backend_unreachable',
    });
  }

  // ── 3. Parser la réponse backend (union des 3 shapes) ────────────────
  //
  // ⚠️ **Cast vers `LoginBffResponse`** — le backend garantit une des
  //    3 shapes, mais on défend avec un try/catch pour les proxies
  //    mal configurés qui retourneraient du HTML/XML. Le runtime
  //    shape est vérifié juste après par `isMfaRequired` + `!ok`.
  let data: LoginResponse;
  try {
    data = (await backendRes.json()) as LoginResponse;
  } catch {
    return problemResponse({
      type: 'https://guc.cm/errors/bad-gateway',
      title: 'Réponse backend invalide',
      status: 502,
      detail: 'Le service d’authentification a renvoyé une réponse illisible.',
      code: 'bff.invalid_backend_response',
    });
  }

  // ── 4. MFA requise — relayer AS-IS, AUCUN cookie ─────────────────────
  //
  // ⚠️ **Narrow : `data` devient `MfaRequiredResponse`** — le type
  //    guard vérifie `requiresMfa === true && challengeToken: string`
  //    (+ fallback `code === 'auth.mfa_required'`). Les champs du
  //    `MfaRequiredResponse` sont accessibles sans `?.` après le `if`.
  //
  // ⚠️ **Check AVANT `!backendRes.ok`** — sans ça, un futur backend qui
  //    renverrait 200 + `requiresMfa: true` tomberait dans le mauvais
  //    branch et tenterait de poser un cookie inexistant (502
  //    `missing_session_cookie` au lieu du 200 MFA attendu).
  if (isMfaRequired(data)) {
    const response = relayBackendResponse(backendRes, data);
    setDeviceIdCookie(response, COOKIE.deviceIdName, deviceId, APP.isProduction);
    return response;
  }

  // ── 5. Erreur backend — relayer AS-IS, AUCUN cookie ──────────────────
  //
  // ⚠️ Après `isMfaRequired` false, `data` est
  //    `LoginResponse | LoginWithOrganizationResponse`. Un `!ok`
  //    signifie que le backend a renvoyé une erreur (400/401/403/404/5xx)
  //    dont le body est un problem-details — on le relaie tel quel.
  if (!backendRes.ok) {
    return relayBackendResponse(backendRes, data);
  }

  // ── 6. Succès — extraire le cookie et re-poser sur le frontend ───────
  //
  // ⚠️ **`data` ici** — TS sait que c'est
  //    `LoginResponse | LoginWithOrganizationResponse`. Les 2 exposent
  //    `.session.expiresAt` (la sous-classe hérite du champ). Un
  //    `narrow` supplémentaire serait nécessaire pour accéder à
  //    `.organization` / `.isStaff` / `.isCustomer` / `.needsOnboarding`
  //    (mais pas nécessaire : on relaie `data` tel quel).
  //
  // ⚠️ **Si `slug` fourni** — le body contiendra les 4 champs
  //    org-scoped, MAIS TypeScript ne le sait pas statiquement ici
  //    (l'union est opaque). Le caller (`authApi.loginByOrg`) est
  //    typé `Promise<LoginWithOrganizationResponse>` — c'est au
  //    call site que le narrowing se fait.
  const token = extractSessionToken(backendRes.headers.get('set-cookie'), COOKIE.sessionName);
  if (!token) {
    return problemResponse({
      type: 'https://guc.cm/errors/bad-gateway',
      title: 'Cookie de session manquant',
      status: 502,
      detail: 'Le backend n’a pas émis de cookie de session. Contactez le support.',
      code: 'bff.missing_session_cookie',
    });
  }

  const maxAge = computeMaxAgeSeconds(data.session.expiresAt, SESSION_FALLBACK_MAX_AGE_S);
  const response = NextResponse.json(data, { status: 200 });
  setSessionCookie(response, COOKIE.sessionName, token, maxAge, APP.isProduction);
  setDeviceIdCookie(response, COOKIE.deviceIdName, deviceId, APP.isProduction);
  return response;
}
