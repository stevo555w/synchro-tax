/**
 * Rôle : Client HTTP navigateur (Browser runtime) — wrapper `fetch` typé
 * au-dessus de l'API NestJS. **Point d'entrée unique pour tout appel
 * HTTP côté client** (Client Components, hooks React Query, mutations).
 *
 * 9 responsabilités :
 *
 *   1. **Sérialisation intelligente du body** — JSON par défaut, mais
 *      détecte `FormData`, `URLSearchParams`, `Blob`, `ArrayBuffer`,
 *      `ReadableStream`, `string` (raw) et les envoie tels quels
 *      (`Content-Type` déduit par le navigateur, PAS écrasé).
 *
 *   2. **Query string builder** — accepte un objet `query` typé et le
 *      sérialise proprement (skip `undefined`/`null`, encode URI).
 *
 *   3. **Idempotency-Key auto-généré** — UUID v4 sur chaque mutation
 *      (POST/PUT/PATCH/DELETE, sauf si fourni). Aligné sur
 *      l'`IdempotencyInterceptor` backend.
 *
 *   4. **Cookie httpOnly automatique** — `credentials: 'include'`
 *      force l'envoi du cookie `guc_session` sur chaque requête.
 *      Non surchargeable par le caller (sécurité).
 *
 *   5. **Timeout 15 s par défaut** — `AbortSignal.timeout(15_000)`
 *      pour ne jamais bloquer un composant indéfiniment. Surchargeable
 *      via `timeoutMs` OU `signal` (caller-supplied).
 *
 *   6. **Retour typé + gestion réponse vide** — 204 / 205 / `Content-Length: 0`
 *      → `undefined as T` (jamais de `JSON.parse` sur vide).
 *
 *   7. **Erreurs uniformes `ApiError`** — `toApiError()` normalise :
 *      problem+json backend → `ApiError`, réseau → `ApiError`,
 *      timeout → `ApiError`. **UN SEUL type d'erreur à catcher.**
 *
 *   8. **Cache par défaut `no-store` sur mutations** — POST/PUT/PATCH/DELETE
 *      utilisent `cache: 'no-store'` (pas de cache RSC accidentel).
 *      Surchargeable pour les Server Components (rare côté client).
 *
 *   9. **Multi content-type en lecture** — JSON, problem+json,
 *      `text/*`, `application/octet-stream`, `image/*`, `application/pdf`
 *      → parse selon le `Content-Type` reçu.
 *
 * ⚠️ **Client UNIQUEMENT (navigateur)** — ne PAS importer depuis un
 *    Server Component ou une route handler BFF. Utiliser `server.ts`
 *    qui gère `cookies()` (lecture httpOnly impossible en JS) et la
 *    redirection 401 côté serveur. `client.ts` s'exécute dans le
 *    navigateur où `document.cookie` ne peut PAS lire le cookie httpOnly.
 *
 * ⚠️ **`credentials: 'include'` — impératif** — sans ça, tous les
 *    endpoints authentifiés renvoient 401 (le cookie n'est pas envoyé).
 *    **Non surchargeable** : `HttpRequestOptions` omet la propriété
 *    `credentials` de `RequestInit`, et le `fetch` interne pose
 *    `credentials: 'include'` APRÈS le spread de `options`.
 *
 * ⚠️ **Timeout via `AbortSignal.timeout(15_000)`** — supporté par
 *    tous les navigateurs modernes (Chrome 103+, Firefox 100+,
 *    Safari 16+). Pas de fallback legacy (Next.js 16+ cible
 *    navigateurs modernes). Un timeout lance un `DOMException`
 *    `[name=TimeoutError]` — capturé et normalisé en `ApiError`
 *    par `toApiError()`.
 *
 * ⚠️ **Pas de retry ici** — 1 requête, 1 réponse. Le retry (sur 429,
 *    502, 503, network, etc.) est implémenté dans `fetcher.ts` qui
 *    wrap ce client. Séparation des responsabilités :
 *      - `client.ts` = 1 requête déterministe ;
 *      - `fetcher.ts` = N requêtes max + backoff (retry-safe
 *        endpoints uniquement).
 *
 * ⚠️ **Pas de déduplication ici** — React Query (`@tanstack/react-query`)
 *    gère la déduplication (même `queryKey` = même requête en vol).
 *    Ce client ne cache PAS les réponses.
 *
 * ⚠️ **Annulation caller-supplied** — si vous passez `signal` et
 *    l'abortez manuellement, l'erreur est wrappée en
 *    `ApiError[code='client.network_timeout']`. **Vérifier
 *    `signal.aborted` AVANT d'afficher une erreur** pour éviter un
 *    toast « timeout » sur une action utilisateur (changement de page,
 *    fermeture de modale).
 *
 * ⚠️ **Body `string` — Content-Type à fournir** — si vous passez un
 *    `string` en body, le `Content-Type` par défaut est `text/plain`
 *    (comportement `fetch`). Pour du JSON déjà sérialisé, poser
 *    `headers: { 'Content-Type': 'application/json' }` explicitement.
 *    Ou passer un objet (auto-sérialisé + Content-Type JSON auto).
 *
 * Dépend de :
 *   - `@/lib/api/errors` (`ApiError`, `ProblemDetail`, `toApiError`)
 *   - `@/lib/constants/config` (`API.url`)
 *
 * Utilisé par :
 *   - `lib/api/fetcher.ts` (wrapper retry + timeout configurable)
 *   - `lib/auth/session.ts` (`fetchMe`, `fetchMyOrganizations`)
 *   - `features/<feature-name>/api/api.ts` (endpoints par feature)
 *   - `hooks/use-api-mutation.ts` (React Query `mutationFn`)
 *   - `providers/query-provider.tsx` (default `queryFn`)
 *
 * Migrations d'origine : aucune (client HTTP pur — les migrations
 * vivent dans `apps/api/src/features/<feature-name>/migrations`).
 */

