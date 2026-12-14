/**
 * Rôle : Client HTTP **côté serveur** (Server Components, Server
 * Actions, BFF route handlers) — wrapper `fetch` typé au-dessus de
 * l'API NestJS. **Équivalent de `client.ts` pour le runtime Node.js**,
 * mais avec :
 *   - lecture du cookie httpOnly via `cookies()` (impossible côté browser) ;
 *   - URL interne Docker (`API.internalUrl`), pas l'URL publique ;
 *   - redirection 401 automatique vers `/{locale}/login` ;
 *   - `cache: 'no-store'` par défaut (pas de cache RSC accidentel).
 *
 * 2 fonctions exposées :
 *
 *   1. **`serverRequest<T>`** (haut niveau) — pour Server Components
 *      et Server Actions. Auto-redirect 401, cache `no-store`,
 *      cookie auto-forward, body parsé, `ApiError` normalisée.
 *
 *   2. **`serverFetchRaw`** (bas niveau) — pour les **BFF route
 *      handlers** (`app/api/*`) qui doivent accéder au `Response`
 *      brut (Set-Cookie headers). Pas de redirect 401, pas de parse
 *      auto, laisse le caller lire `.ok`, `.status`, `.headers`, `.json()`.
 *
 * ⚠️ **2 contextes d'utilisation, 1 seul fichier** — contrairement à
 *    `client.ts` (browser-only), `server.ts` est utilisé par :
 *      - **Server Components** → `serverRequest<T>` (redirectOn401: true) ;
 *      - **Server Actions** → `serverRequest<T>` (idem) ;
 *      - **BFF routes `login` / `logout` / `refresh`** → `serverFetchRaw`
 *        (besoin du `Set-Cookie` brut) ;
 *      - **BFF route `callback`** → `serverFetchRaw` + check `.ok` manuel,
 *        OU `serverRequest<T>` avec `redirectOn401: false` + catch
 *        `isUnauthorized`.
 *
 * ⚠️ **`cookies()` est async (Next.js 15+)** — `await cookies()` avant
 *    lecture. Chaque `executeServerRequest` awaits une fois (coût
 *    négligeable, `cookies()` lit un cache par requête).
 *
 * ⚠️ **Cookie auto-forward** — `guc_session` est lu depuis `cookies()`
 *    et posé dans le header `Cookie:` de la requête backend. Sans ça,
 *    tous les endpoints authentifiés renvoient 401 (le serveur Node
 *    n'a PAS de notion de "credentials: include" — c'est browser-only).
 *
 * ⚠️ **`API.internalUrl` — impératif** — on utilise l'URL interne
 *    Docker (`http://guc-api:3001`) et NON l'URL publique
 *    (`https://api.guc.cm`). Économise la sortie TLS + latence
 *    réseau interne. En dev, `API.internalUrl` fallback sur `API.url`
 *    (localhost) — transparent.
 *
 * ⚠️ **Redirection 401 via `redirect()`** — en cas de 401 et
 *    `redirectOn401 !== false`, `redirect()` de `next/navigation`
 *    lance un `NEXT_REDIRECT` (throw synchrone). Le flow serveur est
 *    arrêté net, Next.js émet la 302. **Le caller NE DOIT PAS
 *    catcher** cette erreur dans un `try/catch` générique — sinon
 *    la redirection serait transformée en toast d'erreur.
 *    Pattern correct :
 *    ```tsx
 *    try { const data = await serverRequest(...); }
 *    catch (raw) {
 *      if (isNextControlFlowError(raw)) throw raw; // ← impératif
 *      return <ErrorView error={toApiError(raw)} />;
 *    }
 *    ```
 *
 * ⚠️ **`redirectOn401: false` pour les BFF** — un BFF `login` qui
 *    reçoit 401 du backend doit RELAYER le 401 au client (pas
 *    rediriger côté serveur — la 302 serait vue par le fetch client
 *    et non par le browser). Les BFF routes passent
 *    `redirectOn401: false` (ou utilisent `serverFetchRaw` qui ne
 *    redirige jamais).
 *
 * ⚠️ **Pas de `credentials: 'include'`** — non applicable côté serveur.
 *    Le cookie est transmis par `Cookie:` header, pas par
 *    `credentials`. Inclure `credentials` serait ignoré par Node
 *    `fetch` (no-op).
 *
 * ⚠️ **Pas de `cache()` React** — pas de déduplication automatique.
 *    `cache: 'no-store'` empêche le cache Next.js data cache, mais
 *    React `cache()` (dedupe entre Server Components) n'est PAS
 *    appliqué ici. Si vous voulez dédupliquer, wrappez côté caller :
 *    ```tsx
 *    const getMe = cache(() => serverRequest<MeResponse>('/v1/me'));
 *    ```
 *    Sinon chaque appel = 1 HTTP call.
 *
 * ⚠️ **Timeout 15 s par défaut** — `AbortSignal.timeout(15_000)`
 *    identique à `client.ts`. Aligné sur le P99 backend. Les retries
 *    GET ne s'appliquent pas aux requêtes interrompues par timeout.
 *
 * ⚠️ **Body `string` — Content-Type à fournir** — idem `client.ts`.
 *    Un `string` en body → `text/plain`. Pour du JSON pré-sérialisé,
 *    passer `headers: { 'Content-Type': 'application/json' }` ou
 *    passer un objet (auto-sérialisé).
 *
 * ⚠️ **Retries réseau limités sur GET** — les erreurs de connexion et
 *    les statuts 502/503/504 sont retentés deux fois avec un délai
 *    progressif. Les mutations et les erreurs applicatives ne sont
 *    jamais retentées.
 *
 * Dépend de :
 *   - `next/headers` (`cookies`)
 *   - `next/navigation` (`redirect`)
 *   - `@/i18n/routing` (`routing`, `Locale` — pour la locale de redirect)
 *   - `@/lib/constants/config` (`API.internalUrl`, `COOKIE.sessionName`)
 *   - `@/lib/api/errors` (`ApiError`, `ProblemDetail`, `toApiError`)
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/`**`/page.tsx` — Server Components (données)
 *   - `app/[locale]/(app)/`**`/actions.ts` — Server Actions (mutations)
 *   - `app/api/auth/login/[[...slug]]/route.ts` — BFF (serverFetchRaw)
 *   - `app/api/auth/logout/route.ts` — BFF (serverFetchRaw)
 *   - `app/api/auth/refresh/route.ts` — BFF (serverFetchRaw)
 *   - `app/api/auth/callback/route.ts` — BFF (serverFetchRaw ou
 *     serverRequest redirectOn401:false)
 *   - `lib/auth/session.ts` — `fetchMe` (server variant)
 *
 */

