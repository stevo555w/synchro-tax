/**
 * Rôle : **Helpers partagés par tous les BFF route handlers** (`app/api/**`).
 * Isole les **7 opérations répétitives** de chaque BFF :
 *
 *   1. **`problemResponse()`** — construire une `NextResponse.json` au
 *      format **problem-details RFC 9457** (mimétisme exact du
 *      `ProblemDetailsFilter` backend → le client parse uniformément).
 *   2. **`extractSessionToken()`** — extraire le token d'un en-tête
 *      `Set-Cookie` renvoyé par le backend.
 *   3. **`computeMaxAgeSeconds()`** — calculer `maxAge` depuis
 *      `session.expiresAt` (ISO 8601), avec fallback et plancher.
 *   4. **`setSessionCookie()`** — poser le cookie httpOnly courant et
 *      supprimer l'ancien cookie `auth_token`.
 *   5. **`clearSessionCookie()`** — effacer le cookie courant et
 *      l'ancien `auth_token` après un logout/refresh échoué.
 *   6. **`isMfaRequired()`** — type guard `MfaRequiredResponse`.
 *      Narrowing vers le type **contractuel complet** de
 *      `@workspace/contracts` — le caller accède à TOUS les champs
 *      (`type`, `title`, `status`, `detail`, `code`, `requiresMfa`,
 *      `challengeToken`) sans cast ni `?.`.
 *   7. **`relayBackendResponse()`** — relayer une réponse backend
 *      AS-IS (headers `Set-Cookie` exclus — le client BFF les re-set).
 *
 * ⚠️ **Aucun helper ne fait d'appel réseau** — ils ne manipulent que
 *    des `Response`/`NextResponse` déjà obtenues via `serverFetchRaw`
 *    (voir `@/lib/api/server`). Séparation stricte entre transport
 *    (`serverFetchRaw`) et transformation de réponse (ce fichier).
 *
 * ⚠️ **`@workspace/contracts` = source de vérité des shapes** — le
 *    type `MfaRequiredResponse` est importé directement du contrat
 *    OpenAPI auto-généré. Aucun shape local dupliqué — quand le
 *    backend modifie un champ, `pnpm contracts:all` propage le
 *    changement ici sans toucher au code.
 *
 * ⚠️ **Pas d'import de `@/lib/constants/config`** — les helpers sont
 *    volontairement **paramétrables** (cookieName, isProduction) pour
 *    rester testables unitairement sans mock de config. Le caller
 *    (BFF route) importe `COOKIE` / `APP` et passe les bonnes valeurs.
 *
 * ⚠️ **Server-only explicite** — `import 'server-only'` en tête. Le
 *    module importe `next/server` ET dépend du runtime Node (cookies,
 *    headers). Un import accidentel depuis un Client Component
 *    (`'use client'`) fait échouer le build avec un message clair —
 *    c'est le garde-fou.
 *
 * Dépend de :
 *   - `next/server` (`NextResponse`)
 *   - `@workspace/contracts` (`MfaRequiredResponse` — schéma OpenAPI
 *     auto-généré, source de vérité du shape 401 `auth.mfa_required`)
 *
 * Utilisé par (liste exhaustive — 5 BFF route handlers) :
 *   - `app/api/auth/login/[[...slug]]/route.ts`     → login / loginByOrg
 *   - `app/api/auth/mfa/challenge/route.ts`          → mfaChallenge
 *   - `app/api/auth/logout/route.ts`                 → logout
 *   - `app/api/auth/refresh/route.ts`                → refresh
 *   - `app/api/auth/callback/route.ts`               → OAuth landing
 *
 * ⚠️ **Non utilisé par les endpoints auth DIRECTS** — `register`,
 *    `verify`, `password-reset/*`, `oauth/{authorize,link,unlink}`,
 *    `me/oauth/identities` sont appelés **directement depuis le client**
 *    via `@/features/auth/api/api.ts` (`http.post('/v1/...')`) — pas
 *    de BFF, pas de cookie à manipuler côté frontend (session déjà
 *    établie ou aucun cookie à poser).
 *
 * Migration d'origine : aucune (helpers purs).
 */

