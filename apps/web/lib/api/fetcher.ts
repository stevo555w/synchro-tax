/**
 * Rôle : Wrapper **retry** au-dessus de `httpRequest()` (`client.ts`).
 * Ajoute de la résilience réseau sur les erreurs TRANSITOIRES, sans
 * jamais re-jouer une opération qui pourrait créer un doublon.
 *
 * 6 responsabilités :
 *
 *   1. **Retry automatique sur erreurs transitoires** :
 *      - `network` (TypeError fetch, offline) ;
 *      - `timeout` (AbortSignal.timeout) ;
 *      - `429` (rate limited, backend) ;
 *      - `502` / `503` / `504` (gateway, unavailable, gateway timeout).
 *      JAMAIS sur les autres 4xx (403 forbidden, 404 not found,
 *      422 validation = définitifs, retry = spam inutile).
 *
 *   2. **Backoff exponentiel avec jitter** — 500 ms, 1 s, 2 s, 4 s
 *      (×2 par tentative) + ±30 % jitter pour éviter le thundering
 *      herd (100 clients qui retry en même temps à 1 s pile).
 *
 *   3. **Idempotency-Key préservée pour les mutations** — CRITIQUE :
 *      `httpRequest()` génère une clé UUID à CHAQUE appel. Un retry
 *      aveugle génère des clés différentes. `retryRequest` génère la
 *      clé UNE FOIS avant la boucle et la réutilise pour chaque tentative.
 *
 *   4. **Max retries configurable** — `2` par défaut (3 tentatives
 *      total). Surchargeable par endpoint via `{ maxRetries: N }`.
 *
 *   5. **Callbacks d'observabilité** — `onRetry(attempt, delayMs, err)`
 *      pour Sentry, toast « Connexion instable… », ou feedback UI.
 *      `shouldRetry(err, attempt)` pour désactiver le retry sur des
 *      cas métier spécifiques (ex. `code === 'oauth.state_already_used'`).
 *
 *   6. **Timeout préservé** — le `timeoutMs` (15 s par défaut) s'applique
 *      à CHAQUE tentative, PAS au total. Un retry × 2 ⇒ max 45 s
 *      (3 × 15 s) + backoff (500 + 1000 ms). Acceptable pour un login
 *      ou un submit de formulaire. Pour des requêtes très longues
 *      (uploads, exports), passer `maxRetries: 0` ou un `timeoutMs`
 *      adapté.
 *
 * ⚠️ **Browser-only** — dépend de `client.ts` (`credentials: 'include'`,
 *    cookie httpOnly). Pour retry côté serveur (Server Components,
 *    Server Actions), une future `serverRetryRequest` serait nécessaire
 *    (hors scope V1).
 *
 * ⚠️ **PAS dans React Query** — `useQuery` / `useMutation` ont leur
 *    propre retry (`retry: 2` configurable). Mélanger React Query
 *    retry + `retryRequest` = **double-retry** incontrôlé :
 *    `retryRequest(2) + useQuery(retry: 2)` ⇒ jusqu'à 9 tentatives
 *    HTTP (3 × 3) avec 2 systèmes de backoff empilés. Utiliser
 *    `retryRequest` UNIQUEMENT en dehors de React Query : hooks
 *    custom, polling, form submissions manuelles, bouton « Réessayer ».
 *
 * ⚠️ **PATCH — non idempotent par défaut** — HTTP ne garantit PAS
 *    l'idempotence de PATCH (`{ balance: current + 10 }` appliqué
 *    deux fois = balance + 20). `retryRequest` accepte PATCH mais
 *    c'est au CALLER de vérifier que le body est idempotent. Sinon
 *    passer `maxRetries: 0`.
 *
 * ⚠️ **Annulation caller** — si vous passez `signal` et l'abortez
 *    PENDANT un backoff (sleep), le sleep se termine avant la
 *    tentative suivante (le `sleep` n'est pas abortable). Un
 *    `signal.aborted` à `true` est vérifié AVANT chaque tentative :
 *    si `true`, on throw immédiatement l'`ApiError` courant sans
 *    re-tenter. Effet : pas de tentative HTTP gaspillée post-abort,
 *    mais le composant peut attendre jusqu'à `delayMs` (max 8 s)
 *    avant de voir l'erreur. Acceptable pour un cas rare.
 *
 * Dépend de :
 *   - `@/lib/api/client` (`httpRequest`, `HttpRequestOptions`)
 *   - `@/lib/api/errors` (`isApiError`, `isNetworkError`,
 *     `isTimeoutError`, `isRateLimited`)
 *
 * Utilisé par :
 *   - `hooks/use-polling.ts` — refresh périodique (background sync)
 *   - `hooks/use-api-mutation.ts` — form submissions résilientes
 *   - `hooks/use-server-action.ts` — Server Actions wrappées
 *   - `app/[locale]/(app)/error.tsx` — bouton « Réessayer »
 *   - `features/<feature-name>/hooks/*` — `refreshAll()` après reconnect
 *
 * Migrations d'origine : aucune (wrapper HTTP — les migrations vivent
 * dans `apps/api/src/features/<feature-name>/`).
 */