import { API } from '@/lib/constants/config';

import { ApiError, parseRetryAfterMs, type ProblemDetail, toApiError } from './errors';
import { notifyBackendRecoveryConfirmed, notifyIfBackendUnavailable } from './backend-availability';
import { newIdempotencyKey } from '@/lib/utils/id';
import { buildApiUrl, type QueryValue } from './query';

export type { ApiPage, CursorPage } from './pagination';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/** Verbes HTTP supportés par `httpRequest()`. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Valeur acceptée dans `query`; les tableaux sont sérialisés en paramètres répétés. */
export type { QueryValue } from './query';

/**
 * Options de `httpRequest()`.
 *
 * ⚠️ **`credentials` volontairement omis** — forcé à `'include'` en
 *    interne (non surchargeable). Sans ça, le cookie httpOnly
 *    `guc_session` ne serait jamais envoyé → 401 systématique.
 *
 * ⚠️ **`body` et `method` typés localement** — le body accepte
 *    `unknown` (auto-sérialisé selon le type), et `method` restreint
 *    aux verbes HTTP supportés (pas de `HEAD`, `OPTIONS`, `TRACE`).
 */
export interface HttpRequestOptions extends Omit<RequestInit, 'body' | 'method' | 'credentials'> {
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
  /** Empêche l'alerte globale backend indisponible pour les parcours avec récupération dédiée. */
  suppressBackendUnavailableNotification?: boolean;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Timeout par défaut (15 s) — aligné sur le P99 backend (< 5 s pour
 * 99,9 % des endpoints). Un timeout plus long ne servirait à rien
 * (le backend aurait déjà renvoyé un 504 ou planté). Exporté pour
 * les tests et pour `fetcher.ts` qui peut vouloir le réutiliser.
 */
export const DEFAULT_TIMEOUT_MS = 15_000;

/**
 * Méthodes mutantes — utilisées pour :
 *   - set `cache: 'no-store'` par défaut (pas de cache RSC accidentel) ;
 *   - générer l'`Idempotency-Key` sur toute mutation.
 */
const MUTATION_METHODS: ReadonlySet<HttpMethod> = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Construit l'URL complète avec query string.
 *
 * ⚠️ **Paths absolus préservés** — si `path` commence par `http://`
 *    ou `https://`, il est utilisé tel quel (utile pour les webhooks,
 *    les URLs signées Supabase, etc.).
 *
 * ⚠️ **Skip `undefined` / `null`** — un `query: { cursor: undefined }`
 *    ne produit PAS `?cursor=undefined` (bug classique). Les tableaux
 *    sont sérialisés en paramètres répétés (`id=a&id=b`).
 *
 * ⚠️ **Merge avec `?` existant** — si `path` contient déjà un `?`
 *    (`?foo=bar`), les query params sont ajoutés avec `&`.
 */
function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  return buildApiUrl(path, API.url, query);
}