import 'server-only';

import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';

export const SESSION_REFRESH_GRACE_SECONDS = 7 * 24 * 60 * 60;
import type { MfaRequiredResponse } from '@workspace/contracts';

/** Cookie de session retiré lors de la migration vers `guc_session`. */
const LEGACY_SESSION_COOKIE_NAMES = ['auth_token'] as const;

function clearLegacySessionCookies(
  response: NextResponse,
  activeCookieName: string,
  isProduction: boolean,
): void {
  for (const cookieName of LEGACY_SESSION_COOKIE_NAMES) {
    if (cookieName === activeCookieName) continue;

    response.cookies.set(cookieName, '', {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  }
}

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Shape problem-details RFC 9457 — mêmes 5 champs que le
 * `ProblemDetailsFilter` backend NestJS. Utilisé par `problemResponse()`
 * pour garantir un mimétisme strict.
 *
 * ⚠️ **Pas de type équivalent dans `@workspace/contracts`** — le
 *    backend NestJS construit dynamiquement le `ProblemDetail` dans le
 *    filtre, sans décorateur `@ApiProperty`. Le contrat OpenAPI ne
 *    documente QUE les réponses 2xx. On définit donc `BffProblem` en
 *    local. Si le backend expose un jour `ProblemDetail` dans OpenAPI,
 *    remplacer par `components['schemas']['ProblemDetail']`.
 */
export interface BffProblem {
  /** URI identifiant le type d'erreur (stable, non traduit). */
  type: string;
  /** Titre court lisible (traduit par le backend). */
  title: string;
  /** Code HTTP de la réponse (400–599). */
  status: number;
  /** Détail lisible (traduit ou message métier spécifique). */
  detail: string;
  /** Code applicatif stable (`bff.invalid_json`, `bff.backend_unreachable`, etc.). */
  code: string;
}

// ════════════════════════════════════════════════════════════════════════════
// PROBLEM RESPONSE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit une `NextResponse.json` au format problem-details RFC 9457.
 *
 * ⚠️ **Mimétisme strict du backend** — les 5 champs (`type`, `title`,
 *    `status`, `detail`, `code`) sont EXACTEMENT ceux produits par
 *    `ProblemDetailsFilter` (NestJS) et attendus par
 *    `@/lib/api/errors.ts` (client). Un BFF qui retourne un format
 *    différent casserait `toApiError()` côté client.
 *
 * @param problem - Objet problem-details complet.
 * @returns `NextResponse` avec le body JSON et le bon status HTTP.
 *
 * @example
 *   return problemResponse({
 *     type: 'https://guc.cm/errors/bad-request',
 *     title: 'Corps de requête invalide',
 *     status: 400,
 *     detail: 'Le body n’est pas un JSON valide.',
 *     code: 'bff.invalid_json',
 *   });
 */
export function problemResponse(problem: BffProblem): NextResponse {
  return NextResponse.json(problem, { status: problem.status });
}

// ════════════════════════════════════════════════════════════════════════════
// SESSION COOKIE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Extrait la valeur d'un cookie depuis un en-tête `Set-Cookie` renvoyé
 * par le backend.
 *
 * ⚠️ **Regex ancrée `(?:^|;\s*)`** — évite le faux positif sur un
 *    cookie dont le nom se termine par le `cookieName` cible (ex.
 *    `not_guc_session` ne doit pas matcher `guc_session`).
 *
 * ⚠️ **Retour `string | null` explicite** — avec
 *    `noUncheckedIndexedAccess`, `match[1]` est `string | undefined`.
 *    On normalise à `null` (sémantique "absent") pour rester cohérent
 *    avec le type de retour.
 *
 * ⚠️ **Pas de gestion `Set-Cookie` multiple** — un en-tête `Set-Cookie`
 *    qui contient PLUSIEURS cookies (`; ` séparés) est rare côté
 *    backend (Fastify en pose un par header). Si le backend change ce
 *    comportement (cookies multiples dans un seul header), adapter avec
 *    `headers.getSetCookie()` (Node 20+).
 *
 * @param setCookieHeader - Valeur brute de `Set-Cookie` (nullable).
 * @param cookieName - Nom exact du cookie (ex. `'guc_session'`).
 * @returns La valeur du token, ou `null` si absent/malformé.
 */
export function extractSessionToken(
  setCookieHeader: string | null,
  cookieName: string,
): string | null {
  if (setCookieHeader === null) return null;
  const pattern = new RegExp(`(?:^|;\\s*)${cookieName}=([^;]+)`);
  const match = setCookieHeader.match(pattern);
  if (match === null) return null;
  const captured: string | undefined = match[1];
  return captured ?? null;
}

/**
 * Calcule la durée de vie du cookie (secondes) à partir de
 * `session.expiresAt` (ISO 8601).
 *
 * ⚠️ **Fallback si `expiresAt` invalide** — si `new Date(iso)` renvoie
 *    `NaN` (payload tronqué, clock skew extrême, format corrompu), on
 *    utilise `fallbackSeconds`. Défense en profondeur : le contrat
 *    `SessionResponseDto` garantit `expiresAt: string` ISO 8601, mais
 *    un backend qui renverrait un format exotique ne doit pas casser
 *    le BFF.
 *
 * ⚠️ **Plancher `Math.max(60, …)`** — si l'horloge frontend est en
 *    avance sur le backend, `expiresAt - now` peut être négatif ou
 *    très petit. Un `maxAge` négatif supprimerait immédiatement le
 *    cookie (→ boucle de login). Plancher = 60 s (assez pour une
 *    requête, pas de boucle).
 *
 * ⚠️ **`Date.now()`** — pas de `new Date()` pour le "now", car
 *    `Date.now()` retourne un timestamp ms direct (pas d'objet). Plus
 *    léger et plus précis.
 *
 * @param expiresAtIso - Date d'expiration ISO 8601 (ex. `'2026-06-02T10:00:00.000Z'`).
 * @param fallbackSeconds - Durée de repli si `expiresAtIso` est invalide. Défaut : 30 j.
 * @returns Durée de vie en secondes, expiration + grâce de récupération (≥ 60).
 */
export function computeMaxAgeSeconds(
  expiresAtIso: string,
  fallbackSeconds: number = 60 * 60 * 24 * 30,
): number {
  const expiresAtMs = new Date(expiresAtIso).getTime();
  if (!Number.isFinite(expiresAtMs)) {
    return fallbackSeconds + SESSION_REFRESH_GRACE_SECONDS;
  }
  const seconds = Math.floor((expiresAtMs - Date.now()) / 1000);
  return Math.max(60, seconds + SESSION_REFRESH_GRACE_SECONDS);
}

/**
 * Pose le cookie httpOnly `guc_session` sur la `NextResponse`.
 *
 * ⚠️ **`secure: isProduction`** — en prod HTTPS uniquement (protection
 *    MITM), en dev localhost HTTP `secure: false` (sinon le navigateur
 *    rejette le cookie silencieusement).
 *
 * ⚠️ **`sameSite: 'lax'`** — envoyé sur navigation top-level cross-site
 *    (OAuth callback → `/`), bloqué sur les `fetch` cross-site
 *    (protection CSRF). Ne PAS passer à `'strict'` (casserait l'OAuth)
 *    ni à `'none'` (nécessiterait `secure: true` systématique et
 *    expose le cookie aux sites tiers).
 *
 * ⚠️ **`httpOnly: true`** — le JS frontend ne peut PAS lire le cookie
 *    (protection XSS). Le token n'est accessible que via les requêtes
 *    HTTP automatiques du navigateur.
 *
 * ⚠️ **`path: '/'`** — envoyé sur toutes les routes du domaine. Ne PAS
 *    restreindre à `/api` (casserait la lecture par les Server
 *    Components qui appellent `cookies()`).
 *
 * @param response - `NextResponse` sur laquelle poser le cookie.
 * @param cookieName - Nom du cookie (ex. `COOKIE.sessionName`).
 * @param token - Valeur du token (extraite via `extractSessionToken`).
 * @param maxAge - Durée de vie en secondes (via `computeMaxAgeSeconds`).
 * @param isProduction - `true` en prod (HTTPS), `false` en dev (HTTP).
 *
 * L'ancien cookie `auth_token` est supprimé pour nettoyer les navigateurs
 * qui le conservent depuis la migration vers `guc_session`.
 */
export function setSessionCookie(
  response: NextResponse,
  cookieName: string,
  token: string,
  maxAge: number,
  isProduction: boolean,
): void {
  response.cookies.set(cookieName, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge,
  });
  clearLegacySessionCookies(response, cookieName, isProduction);
}

/**
 * Efface le cookie httpOnly `guc_session` sur la `NextResponse`.
 *
 * ⚠️ **`maxAge: 0`** — le navigateur supprime immédiatement le cookie.
 *    Le token a déjà été révoqué côté backend (`POST /v1/auth/logout`)
 *    ou a expiré (`POST /v1/auth/refresh` → 401), ceci n'est qu'un
 *    nettoyage côté client.
 *
 * ⚠️ **Attributs cohérents** avec `setSessionCookie()` — `path`,
 *    `secure`, `sameSite` doivent matcher, sinon le navigateur refuse
 *    de supprimer le cookie (le considère comme différent).
 *
 * ⚠️ **Cas d'usage** :
 *      - `POST /api/auth/logout` — succès ou 401 : on efface le cookie
 *        dans les 2 cas (idempotence UX : double-clic logout = OK).
 *      - `POST /api/auth/refresh` — 401 : le token est mort (expiré
 *        ou révoqué), on efface le cookie pour éviter une boucle
 *        "cookie présent mais invalide" → re-login propre.
 *
 * @param response - `NextResponse` sur laquelle effacer le cookie.
 * @param cookieName - Nom du cookie (ex. `COOKIE.sessionName`).
 * @param isProduction - `true` en prod (HTTPS), `false` en dev (HTTP).
 *
 * L'ancien cookie `auth_token` est également supprimé.
 */
export function clearSessionCookie(
  response: NextResponse,
  cookieName: string,
  isProduction: boolean,
): void {
  response.cookies.set(cookieName, '', {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  clearLegacySessionCookies(response, cookieName, isProduction);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Récupère l'identifiant persistant d'appareil du cookie BFF, ou en
 * crée un nouveau si le cookie est absent/invalide.
 */
export function resolveDeviceId(value: string | undefined): string {
  return value && UUID_PATTERN.test(value) ? value : randomUUID();
}

/**
 * Pose l'identifiant d'appareil dans un cookie HttpOnly. Cet identifiant
 * sert uniquement à reconnaître l'appareil et n'autorise aucune session.
 */
export function setDeviceIdCookie(
  response: NextResponse,
  cookieName: string,
  deviceId: string,
  isProduction: boolean,
): void {
  response.cookies.set(cookieName, deviceId, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
}

// ════════════════════════════════════════════════════════════════════════════
// TYPE GUARDS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Type guard — distingue un `MfaRequiredResponse` (MFA requise) d'un
 * `LoginResponse` (session créée).
 *
 * ⚠️ **Narrowing vers le type CONTRACTUEL complet** — la signature
 *    `data is MfaRequiredResponse` (importé de `@workspace/contracts`)
 *    donne accès à **tous** les champs après le `if` :
 *      - `type: string`
 *      - `title: string`
 *      - `status: number`
 *      - `detail: string`
 *      - `code: string`
 *      - `requiresMfa: true`
 *      - `challengeToken: string`
 *    Aucun `?.`, aucun cast côté caller — le contrat OpenAPI est la
 *    source de vérité du shape, ce guard ne fait que le vérifier au
 *    runtime.
 *
 * ⚠️ **Discriminant = `requiresMfa: true`** (préfixe `requires`),
 *    PAS `mfaRequired`. Le backend (`login.use-case.ts`) et le
 *    contrat (`MfaRequiredResponse`) utilisent tous deux
 *    `requiresMfa`. Une version précédente du BFF vérifiait
 *    `mfaRequired` (bug — le type guard retournait toujours `false`).
 *
 * ⚠️ **Fallback par `code`** — si un futur backend renomme
 *    `requiresMfa` (improbable), le type guard reste correct grâce au
 *    check `code === 'auth.mfa_required'`. Défense en profondeur.
 *
 * ⚠️ **`challengeToken` requis** — le contrat le marque non-optionnel
 *    (`challengeToken!: string` dans le DTO). Sans lui, la branche
 *    MFA est inutilisable → le guard retourne `false`.
 *
 * @param data - Donnée brute à narrow (typiquement le body d'une
 *               réponse 401 `auth.mfa_required`).
 * @returns `true` si `data` matche le shape `MfaRequiredResponse`.
 *
 * @example
 *   const data = await backendRes.json();
 *   if (isMfaRequired(data)) {
 *     // data.challengeToken : string — garanti par le contrat
 *     // data.requiresMfa    : true   — discriminant
 *     // data.code           : string — comparable à 'auth.mfa_required'
 *     return relayBackendResponse(backendRes, data);
 *   }
 */
export function isMfaRequired(data: unknown): data is MfaRequiredResponse {
  if (typeof data !== 'object' || data === null) return false;

  // Accès typé aux propriétés du contrat — `Partial<MfaRequiredResponse>`
  // est la façon idiomatique de lire des champs optionnels sur un
  // `unknown` déjà vérifié `object`. Ce n'est PAS un "cast qui contourne
  // la sécurité" — c'est la mécanique standard de narrowing TS, et le
  // `is MfaRequiredResponse` en retour remet le type complet.
  const candidate = data as Partial<MfaRequiredResponse>;

  const hasMfaFlag = candidate.requiresMfa === true;
  const hasCode = candidate.code === 'auth.mfa_required';
  const hasToken = typeof candidate.challengeToken === 'string';

  // Discriminant principal (`requiresMfa`) OU fallback (`code`).
  // Dans les deux cas, `challengeToken` doit être présent.
  return hasToken && (hasMfaFlag || hasCode);
}

// ════════════════════════════════════════════════════════════════════════════
// RELAY BACKEND RESPONSE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Relaie une réponse backend **AS-IS** vers le client BFF.
 *
 * ⚠️ **`Set-Cookie` exclu** — le `Set-Cookie` du backend est posé sur
 *    le domaine backend (`api.guc.cm`). Le navigateur sur `guc.cm`
 *    refuserait cette valeur telle quelle. Le caller DOIT extraire le
 *    token via `extractSessionToken()` et le re-poser via
 *    `setSessionCookie()`. Ce helper ne relaie QUE le status + le body.
 *
 * ⚠️ **Erreurs 4xx/5xx relayées telles quelles** — un 400 (body
 *    invalide), 401 (credentials), 403 (locked) du backend est renvoyé
 *    au navigateur avec le **même status** et le **même body**
 *    (problem-details RFC 9457). Pas de wrap, pas de reformatage.
 *    Le client (`@/lib/api/client.ts`) parse uniformément.
 *
 * ⚠️ **`data: unknown`** — le body relayé peut être n'importe quelle
 *    shape (succès `LoginResponse`, erreur `MfaRequiredResponse`,
 *    problem-details générique…). Le caller qui veut typer le body
 *    doit le faire AVANT (ex. `isMfaRequired(data)` avant de relayer).
 *    Ce helper ne fait que du transport neutre.
 *
 * @param backendRes - Réponse brute du backend (via `serverFetchRaw`).
 * @param data - Body déjà parsé (via `backendRes.json()`).
 * @returns `NextResponse.json` avec le status du backend.
 */
export function relayBackendResponse(backendRes: Response, data: unknown): NextResponse {
  return NextResponse.json(data, { status: backendRes.status });
}