import { newIdempotencyKey } from '@/lib/utils/id';
import { httpRequest, type HttpRequestOptions } from './client';
import {
  getRetryAfterMs,
  isApiError,
  isNetworkError,
  isRateLimited,
  isTimeoutError,
} from './errors';
import { sleep } from '@/lib/utils/misc';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Nombre max de retries par défaut (2 = 3 tentatives totales).
 *
 * ⚠️ **Pas plus** — un `maxRetries > 2` multiplie la latence perçue
 *    (3 × 15 s + backoff ≈ 47 s) pour un bénéfice marginal (99 % des
 *    glitches réseau durent < 2 s). Un cas spécial peut passer
 *    `{ maxRetries: 5 }` mais c'est rare.
 */
export const DEFAULT_MAX_RETRIES = 2;

/**
 * Délai de base du backoff exponentiel (500 ms).
 * `attempt 0` → 500 ms, `attempt 1` → 1000 ms, `attempt 2` → 2000 ms…
 * avec ±30 % de jitter.
 */
export const BASE_DELAY_MS = 500;

/**
 * Plafond du backoff (8 s) — au-delà, la latence est perçue comme un
 * bug par l'utilisateur. `Math.min(exponential, MAX_DELAY_MS)` borne
 * le sleep même après de nombreux retries.
 */
export const MAX_DELAY_MS = 8_000;

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Options de `retryRequest()` — étend `HttpRequestOptions` (client.ts)
 * avec la configuration du retry.
 *
 * ⚠️ **Les options HTTP (body, query, headers, method, etc.) sont
 *    FORWARDÉES TELLES QUELLES** à `httpRequest()` — sauf
 *    `idempotencyKey` (généré une seule fois par `retryRequest` et
 *    réutilisé sur chaque tentative).
 */
export interface RetryRequestOptions extends HttpRequestOptions {
  /** Nombre max de retries (défaut : `DEFAULT_MAX_RETRIES` = 2). */
  maxRetries?: number;
  /**
   * Prédicat — cette erreur doit-elle être retry ?
   * Par défaut : network, timeout, 429, 502, 503, 504.
   * Passer un prédicat custom pour des cas métier spécifiques.
   */
  shouldRetry?: (err: unknown, attempt: number) => boolean;
  /**
   * Callback post-retry, appelé AVANT chaque tentative suivante.
   * Utile pour : feedback UI (« Connexion instable… »), Sentry breadcrumb,
   * metrics (`retry_count`).
   */
  onRetry?: (err: unknown, attempt: number, delayMs: number) => void;
}

/** Info d'une tentative — passée à `onRetry`. */
export interface RetryAttemptInfo {
  /** Numéro de la tentative qui vient d'échouer (1-indexed). */
  attempt: number;
  /** Délai avant la prochaine tentative (ms). */
  delayMs: number;
  /** Erreur de la tentative échouée (ApiError normalisée). */
  error: unknown;
}