import 'server-only';

import { cookies, headers as requestHeaders } from 'next/headers';
import { redirect } from 'next/navigation';

import { routing, type Locale } from '@/i18n/routing';
import { API, COOKIE } from '@/lib/constants/config';

import { ApiError, parseRetryAfterMs, type ProblemDetail, toApiError } from './errors';
import { newIdempotencyKey } from '@/lib/utils/id';
import { buildApiUrl, type QueryValue } from './query';

export type { ApiPage, CursorPage } from './pagination';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/** Verbes HTTP supportés par `serverRequest()`. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Valeur scalaire acceptée dans `query`. */
export type { QueryValue } from './query';

/**
 * Options de `serverRequest()` / `serverFetchRaw()`.
 *
 * ⚠️ **`credentials` volontairement omis** — non applicable côté
 *    serveur (le cookie est transmis par header `Cookie`, pas par
 *    `credentials: 'include'`).
 *
 * ⚠️ **`locale`** — transmis au backend dans `Accept-Language` ;
 *    utilisé aussi par `serverRequest<T>` pour la redirection 401.
 *    `serverFetchRaw` conserve la locale, mais ne redirige jamais.
 *
 * ⚠️ **`redirectOn401`** — uniquement pour `serverRequest<T>`.
 *    `serverFetchRaw` retourne la réponse brute sans rediriger.
 */