/**
 * Détecte un body qui ne doit PAS être JSON-sérialisé.
 *
 * ⚠️ **Cas `string`** — traité comme raw (le caller a déjà sérialisé).
 *    Si vous voulez envoyer un JSON déjà stringifié, posez
 *    `headers: { 'Content-Type': 'application/json' }` explicitement.
 *
 * ⚠️ **Guards `typeof X !== 'undefined'`** — `FormData`, `Blob`, etc.
 *    ne sont pas globaux dans tous les contextes (Workers, SSR). Bien
 *    que ce client soit navigateur-only, on reste safe.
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
 * ⚠️ **Content-Type auto UNIQUEMENT pour body objet non-raw** —
 *    `FormData`, `URLSearchParams`, `Blob`, `string` gèrent leur
 *    propre Content-Type (via le browser). Poser
 *    `application/json` sur un `FormData` casserait l'upload
 *    (perte du boundary).
 */
function prepareRequest(
  path: string,
  options: HttpRequestOptions,
): { url: string; init: RequestInit; suppressBackendUnavailableNotification: boolean } {
  const method: HttpMethod = options.method ?? 'GET';
  const isMutation = MUTATION_METHODS.has(method);
  const url = buildUrl(path, options.query);

  // ── Headers ────────────────────────────────────────────────────────────
  const headers = new Headers(options.headers);

  // Content-Type : seulement pour body objet non-raw (JSON).
  const rawBody = options.body !== undefined && isRawBody(options.body);
  if (options.body !== undefined && !rawBody && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('accept-language') && typeof document !== 'undefined') {
    const locale = document.documentElement.lang.split('-')[0];
    if (locale) headers.set('accept-language', locale);
  }

  // Accept JSON par défaut (le backend répond toujours en JSON sauf
  // pour les blobs — auquel cas le `Content-Type` du response est
  // détecté côté parse).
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

  // ── Cache : no-store sur mutations par défaut ─────────────────────────
  const cache = options.cache ?? (isMutation ? 'no-store' : undefined);

  // ── RequestInit final ──────────────────────────────────────────────────
  const { suppressBackendUnavailableNotification = false, ...fetchOptions } = options;
  return {
    url,
    suppressBackendUnavailableNotification,
    init: {
      ...fetchOptions,
      method,
      headers,
      body,
      credentials: 'include', // ← après spread : non surchargeable
      signal,
      cache,
    },
  };
}

/**
 * Lance la requête `fetch` et normalise les erreurs réseau/timeout
 * en `ApiError`.
 *
 * ⚠️ **Ne gère PAS les erreurs HTTP** — un 4xx/5xx est un `Response`
 *    normal (pas un `throw`). Le caller doit vérifier `response.ok`
 *    et parser le body d'erreur.
 */
async function executeRequest(path: string, options: HttpRequestOptions): Promise<Response> {
  const { url, init, suppressBackendUnavailableNotification } = prepareRequest(path, options);
  try {
    return await fetch(url, init);
  } catch (raw) {
    // AbortError / TimeoutError / TypeError réseau → ApiError uniforme.
    const error = toApiError(raw);
    if (!suppressBackendUnavailableNotification && !options.signal?.aborted) {
      notifyIfBackendUnavailable(error);
    }
    throw error;
  }
}

/**
 * Vérifie `response.ok` et lance `ApiError` si non-2xx.
 *
 * ⚠️ **Parse AVANT throw** — nécessaire pour récupérer le
 *    problem+json backend (code, detail, correlationId, errors[]).
 *    Un `throw` sans parse perdrait toutes les infos utiles.
 */
async function throwIfNotOk(
  response: Response,
  suppressBackendUnavailableNotification = false,
): Promise<void> {
  if (response.ok) return;

  const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));
  const contentType = response.headers.get('Content-Type') ?? '';
  let data: unknown;

  try {
    if (
      contentType.includes('application/problem+json') ||
      contentType.includes('application/json')
    ) {
      data = await response.json();
    } else {
      data = await response.text();
    }
  } catch {
    // Parse KO — fallback sur un ProblemDetail générique.
    data = undefined;
  }

  // Body est-il un problem+json valide ?
  if (
    typeof data === 'object' &&
    data !== null &&
    'type' in data &&
    'title' in data &&
    'status' in data
  ) {
    const error = new ApiError(data as ProblemDetail, retryAfterMs);
    if (!suppressBackendUnavailableNotification) notifyIfBackendUnavailable(error);
    throw error;
  }

  // Sinon (proxy, load balancer, HTML, etc.) → ProblemDetail générique.
  const error = new ApiError(
    {
      type: 'about:blank',
      title: response.statusText || `HTTP ${response.status}`,
      status: response.status,
    },
    retryAfterMs,
  );
  if (!suppressBackendUnavailableNotification) notifyIfBackendUnavailable(error);
  throw error;
}