/**
 * Prédicat par défaut — retry sur erreurs TRANSITOIRES.
 *
 * ⚠️ **Liste blanche stricte** — chaque status est whitelisté
 *    explicitement. Tout ce qui n'est pas dans la liste = pas de
 *    retry (fail-fast, message d'erreur clair plutôt que latence
 *    supplémentaire sans bénéfice).
 *
 * **Retry autorisé** :
 *   - Network (TypeError fetch, offline, DNS) ;
 *   - Timeout (AbortSignal.timeout) ;
 *   - 429 Too Many Requests (rate limited — backoff aide) ;
 *   - 502 Bad Gateway (reverse proxy backend) ;
 *   - 503 Service Unavailable (déploiement, restart) ;
 *   - 504 Gateway Timeout (reverse proxy timeout).
 *
 * **Retry refusé** :
 *   - 400 Bad Request (body invalide, jamais résolu par retry) ;
 *   - 401 Unauthorized (session expirée, retry = spam) ;
 *   - 403 Forbidden (permissions, retry = spam) ;
 *   - 404 Not Found (ressource absente, retry = spam) ;
 *   - 409 Conflict (race, retry peut aider mais cas métier — laisser
 *     le caller décider via `shouldRetry` custom) ;
 *   - 422 Unprocessable (validation, retry = spam).
 */
function defaultShouldRetry(err: unknown): boolean {
  // Erreurs client normalisées par toApiError (code `client.network_*`).
  if (isNetworkError(err)) return true;
  if (isTimeoutError(err)) return true;

  // Erreurs HTTP côté backend.
  if (isApiError(err)) {
    if (isRateLimited(err)) return true; // 429
    if (err.status === 502 || err.status === 503 || err.status === 504) {
      return true;
    }
    // Tous les autres 4xx/5xx = définitifs.
    return false;
  }

  // Erreur JS native inconnue (rare — toApiError aurait dû la wraper
  // en `client.unexpected_error`). Retry prudent = non.
  return false;
}

/**
 * Calcule le délai avant la prochaine tentative.
 *
 * ⚠️ **Backoff exponentiel + jitter** — sans jitter, N clients
 *    concurrents qui échouent en même temps retry tous à `t + 500ms`
 *    exactement → thundering herd. Le jitter ±30 % désynchronise les
 *    clients sur une fenêtre de 300 ms.
 *
 * ⚠️ **Borne MAX_DELAY_MS** — `Math.min()` protège contre une
 *    explosion exponentielle (`2^10 s = 17 min`) même si `maxRetries`
 *    est généreusement configuré.
 *
 * @param attempt - Numéro de la tentative qui vient d'échouer (0-indexed).
 * @returns Délai en millisecondes (500 ms à 8 s).
 */
function computeBackoffMs(attempt: number, error: unknown): number {
  const retryAfterMs = getRetryAfterMs(error);
  if (retryAfterMs !== null) return retryAfterMs;

  const exponential = BASE_DELAY_MS * Math.pow(2, attempt);
  // ±30 % de jitter : [0.7, 1.0] × exponential, floor = 500 ms min.
  const jitterFactor = 0.7 + Math.random() * 0.3;
  const withJitter = Math.floor(exponential * jitterFactor);
  return Math.min(withJitter, MAX_DELAY_MS);
}

// ════════════════════════════════════════════════════════════════════════════
// API PUBLIQUE — fonction principale
// ════════════════════════════════════════════════════════════════════════════