export interface ServerRequestOptions extends Omit<RequestInit, 'body' | 'method' | 'credentials'> {
  /** Body — auto-sérialisé (JSON si objet, raw si FormData/Blob/string). */
  body?: unknown;
  /** Query params sérialisés et ajoutés à l'URL (skip undefined/null). */
  query?: Record<string, QueryValue>;
  /** Méthode HTTP (défaut : `GET`). */
  method?: HttpMethod;
  /** Idempotency-Key (auto-généré pour toute mutation si absent). */
  idempotencyKey?: string;
  /** Timeout en ms (défaut : 15 000). Ignoré si `signal` fourni. */
  timeoutMs?: number;
  /**
   * Locale de la page courante, transmise au backend via
   * `Accept-Language`. Utilisée aussi pour la redirection 401.
   */
  locale?: Locale;
  /**
   * Redirige sur 401 (défaut : `true`).
   * Passer `false` pour les BFF routes qui doivent relayer le 401.
   * Ignoré par `serverFetchRaw` (jamais de redirection).
   */
  redirectOn401?: boolean;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Timeout par défaut (15 s) — aligné sur `client.ts` et sur le P99
 * backend (< 5 s pour 99,9 % des endpoints).
 */
export const DEFAULT_TIMEOUT_MS = 15_000;

const GET_RETRY_DELAYS_MS = [500, 1_000] as const;
const RETRYABLE_GET_STATUSES = new Set([502, 503, 504]);

/**
 * Méthodes mutantes — utilisées pour :
 *   - set `cache: 'no-store'` par défaut ;
 *   - générer l'`Idempotency-Key` sur toute mutation.
 */
const MUTATION_METHODS: ReadonlySet<HttpMethod> = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Construit l'URL complète avec query string.
 *
 * ⚠️ **`API.internalUrl`** — URL interne Docker (`http://guc-api:3001`),
 *    pas l'URL publique. Cf. JSDoc du fichier.
 *
 * ⚠️ **Paths absolus préservés** — si `path` commence par `http(s)://`,
 *    utilisé tel quel.
 *
 * ⚠️ **Skip `undefined` / `null`** — évite `?cursor=undefined`.
 */
function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  return buildApiUrl(path, API.internalUrl, query);
}

/**
 * Détecte un body qui ne doit PAS être JSON-sérialisé.
 *
 * ⚠️ **Node fetch supporte** `FormData`, `URLSearchParams`, `Blob`,
 *    `ArrayBuffer`, `ReadableStream` nativement — `Content-Type` posé
 *    par le caller (ou déduit). Ne PAS forcer `application/json`.
 */
function isRawBody(body: unknown): body is BodyInit {
  if (typeof body === 'string') return true;
  if (typeof FormData !== 'undefined' && body instanceof FormData) return true;
  if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return true;
  if (typeof Blob !== 'undefined' && body instanceof Blob) return true;
  if (typeof ArrayBuffer !== 'undefined' && body instanceof ArrayBuffer) return true;
  if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) return true;
  return false;
}

/**
 * Prépare `url` + `RequestInit` (sans exécuter la requête).
 *
 * ⚠️ **Async** — car `cookies()` est async (Next.js 15+).
 *
 * ⚠️ **Cookie auto-forward** — `guc_session` lu depuis `cookies()`
 *    et posé dans `Cookie:` header. Si absent (user anonyme), pas
 *    de header `Cookie` — login/register fonctionnent normalement.
 *
 * ⚠️ **Content-Type auto UNIQUEMENT pour body objet non-raw** —
 *    FormData/URLSearchParams/Blob/string gèrent leur propre
 *    Content-Type.
 */