// ════════════════════════════════════════════════════════════════════════════
// API PUBLIQUE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Requête HTTP typée vers l'API NestJS — **point d'entrée unique pour
 * tous les appels client**.
 *
 * @typeParam T - Type attendu de la réponse (dérivé d'un schéma
 *                `@workspace/contracts` en général — ex.
 *                `MeControllerProfileResponse`, `LoginResponse`).
 *
 * @param path - Chemin relatif (`/v1/...`) ou URL absolue.
 * @param options - Options (body, query, method, idempotencyKey,
 *                  timeoutMs, headers, signal, cache, next).
 *
 * @returns La réponse parsée (`T`) ou `undefined as T` si 204/205/vide.
 *
 * @throws `ApiError` dans TOUS les cas d'échec :
 *   - **Réseau** — `toApiError(TypeError)` → `code='client.network_error'`,
 *     `status=502`.
 *   - **Timeout** — `toApiError(DOMException[TimeoutError])` →
 *     `code='client.network_timeout'`, `status=504`.
 *   - **HTTP 4xx/5xx** — `ApiError` construit depuis le problem+json
 *     backend (`code`, `detail`, `correlationId`, `errors[]` conservés).
 *   - **Body non-JSON sur non-2xx** — `ApiError` générique
 *     `title=statusText`, `status=HTTP`.
 *
 * @example Requête GET simple
 *   ```ts
 *   const me = await httpRequest<MeControllerProfileResponse>('/v1/me');
 *   ```
 *
 * @example Requête GET avec query params
 *   ```ts
 *   const invoices = await httpRequest<ListInvoicesResponseDto>(
 *     '/v1/invoicing/invoices',
 *     { query: { limit: 20, cursor } },
 *   );
 *   ```
 *
 * @example POST avec body JSON + idempotency auto
 *   ```ts
 *   const org = await httpRequest<CreateOrganizationResponse>(
 *     '/v1/organizations',
 *     { method: 'POST', body: { legalName: 'Acme' } },
 *   );
 *   ```
 *
 * @example Upload FormData (boundary auto)
 *   ```ts
 *   const form = new FormData();
 *   form.append('file', file);
 *   const doc = await httpRequest<DocumentResponse>('/v1/documents', {
 *     method: 'POST',
 *     body: form, // ← Content-Type multipart non écrasé
 *   });
 *   ```
 *
 * @example Annulation caller-supplied
 *   ```ts
 *   const controller = new AbortController();
 *   try {
 *     await httpRequest('/v1/search', {
 *       query: { q },
 *       signal: controller.signal,
 *     });
 *   } catch (err) {
 *     if (controller.signal.aborted) return; // annulation silencieuse
 *     throw err;
 *   }
 *   ```
 */
export async function httpRequest<T>(path: string, options: HttpRequestOptions = {}): Promise<T> {
  const response = await executeRequest(path, options);

  // ── Réponse vide (204 No Content / 205 Reset Content) ─────────────────
  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }

  // ── 200 avec `Content-Length: 0` (DELETE sans body, etc.) ─────────────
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
      // Content-Type inconnu (rare, proxy mal configuré) — tente JSON
      // puis fallback text. Ne devrait jamais arriver avec le backend
      // NestJS qui pose toujours un Content-Type.
      const text = await response.text();
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
  } catch (raw) {
    // JSON malformé, body tronqué, etc. → ApiError uniforme.
    throw toApiError(raw);
  }

  // ── Erreurs HTTP ──────────────────────────────────────────────────────
  // Le corps a déjà été consommé : construire l'erreur depuis `data`
  // directement, sans repasser par throwIfNotOk avec une réponse vide.
  if (!response.ok) {
    const retryAfterMs = parseRetryAfterMs(response.headers.get('Retry-After'));
    if (
      typeof data === 'object' &&
      data !== null &&
      'type' in data &&
      'title' in data &&
      'status' in data
    ) {
      const error = new ApiError(data as ProblemDetail, retryAfterMs);
      if (!options.suppressBackendUnavailableNotification) notifyIfBackendUnavailable(error);
      throw error;
    }
    const error = new ApiError(
      {
        type: 'about:blank',
        title: response.statusText || `HTTP ${response.status}`,
        status: response.status,
      },
      retryAfterMs,
    );
    if (!options.suppressBackendUnavailableNotification) notifyIfBackendUnavailable(error);
    throw error;
  }

  notifyBackendRecoveryConfirmed();
  return data as T;
}