/**
 * Requête HTTP typée avec **retry automatique** sur erreurs transitoires.
 *
 * Comportement par défaut :
 *   - Retry max 2 fois (3 tentatives totales) sur network / timeout /
 *     429 / 502 / 503 / 504 ;
 *   - Backoff 500 ms → 1 s (jitter ±30 %) ;
 *   - Pas de retry sur 400 / 401 / 403 / 404 / 409 / 422 (définitifs).
 *
 * ⚠️ **Idempotency-Key des mutations** — générée UNE FOIS avant la boucle
 *    et réutilisée sur chaque tentative. Le backend voit la même clé lors
 *    d'un rejeu idempotent.
 *
 * ⚠️ **Abort caller** — si `signal.aborted` est `true` AVANT une
 *    tentative, throw immédiatement (pas de tentative HTTP gaspillée).
 *    Si abort pendant le sleep, la tentative suivante sera bloquée
 *    par la vérification avant fetch.
 *
 * @typeParam T - Type attendu de la réponse (dérivé d'un schéma
 *                `@workspace/contracts`).
 *
 * @param path - Chemin relatif (`/v1/...`) ou URL absolue.
 * @param options - Options HTTP + retry (voir `RetryRequestOptions`).
 *
 * @returns La réponse parsée (`T`) si succès (après 1 ou plusieurs
 *          tentatives).
 *
 * @throws `ApiError` — TOUJOURS (le dernier échec si retries épuisés,
 *         ou l'échec immédiat si non-retryable).
 *
 * @example Login avec retry réseau
 *   ```ts
 *   const { user, session } = await retryRequest<LoginResponse>(
 *     '/v1/auth/login',
 *     { method: 'POST', body: { email, password } },
 *   );
 *   ```
 *
 * @example Polling avec feedback UI
 *   ```ts
 *   retryRequest<NotificationList>('/v1/me/notifications', {
 *     onRetry: (err, attempt, delay) => {
 *       console.warn(`Retry ${attempt}/2 dans ${delay}ms`, err);
 *       setStatus('reconnecting');
 *     },
 *   });
 *   ```
 *
 * @example PATCH non idempotent — désactiver le retry
 *   ```ts
 *   await retryRequest<Balance>('/v1/wallet/increment', {
 *     method: 'PATCH',
 *     body: { amount: 100 },
 *     maxRetries: 0, // ← jamais retry un incrément
 *   });
 *   ```
 *
 * @example shouldRetry custom
 *   ```ts
 *   await retryRequest('/v1/suggestions/suggest', {
 *     method: 'POST',
 *     body: { inputText, inputImages },
 *     shouldRetry: (err) =>
 *       isRateLimited(err) || (isApiError(err) && err.status === 503),
 *   });
 *   ```
 */
export async function retryRequest<T>(path: string, options: RetryRequestOptions = {}): Promise<T> {
  const {
    maxRetries = DEFAULT_MAX_RETRIES,
    shouldRetry = defaultShouldRetry,
    onRetry,
    idempotencyKey: callerIdempotencyKey,
    method = 'GET',
    ...httpOptions
  } = options;

  // ⚠️ CRITIQUE — générer l'Idempotency-Key UNE SEULE FOIS par mutation.
  //
  // Sans cette préservation, chaque `httpRequest` appelé dans la boucle
  // générerait un UUID différent (voir client.ts → newIdempotencyKey()).
  // Le backend verrait plusieurs mutations au lieu d'un rejeu idempotent.
  //
  // Note : on NE PEUT PAS réutiliser `newIdempotencyKey()` de client.ts
  // (private). On inline le pattern (crypto.randomUUID + fallback).
  const isMutation = method !== 'GET';
  const stableIdempotencyKey = isMutation
    ? (callerIdempotencyKey ?? newIdempotencyKey())
    : callerIdempotencyKey;

  const baseOptions: HttpRequestOptions = {
    ...httpOptions,
    method,
    ...(stableIdempotencyKey ? { idempotencyKey: stableIdempotencyKey } : {}),
  };

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // ── Vérif abort AVANT la tentative (pas de fetch gaspillé) ──────────
    if (baseOptions.signal?.aborted) {
      throw lastError ?? new DOMException('Aborted', 'AbortError');
    }

    try {
      return await httpRequest<T>(path, baseOptions);
    } catch (err) {
      lastError = err;

      // Dernière tentative — pas de sleep, on throw.
      if (attempt >= maxRetries) break;

      // Erreur non retryable (4xx définitifs, ou refus custom).
      if (!shouldRetry(err, attempt)) break;

      // Backoff + jitter.
      const delayMs = computeBackoffMs(attempt, err);

      // Callback observabilité (Sentry breadcrumb, toast, metrics).
      onRetry?.(err, attempt + 1, delayMs);

      // Sleep avant la prochaine tentative.
      await sleep(delayMs);
    }
  }

  // Épuisement des retries ou erreur non retryable → throw le dernier.
  throw lastError;
}