async function prepareServerRequest(
  path: string,
  options: ServerRequestOptions,
): Promise<{ url: string; init: RequestInit }> {
  const method: HttpMethod = options.method ?? 'GET';
  const isMutation = MUTATION_METHODS.has(method);
  const url = buildUrl(path, options.query);

  // ── Cookie : lire guc_session via next/headers ────────────────────────
  const cookieStore = await cookies();
  const incomingHeaders = await requestHeaders();
  const sessionToken = cookieStore.get(COOKIE.sessionName)?.value;

  // ── Headers ────────────────────────────────────────────────────────────
  const headers = new Headers(options.headers);

  if (sessionToken) {
    headers.set('Cookie', `${COOKIE.sessionName}=${sessionToken}`);
  }

  if (!headers.has('Accept-Language')) {
    const locale = options.locale ?? incomingHeaders.get('accept-language');
    if (locale) headers.set('Accept-Language', locale);
  }

  // Content-Type : seulement pour body objet non-raw (JSON).
  const rawBody = options.body !== undefined && isRawBody(options.body);
  if (options.body !== undefined && !rawBody && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  // Accept JSON par défaut.
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  // Le backend exige une clé sur chaque mutation authentifiée.
  if (isMutation && !headers.has('Idempotency-Key')) {
    headers.set('Idempotency-Key', options.idempotencyKey ?? newIdempotencyKey());
  }

  // ── Body ───────────────────────────────────────────────────────────────
  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    body = rawBody ? (options.body as BodyInit) : JSON.stringify(options.body);
  }

  // ── Signal (caller-supplied OU timeout par défaut) ────────────────────
  const signal = options.signal ?? AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  // ── Cache : no-store par défaut (Server Components dynamiques) ────────
  const cache = options.cache ?? 'no-store';

  // ── RequestInit final ──────────────────────────────────────────────────
  return {
    url,
    init: {
      ...options,
      method,
      headers,
      body,
      signal,
      cache,
      // `credentials` : non applicable côté serveur — omis volontairement.
    },
  };
}

/**
 * Lance la requête `fetch` et normalise les erreurs réseau/timeout
 * en `ApiError`.
 *
 * ⚠️ **Ne gère PAS les erreurs HTTP** — un 4xx/5xx est un `Response`
 *    normal. Le caller vérifie `response.ok` (ou `throwIfNotOk`).
 */