/**
 * Variante bas niveau — retourne le `Response` brut sans parser le body.
 *
 * ⚠️ **Usage** — pour les cas où vous devez :
 *      - streamer le body (`response.body` est un `ReadableStream`) ;
 *      - lire les headers de réponse (rate-limit `Retry-After`,
 *        pagination `Link`, etc.) ;
 *      - télécharger un blob/PDF volumineux sans tout charger en mémoire.
 *
 * ⚠️ **Throw quand même sur non-2xx** — un `ApiError` est levé si
 *    `response.ok === false` (avec le body d'erreur parsé). Ceci garde
 *    la symétrie avec `httpRequest` — jamais de `Response` 4xx dans
 *    le caller sans exception.
 *
 * @example Streamer un PDF
 *   ```ts
 *   const res = await httpFetchRaw('/v1/invoicing/invoices/123/pdf');
 *   const blob = await res.blob();
 *   ```
 *
 * @example Lire le header Retry-After
 *   ```ts
 *   try {
 *     await httpFetchRaw('/v1/quotas');
 *   } catch (err) {
 *     if (err instanceof ApiError && err.status === 429) {
 *       const retryAfter = err.problem.detail; // déjà parsé
 *     }
 *   }
 *   ```
 */
export async function httpFetchRaw(
  path: string,
  options: HttpRequestOptions = {},
): Promise<Response> {
  const response = await executeRequest(path, options);
  if (!response.ok) {
    await throwIfNotOk(response, options.suppressBackendUnavailableNotification);
  }
  notifyBackendRecoveryConfirmed();
  return response;
}

// ════════════════════════════════════════════════════════════════════════════
// RACCOURCIS (verb helpers)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Helpers raccourcis pour chaque verbe HTTP. Chaque helper force la
 * méthode correspondante et délègue à `httpRequest()`.
 *
 * ⚠️ **`body` optionnel sur POST** — certains POST n'ont pas de body
 *    (ex. `POST /v1/auth/logout`). Passer `undefined` produit un
 *    `fetch` sans body, avec `Content-Length: 0`.
 *
 * ⚠️ **`body` interdit sur GET** — retiré via `Omit<…, 'body'>` (typage
 *    strict). Certains proxies rejettent un GET avec body ; le type
 *    empêche l'erreur au compile-time.
 */
export const http = {
  /**
   * `GET` — jamais de body. Query params via `options.query`.
   *
   * @example
   *   const me = await http.get<MeControllerProfileResponse>('/v1/me');
   *   const users = await http.get<ListUsersResponse>('/v1/platform/users', {
   *     query: { limit: 20 },
   *   });
   */
  get: <T>(path: string, options?: Omit<HttpRequestOptions, 'method' | 'body'>): Promise<T> =>
    httpRequest<T>(path, { ...options, method: 'GET' }),

  /**
   * `POST` — body optionnel (auto-sérialisé), `Idempotency-Key` auto.
   *
   * @example
   *   const login = await http.post<LoginResponse>('/v1/auth/login', {
   *     email, password,
   *   });
   *   await http.post('/v1/auth/logout'); // sans body
   */
  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<HttpRequestOptions, 'method' | 'body'>,
  ): Promise<T> => httpRequest<T>(path, { ...options, method: 'POST', body }),

  /**
   * `PUT` — body requis (remplacement complet), `Idempotency-Key` auto.
   *
   * @example
   *   await http.put<RoleResponse>(`/v1/access/roles/${id}/permissions`, {
   *     permissionCodes,
   *   });
   */
  put: <T>(
    path: string,
    body: unknown,
    options?: Omit<HttpRequestOptions, 'method' | 'body'>,
  ): Promise<T> => httpRequest<T>(path, { ...options, method: 'PUT', body }),

  /**
   * `PATCH` — body requis (mise à jour partielle), `Idempotency-Key` auto.
   *
   * @example
   *   await http.patch<UserResponse>('/v1/me', { fullName: 'Amina' });
   */
  patch: <T>(
    path: string,
    body: unknown,
    options?: Omit<HttpRequestOptions, 'method' | 'body'>,
  ): Promise<T> => httpRequest<T>(path, { ...options, method: 'PATCH', body }),

  /**
   * `DELETE` — body optionnel; `Idempotency-Key` auto.
   *
   * @example
   *   await http.delete(`/v1/me/sessions/${id}`);
   *   await http.delete(`/v1/auth/oauth/google/unlink`, undefined, {
   *     body: { reason: 'changement de compte' },
   *   });
   */
  delete: <T>(path: string, options?: Omit<HttpRequestOptions, 'method'>): Promise<T> =>
    httpRequest<T>(path, { ...options, method: 'DELETE' }),
} as const;