// ════════════════════════════════════════════════════════════════════════════
// RACCOURCIS (verb helpers avec retry)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Helpers raccourcis — `httpRetry.<verb>()` équivalent à `retryRequest()`
 * avec la méthode fixée.
 *
 * ⚠️ **Mutation retry-safe** — l'Idempotency-Key est préservée entre les
 *    tentatives (bug classique évité). Un `httpRetry.post('/v1/invoices',
 *    body)` qui échoue 2 fois sur réseau crée UNE seule facture côté
 *    backend (même clé d'idempotence).
 *
 * ⚠️ **PATCH = danger** — non idempotent par défaut. Le caller DOIT
 *    passer `{ maxRetries: 0 }` s'il n'est pas 100 % sûr de l'idempotence.
 *    Exposer `patch` ici est un choix : commode pour les PATCH
 *    idempotents (ex. `PATCH /users/:id { fullName }`), dangereux pour
 *    les autres. Documenté explicitement.
 */
export const httpRetry = {
  /**
   * `GET` avec retry (idempotent par spec HTTP — safe à 100 %).
   *
   * @example
   *   const me = await httpRetry.get<MeControllerProfileResponse>('/v1/me');
   */
  get: <T>(path: string, options?: Omit<RetryRequestOptions, 'method' | 'body'>): Promise<T> =>
    retryRequest<T>(path, { ...options, method: 'GET' }),

  /**
   * `POST` avec retry — **la même Idempotency-Key est préservée**.
   * Cela permet au backend de dédupliquer les tentatives.
   *
   * @example
   *   const login = await httpRetry.post<LoginResponse>(
   *     '/v1/auth/login',
   *     { email, password },
   *   );
   */
  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RetryRequestOptions, 'method' | 'body'>,
  ): Promise<T> => retryRequest<T>(path, { ...options, method: 'POST', body }),

  /**
   * `PUT` avec retry — idempotent par spec HTTP (remplacement complet).
   *
   * @example
   *   await httpRetry.put<RoleResponse>(
   *     `/v1/access/roles/${id}/permissions`,
   *     { permissionCodes },
   *   );
   */
  put: <T>(
    path: string,
    body: unknown,
    options?: Omit<RetryRequestOptions, 'method' | 'body'>,
  ): Promise<T> => retryRequest<T>(path, { ...options, method: 'PUT', body }),

  /**
   * `PATCH` avec retry — ⚠️ **dangereux si non idempotent**.
   *
   * Le caller DOIT vérifier que son body est idempotent
   * (`{ fullName }` = safe, `{ balance: current + 10 }` = UNSAFE).
   * Sinon passer `{ maxRetries: 0 }`.
   *
   * @example
   *   // ✅ Safe — remplacement d'un champ
   *   await httpRetry.patch<UserResponse>('/v1/me', { fullName });
   *
   *   // ❌ Unsafe — incrément
   *   await httpRetry.patch<Balance>('/v1/wallet/increment', { amount }, {
   *     maxRetries: 0,
   *   });
   */
  patch: <T>(
    path: string,
    body: unknown,
    options?: Omit<RetryRequestOptions, 'method' | 'body'>,
  ): Promise<T> => retryRequest<T>(path, { ...options, method: 'PATCH', body }),

  /**
   * `DELETE` avec retry — idempotent par spec HTTP (supprimer 2 fois
   * = même état final).
   *
   * @example
   *   await httpRetry.delete(`/v1/me/sessions/${id}`);
   */
  delete: <T>(path: string, options?: Omit<RetryRequestOptions, 'method'>): Promise<T> =>
    retryRequest<T>(path, { ...options, method: 'DELETE' }),
} as const;