async function executeServerRequest(
  path: string,
  options: ServerRequestOptions,
): Promise<Response> {
  const canRetry = (options.method ?? 'GET') === 'GET' && options.signal === undefined;

  for (let attempt = 0; ; attempt += 1) {
    const { url, init } = await prepareServerRequest(path, options);

    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (raw) {
      const isNetworkError = raw instanceof TypeError && /fetch|network/i.test(raw.message);
      if (canRetry && isNetworkError && attempt < GET_RETRY_DELAYS_MS.length) {
        const delayMs = GET_RETRY_DELAYS_MS[attempt];
        if (delayMs === undefined) throw toApiError(raw);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      // ⚠️ toApiError re-throw NEXT_REDIRECT / NEXT_NOT_FOUND if present.
      throw toApiError(raw);
    }

    if (
      canRetry &&
      RETRYABLE_GET_STATUSES.has(response.status) &&
      attempt < GET_RETRY_DELAYS_MS.length
    ) {
      const delayMs = GET_RETRY_DELAYS_MS[attempt];
      if (delayMs === undefined) return response;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      continue;
    }

    return response;
  }
}

// ════════════════════════════════════════════════════════════════════════════
// API PUBLIQUE — serverRequest (haut niveau)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Requête HTTP typée **côté serveur** — pour Server Components et
 * Server Actions. Auto-redirect 401, cookie auto-forward, body parsé.
 *
 * ⚠️ **Redirection 401** — si `response.status === 401` et
 *    `redirectOn401 !== false`, lance `redirect('/{locale}/login')`
 *    qui **throw** `NEXT_REDIRECT`. Le caller NE DOIT PAS catcher
 *    cette erreur dans un `try/catch` générique. Voir
 *    `isNextControlFlowError`.
 *
 * ⚠️ **`redirectOn401: false`** — pour les BFF routes qui doivent
 *    relayer le 401 au client (voir `serverFetchRaw`, plus simple).
 *
 * @typeParam T - Type attendu de la réponse (dérivé d'un schéma
 *                `@workspace/contracts`).
 *
 * @param path - Chemin relatif (`/v1/...`) ou URL absolue.
 * @param options - Options (body, query, method, locale, redirectOn401…).
 *
 * @returns La réponse parsée (`T`), ou `undefined as T` si 204/205/vide.
 *
 * @throws `ApiError` sur réseau/timeout/4xx/5xx (sauf 401 avec
 *         `redirectOn401 !== false` → `NEXT_REDIRECT`).
 *
 * @example Server Component — charger le profil
 *   ```tsx
 *   // app/[locale]/(app)/me/page.tsx
 *   export default async function Page() {
 *     const me = await serverRequest<MeControllerProfileResponse>('/v1/me');
 *     return <ProfileView user={me} />;
 *   }
 *   ```
 *
 * @example Server Action — créer une facture
 *   ```ts
 *   // features/invoicing/actions.ts
 *   'use server';
 *   export async function createInvoice(input: CreateInvoiceInput) {
 *     return serverRequest<CreateInvoiceResponse>(
 *       '/v1/invoicing/invoices',
 *       { method: 'POST', body: input },
 *     );
 *   }
 *   ```
 *
 * @example BFF — relayer 401 sans rediriger
 *   ```ts
 *   // app/api/auth/callback/route.ts
 *   try {
 *     const me = await serverRequest<MeControllerProfileResponse>(
 *       '/v1/me',
 *       { redirectOn401: false },
 *     );
 *   } catch (err) {
 *     if (isUnauthorized(err)) {
 *       // rediriger vers /login?oauth_error=session_invalid
 *     }
 *   }
 *   ```
 */
export async function serverRequest<T>(
  path: string,
  options: ServerRequestOptions = {},
): Promise<T> {
  const response = await executeServerRequest(path, options);

  // ── 401 → redirect (sauf opt-out explicite) ───────────────────────────
  //
  // ⚠️ `redirect()` throw NEXT_REDIRECT — propagé tel quel au caller.
  // ⚠️ Doit être AVANT le parse (sinon on parse une body 401 vide).
  if (response.status === 401 && options.redirectOn401 !== false) {
    const locale = options.locale ?? routing.defaultLocale;
    redirect(`/${locale}/login`);
  }

  // ── Réponse vide ──────────────────────────────────────────────────────
  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }
  const contentLength = response.headers.get('Content-Length');
  if (contentLength === '0') {
    return undefined as T;
  }

  // ── Parse selon Content-Type ──────────────────────────────────────────
  const contentType = response.headers.get('Content-Type') ?? '';
  let data: unknown;

  try {
    if (
      contentType.includes('application/problem+json') ||
      contentType.includes('application/json')
    ) {
      data = await response.json();
    } else if (contentType.includes('text/')) {
      data = await response.text();
    } else if (
      contentType.includes('application/octet-stream') ||
      contentType.includes('application/pdf') ||
      contentType.startsWith('image/') ||
      contentType.startsWith('video/') ||
      contentType.startsWith('audio/')
    ) {
      data = await response.blob();
    } else {
      const text = await response.text();
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
  } catch (raw) {
    throw toApiError(raw);
  }

  // ── Erreurs HTTP (non-2xx, non-401) ───────────────────────────────────
  if (!response.ok) {
    throw new ApiError(
      typeof data === 'object' &&
        data !== null &&
        'type' in data &&
        'title' in data &&
        'status' in data
        ? (data as ProblemDetail)
        : {
            type: 'about:blank',
            title: response.statusText || `HTTP ${response.status}`,
            status: response.status,
          },
      parseRetryAfterMs(response.headers.get('Retry-After')),
    );
  }

  return data as T;
}

// ════════════════════════════════════════════════════════════════════════════
// API PUBLIQUE — serverFetchRaw (bas niveau, BFF)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variante **bas niveau** — retourne le `Response` brut sans parser
 * ni rediriger. Conçue pour les **BFF route handlers**
 * (`app/api/*`) qui doivent accéder aux **headers de réponse**
 * (`Set-Cookie`) ou relayer le statut HTTP tel quel.
 *
 * ⚠️ **Différence avec `serverRequest`** :
 *      - PAS de redirection 401 (le caller gère) ;
 *      - PAS de parse body (le caller fait `.json()` / `.text()`) ;
 *      - PAS de throw sur non-2xx (le caller fait `if (!res.ok)`) ;
 *      - **Cookie auto-forward** conservé (l'incoming `guc_session`
 *        est transmis au backend — utile pour `logout` / `refresh`) ;
 *      - Timeout + Idempotency-Key conservés ;
 *      - URL interne Docker conservée.
 *
 * ⚠️ **Cas d'usage BFF typiques** :
 *      - `login` — besoin de `Set-Cookie` sur la réponse backend
 *        pour la re-poser au client ;
 *      - `logout` — besoin du `Set-Cookie: Max-Age=0` pour effacer ;
 *      - `refresh` — idem rotation ;
 *      - `callback` — besoin du `Set-Cookie` de la réponse backend ;
 *      - `health` — pas de besoin cookie, mais check `.ok` manuel
 *        pour renvoyer le statut brut.
 *
 * ⚠️ **Le caller doit gérer `.ok`** — cette fonction ne throw pas
 *    sur non-2xx. Exemple :
 *    ```ts
 *    const res = await serverFetchRaw('/v1/auth/login', {
 *      method: 'POST',
 *      body: { email, password },
 *    });
 *    if (!res.ok) {
 *      return NextResponse.json(await res.json(), { status: res.status });
 *    }
 *    const token = extractToken(res.headers.get('set-cookie'));
 *    // ...
 *    ```
 *
 * @param path - Chemin relatif (`/v1/...`) ou URL absolue.
 * @param options - Options HTTP (body, query, method, timeoutMs…).
 *                  `locale` est transmis dans `Accept-Language` ;
 *                  `redirectOn401` est ignoré.
 *
 * @returns Le `Response` brut (statut, headers, body non consommé).
 *
 * @throws `ApiError` sur réseau/timeout uniquement.
 */
export async function serverFetchRaw(
  path: string,
  options: ServerRequestOptions = {},
): Promise<Response> {
  return executeServerRequest(path, options);
}

// ════════════════════════════════════════════════════════════════════════════
// RACCOURCIS (verb helpers — serverRequest avec méthode fixée)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Helpers raccourcis pour chaque verbe HTTP côté serveur. Chaque helper
 * force la méthode correspondante et délègue à `serverRequest()`.
 *
 * ⚠️ **Non fournis pour `serverFetchRaw`** — les BFF routes qui ont
 *    besoin du `Response` brut appellent `serverFetchRaw()` directement
 *    avec `{ method: 'POST', ... }`. Les verb helpers sont optimisés
 *    pour l'ergonomie Server Component/Action (retour `T` typé).
 *
 * ⚠️ **Body optionnel sur POST** — `POST /v1/auth/logout` (BFF) n'a
 *    pas de body. Passer `undefined` produit un `fetch` sans body.
 *
 * ⚠️ **Body interdit sur GET** — retiré via `Omit<…, 'body'>` (typage
 *    strict) — certains proxies rejettent un GET avec body.
 */
export const serverHttp = {
  /**
   * `GET` — jamais de body. Query params via `options.query`.
   *
   * @example
   *   const me = await serverHttp.get<MeControllerProfileResponse>('/v1/me');
   */
  get: <T>(path: string, options?: Omit<ServerRequestOptions, 'method' | 'body'>): Promise<T> =>
    serverRequest<T>(path, { ...options, method: 'GET' }),

  /**
   * `POST` — body optionnel, `Idempotency-Key` auto.
   *
   * @example
   *   const invoice = await serverHttp.post<CreateInvoiceResponse>(
   *     '/v1/invoicing/invoices',
   *     { ... },
   *   );
   */
  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ServerRequestOptions, 'method' | 'body'>,
  ): Promise<T> => serverRequest<T>(path, { ...options, method: 'POST', body }),

  /**
   * `PUT` — body requis (remplacement complet), `Idempotency-Key` auto.
   */
  put: <T>(
    path: string,
    body: unknown,
    options?: Omit<ServerRequestOptions, 'method' | 'body'>,
  ): Promise<T> => serverRequest<T>(path, { ...options, method: 'PUT', body }),

  /**
   * `PATCH` — body requis (mise à jour partielle), `Idempotency-Key` auto.
   */
  patch: <T>(
    path: string,
    body: unknown,
    options?: Omit<ServerRequestOptions, 'method' | 'body'>,
  ): Promise<T> => serverRequest<T>(path, { ...options, method: 'PATCH', body }),

  /**
   * `DELETE` — body optionnel, `Idempotency-Key` auto.
   */
  delete: <T>(path: string, options?: Omit<ServerRequestOptions, 'method'>): Promise<T> =>
    serverRequest<T>(path, { ...options, method: 'DELETE' }),
} as const;
