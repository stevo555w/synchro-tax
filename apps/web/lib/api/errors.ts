/**
 * Rôle : Modélisation des erreurs RFC 9457 (problem+json) renvoyées par
 * l'API NestJS et par les route handlers BFF (`app/api/*`). Source de
 * vérité UNIQUE côté frontend pour typer, distinguer et extraire les
 * erreurs HTTP.
 *
 * 5 responsabilités :
 *
 *   1. **Type `ProblemDetail`** — miroir EXACT du format
 *      `application/problem+json` produit par
 *      `apps/api/src/common/filters/problem-details.filter.ts`.
 *
 *   2. **Classe `ApiError`** — wrapper objet pour les erreurs HTTP
 *      (`instanceof` possible, `.status`, `.code`, `.correlationId`…).
 *
 *   3. **Type guards** — `isApiError`, `isUnauthorized`, `isForbidden`,
 *      `isNotFound`, `isConflict`, `isUnprocessable`, `isRateLimited`,
 *      `isServerError`, `isValidationError`, `isNetworkError`,
 *      `isTimeoutError`, `isNextControlFlowError`.
 *
 *   4. **Extracteurs** — `getFieldErrors`, `getErrorCode`,
 *      `getErrorSlug`, `getErrorMessage`, `getErrorCorrelationId`,
 *      `getProblemMessage`.
 *
 *   5. **Normalisation** — `toApiError(e)` convertit N'IMPORTE QUELLE
 *      erreur (ApiError, AbortError, TypeError fetch, inconnu) en
 *      `ApiError` uniforme. **Re-throw** les erreurs de contrôle de
 *      flux Next.js (NEXT_REDIRECT, NEXT_NOT_FOUND) pour ne PAS casser
 *      les `redirect()` / `notFound()` en Server Components.
 *
 * ⚠️ **Source de vérité backend** — le format `ProblemDetail` est défini
 *    par `apps/api/src/common/filters/problem-details.filter.ts`. Toute
 *    évolution backend (nouveau champ, nouveau slug, nouveau code
 *    métier) DOIT être répercutée ici. Un drift silencieux casse les
 *    `switch (getErrorCode(e))` dans les composants.
 *
 * ⚠️ **`ProblemDetail` PAS dans `@workspace/contracts`** — le backend
 *    construit le problem-details dynamiquement dans le filtre, sans
 *    décorateur `@ApiProperty`. Le contrat OpenAPI ne documente QUE les
 *    réponses 2xx. On définit donc `ProblemDetail` en local. Si le
 *    backend l'expose dans OpenAPI à l'avenir, remplacer par
 *    `type ProblemDetail = components['schemas']['ProblemDetail']`.
 *
 * ⚠️ **`errors[]` (validation)** — rempli par le backend pour les
 *    erreurs Zod (`ZodValidationPipe`) et SQLSTATE 23514 (CHECK
 *    violations). Utilisé par `<FormField error={getFieldErrors(e)['email']} />`.
 *
 * ⚠️ **`correlationId`** — généré par `ProblemDetailsFilter`. TOUJOURS
 *    l'inclure dans les rapports Sentry pour relier erreur client ↔
 *    logs serveur.
 *
 * ⚠️ **`stack`** — présent UNIQUEMENT en dev
 *    (`nodeEnv !== 'production'`). Ne JAMAIS afficher à l'utilisateur,
 *    ne JAMAIS logger en production côté client.
 *
 * ⚠️ **Réseau & timeout** — `fetch()` lance des `TypeError` (réseau)
 *    ou `DOMException[AbortError|TimeoutError]` (timeout) qui ne sont
 *    PAS des `ApiError`. `toApiError(e)` les normalise (slug
 *    `network-error` / `network-timeout`, status 502 / 504).
 *
 * ⚠️ **Contrôle de flux Next.js** — `redirect()` et `notFound()` de
 *    `next/navigation` lancent des `Error` avec un `digest === 'NEXT_...'`.
 *    `toApiError` les **re-throw** (ne les wrap PAS), sinon la
 *    redirection serait silencieusement cassée en Server Component.
 *    Les callers qui entourent `serverFetch` d'un `try/catch` doivent
 *    laisser ces erreurs se propager naturellement.
 *
 * Dépend de :
 *   - rien (fichier pur — pas d'import, `ProblemDetail` défini localement
 *     car absent des contrats OpenAPI)
 *
 * Utilisé par :
 *   - `lib/api/client.ts` — constructeur ApiError sur non-2xx
 *   - `lib/api/server.ts` — constructeur ApiError sur non-2xx (SSR)
 *   - `lib/api/fetcher.ts` — wrapping + retry classification
 *   - `lib/auth/session.ts` — branchement `isUnauthorized`
 *   - `hooks/use-api-mutation.ts` — `onError(e) => toast.error(getErrorMessage(e))`
 *   - `components/form/form-field.tsx` — `error={getFieldErrors(e)[field]}`
 *   - `components/common/error-state.tsx` — affichage + Sentry tag
 *   - `app/[locale]/(app)/error.tsx` — error boundary Next.js
 *   - `providers/query-provider.tsx` — `QueryClient.onError` global
 *
 * Migrations d'origine : aucune (frontend uniquement — format défini par
 * `ProblemDetailsFilter` backend).
 */

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Erreur par champ — renvoyée dans `problem.errors[]` pour les erreurs
 * de validation (Zod) et les CHECK violations SQLSTATE 23514.
 *
 * ⚠️ **`path`** — chemin du champ : `email`, `user.email`,
 *    `items.0.qty`. Utilisé par
 *    `<FormField error={getFieldErrors(e)['items.0.qty']} />`.
 *
 * ⚠️ **`code`** — code Zod (`too_small`, `invalid_email`) ou SQLSTATE.
 *    Non destiné à l'affichage.
 *
 * ⚠️ **`message`** — message traduit par le backend. Affichable tel quel.
 */
export interface ProblemFieldError {
  /** Chemin du champ concerné (`email`, `user.name`, `items.0.qty`). */
  path: string;
  /** Code technique (Zod, SQLSTATE) — non destiné à l'affichage. */
  code: string;
  /** Message traduit par le backend (langue de l'utilisateur). */
  message: string;
}

/**
 * Corps d'une réponse `application/problem+json` (RFC 9457) — format
 * STANDARD produit par `ProblemDetailsFilter` (backend) et par les
 * route handlers BFF (`app/api/*`) sur erreur.
 *
 * ⚠️ **`status` toujours présent** — code HTTP de la réponse. Utiliser
 *    `ApiError.status` (getter) pour un accès typé.
 *
 * ⚠️ **`code` optionnel mais recommandé** — identifiant stable pour
 *    brancher (`auth.invalid_credentials`, `oauth.disabled`…). Le
 *    backend ne le pose PAS sur les erreurs génériques (500, network).
 *
 * ⚠️ **`correlationId`** — identifiant de requête backend. Inclure dans
 *    les rapports Sentry pour relier erreur client ↔ logs serveur.
 */
export interface ProblemDetail {
  /** URI identifiant le type d'erreur (stable, non traduit). */
  type: string;
  /** Résumé court lisible — traduit par le backend dans la langue du user. */
  title: string;
  /** Code HTTP (400, 403, 404, 409, 422, 429, 500, 502, 503, 504…). */
  status: number;
  /** Description longue — traduite si générique, sinon message métier spécifique. */
  detail?: string;
  /** Chemin de la requête qui a échoué (`/v1/auth/login`). */
  instance?: string;
  /** Code applicatif stable (ex. `auth.invalid_credentials`). Non traduit. */
  code?: string;
  /** Identifiant de corrélation pour relier aux logs serveur. */
  correlationId?: string;
  /** Délai en secondes avant de pouvoir réessayer une requête limitée. */
  retryAfterSeconds?: number;
  /** Erreurs par champ (validation Zod, CHECK violations). */
  errors?: ProblemFieldError[];
  /** Stack trace serveur — présent UNIQUEMENT en dev. Jamais en prod. */
  stack?: string;
  /** ⚠️ Signale que le 401 vient d'un MFA manquant — pas d'identifiants invalides. */
  requiresMfa?: boolean;
  /**
   * Challenge token HMAC signé — présent UNIQUEMENT quand
   * `code === 'auth.mfa_required'`. À transmettre tel quel à
   * `POST /v1/auth/mfa/challenge` avec `{ totpCode }` OU
   * `{ recoveryCode }`. TTL 5 min.
   *
   * ⚠️ **Ne PAS logger ni stocker ce token** — il vaut un mot de passe
   *    temporaire (permet de valider un TOTP sans re-fournir le mot de
   *    passe pendant 5 min).
   */
  challengeToken?: string;
}

/**
 * Extrait un message UTILISATEUR d'un corps problem+json quelconque
 * (déjà typé `ProblemDetail`, ou payload brut après `response.json()`).
 *
 * ⚠️ **Fallback `detail` → `title`** — `detail` est plus précis (peut
 *    être un message métier custom), `title` est plus générique mais
 *    TOUJOURS présent.
 *
 * ⚠️ **Retourne `null`** si l'input n'est pas un objet exploitable —
 *    le caller décide du fallback final.
 *
 * ⚠️ **Différence avec `getErrorMessage(e)`** — `getErrorMessage` prend
 *    une erreur (ApiError/Error/unknown), celle-ci prend un corps JSON
 *    déjà parsé. Utile dans le BFF (`problemResponse`) quand on a
 *    `data: unknown` en main.
 *
 * @param value Objet brut (`data` d'un `response.json()`).
 * @returns `detail` (trimmed), sinon `title` (trimmed), sinon `null`.
 */
export function getProblemMessage(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;

  if ('detail' in value && typeof value.detail === 'string' && value.detail.trim()) {
    return value.detail;
  }
  if ('title' in value && typeof value.title === 'string' && value.title.trim()) {
    return value.title;
  }
  return null;
}

// ════════════════════════════════════════════════════════════════════════════
// CLASSE ApiError
// ════════════════════════════════════════════════════════════════════════════

/**
 * Erreur typée pour les réponses HTTP non-2xx.
 *
 * ⚠️ **`instanceof ApiError`** — utilitaire pour distinguer une erreur
 *    API d'une erreur JS native. TOUJOURS préférer `isApiError(e)` pour
 *    rester safe à travers les boundaries Next.js (sérialisation,
 *    Worker).
 *
 * ⚠️ **`message` = `title`** — `Error.message` est peuplée avec
 *    `problem.title` pour compatibilité avec les logs génériques
 *    (`console.error(err)` affiche un message utile). Pour un message
 *    utilisateur, préférer `getErrorMessage(e)`.
 */
export class ApiError extends Error {
  /** Corps problem-details complet (RFC 9457). */
  readonly problem: ProblemDetail;
  /** Délai demandé par l'API avant une nouvelle tentative, s'il est fourni. */
  readonly retryAfterMs: number | null;

  constructor(problem: ProblemDetail, retryAfterMs: number | null = null) {
    super(problem.title || `HTTP ${problem.status}`);
    this.name = 'ApiError';
    this.problem = problem;
    this.retryAfterMs = retryAfterMs;
    // Restaure la chaîne de prototype — sinon `instanceof` casse après
    // passage dans certains bundlers (turbopack, Workers).
    Object.setPrototypeOf(this, ApiError.prototype);
  }

  /** Code HTTP (`problem.status`). */
  get status(): number {
    return this.problem.status;
  }

  /** Code applicatif stable — ex. `auth.invalid_credentials`. */
  get code(): string | undefined {
    return this.problem.code;
  }

  /** Description longue (`problem.detail`) — préférer `getErrorMessage()`. */
  get detail(): string | undefined {
    return this.problem.detail;
  }

  /** Identifiant de corrélation backend. */
  get correlationId(): string | undefined {
    return this.problem.correlationId;
  }

  /** Erreurs par champ — utilisé par `getFieldErrors()`. */
  get errors(): ProblemFieldError[] | undefined {
    return this.problem.errors;
  }
}

// ════════════════════════════════════════════════════════════════════════════
// TYPE GUARDS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Vérifie si une valeur est une `ApiError`.
 *
 * ⚠️ **Pas `instanceof`** — utilise un check structurel
 *    (`name === 'ApiError'` + `problem` objet + `problem.status` number)
 *    pour rester robuste quand l'erreur traverse une boundary Next.js
 *    (Server Component → Client Component, Worker, sérialisation RSC).
 */
export function isApiError(e: unknown): e is ApiError {
  return (
    typeof e === 'object' &&
    e !== null &&
    (e as { name?: string }).name === 'ApiError' &&
    typeof (e as { problem?: unknown }).problem === 'object' &&
    (e as { problem: ProblemDetail }).problem !== null &&
    typeof (e as { problem: ProblemDetail }).problem.status === 'number'
  );
}

/** Vérifie si l'erreur est un 401 Unauthorized. */
export function isUnauthorized(e: unknown): boolean {
  return isApiError(e) && e.status === 401;
}

/** Vérifie si l'erreur est un 403 Forbidden. */
export function isForbidden(e: unknown): boolean {
  return isApiError(e) && e.status === 403;
}

/** Vérifie si l'erreur est un 404 Not Found. */
export function isNotFound(e: unknown): boolean {
  return isApiError(e) && e.status === 404;
}

/** Vérifie si l'erreur est un 409 Conflict. */
export function isConflict(e: unknown): boolean {
  return isApiError(e) && e.status === 409;
}

/** Vérifie si l'erreur est un 422 Unprocessable Entity. */
export function isUnprocessable(e: unknown): boolean {
  return isApiError(e) && e.status === 422;
}

/** Vérifie si l'erreur est un 429 Too Many Requests. */
export function isRateLimited(e: unknown): boolean {
  return isApiError(e) && e.status === 429;
}

/**
 * Convertit un header HTTP `Retry-After` (secondes ou date HTTP) en délai.
 * Les valeurs absurdes sont bornées à 24 heures pour éviter un overflow timer.
 */
export function parseRetryAfterMs(value: string | null, now = Date.now()): number | null {
  if (!value?.trim()) return null;

  const trimmed = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds)
      ? Math.min(Math.ceil(seconds * 1_000), 24 * 60 * 60 * 1_000)
      : null;
  }

  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) return null;
  return Math.min(Math.max(0, timestamp - now), 24 * 60 * 60 * 1_000);
}

/** Délai `Retry-After` conservé sur une erreur HTTP normalisée. */
export function getRetryAfterMs(error: unknown): number | null {
  if (!isApiError(error)) return null;
  const retryAfterMs = error.retryAfterMs;
  return typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs >= 0
    ? retryAfterMs
    : null;
}

/** Vérifie si l'erreur est un 5xx (serveur / gateway). */
export function isServerError(e: unknown): boolean {
  return isApiError(e) && e.status >= 500 && e.status < 600;
}

/**
 * Vérifie si l'erreur contient des erreurs par champ (validation).
 *
 * ⚠️ **Indépendant du status** — le backend renvoie `errors[]` sur 400
 *    (Zod) ET sur 422 (CHECK violation). Ce guard matche les deux.
 */
export function isValidationError(e: unknown): e is ApiError {
  return isApiError(e) && Array.isArray(e.problem.errors) && e.problem.errors.length > 0;
}

/**
 * Vérifie si l'erreur est une erreur réseau (fetch failed, DNS, offline).
 *
 * ⚠️ **Produit UNIQUEMENT par `toApiError`** — le backend ne renvoie
 *    jamais ce slug (il n'y a pas de réponse HTTP quand le réseau
 *    est down).
 */
export function isNetworkError(e: unknown): boolean {
  return isApiError(e) && e.problem.type === 'https://guc.cm/errors/network-error';
}

/**
 * Vérifie si l'erreur est un timeout (`AbortSignal.timeout`).
 *
 * ⚠️ **Produit UNIQUEMENT par `toApiError`** — idem `isNetworkError`.
 */
export function isTimeoutError(e: unknown): boolean {
  return isApiError(e) && e.problem.type === 'https://guc.cm/errors/network-timeout';
}

/**
 * Politique globale React Query : au plus deux retries sur les erreurs
 * transitoires uniquement. Les refus d'accès et erreurs métier échouent
 * immédiatement afin d'éviter les boucles de requêtes.
 */
export function shouldRetryTransientQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  if (isNetworkError(error) || isTimeoutError(error) || isRateLimited(error)) return true;
  return isApiError(error) && [502, 503, 504].includes(error.status);
}

/** Backoff borné et exponentiel partagé par les queries React Query. */
export function transientQueryRetryDelay(attempt: number, error?: unknown): number {
  const retryAfterMs = getRetryAfterMs(error);
  if (retryAfterMs !== null) return retryAfterMs;

  const ceiling = Math.min(1_000 * 2 ** attempt, 8_000);
  return Math.floor(ceiling * (0.7 + Math.random() * 0.3));
}

/**
 * Vérifie si l'erreur est un contrôle de flux Next.js
 * (`redirect()`, `notFound()`).
 *
 * ⚠️ **À utiliser AVANT `toApiError`** si vous wrappez du code Server
 *    Component dans un `try/catch`. Ces erreurs ne sont PAS des erreurs
 *    applicatives — elles signalent à Next.js de faire une action
 *    (redirection, 404). Les wraper casserait le flow.
 *
 *    Pattern correct :
 *    ```tsx
 *    try { const data = await serverFetch(...); }
 *    catch (raw) {
 *      if (isNextControlFlowError(raw)) throw raw; // ← impératif
 *      return <ErrorView error={toApiError(raw)} />;
 *    }
 *    ```
 *
 * ⚠️ **`toApiError` re-throw déjà ces erreurs** — si vous ne les
 *    catch pas vous-même, `toApiError(raw)` les laisse passer. Ce guard
 *    est utile pour les cas où vous voulez un contrôle explicite.
 */
export function isNextControlFlowError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const digest = (e as { digest?: unknown }).digest;
  if (typeof digest === 'string' && digest.startsWith('NEXT_')) return true;
  if (e.name === 'NEXT_REDIRECT' || e.name === 'NEXT_NOT_FOUND') return true;
  return false;
}

// ════════════════════════════════════════════════════════════════════════════
// EXTRACTEURS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Extrait le dictionnaire `{ path: message }` des erreurs par champ.
 *
 * ⚠️ **Déduplication** — si deux erreurs portent le même `path`, la
 *    PREMIÈRE est conservée (ordre d'apparition déterministe). Le
 *    backend envoie normalement des paths uniques.
 *
 * ⚠️ **Filtre les entrées vides** — `path` et `message` doivent être
 *    non-vides pour être conservés (défense contre un backend buggé).
 *
 * @returns Dictionnaire vide `{}` si `e` n'est pas une `ApiError` avec
 *          `errors[]`. Sinon `{ email: 'Email déjà utilisé', ... }`.
 *
 * @example
 *   catch (err) {
 *     const fieldErrors = getFieldErrors(err);
 *     for (const [path, message] of Object.entries(fieldErrors)) {
 *       form.setError(path, { message });
 *     }
 *   }
 */
export function getFieldErrors(e: unknown): Record<string, string> {
  if (!isApiError(e) || !Array.isArray(e.problem.errors)) return {};
  const out: Record<string, string> = {};
  for (const fe of e.problem.errors) {
    if (
      typeof fe.path === 'string' &&
      fe.path.length > 0 &&
      typeof fe.message === 'string' &&
      fe.message.length > 0 &&
      !(fe.path in out)
    ) {
      out[fe.path] = fe.message;
    }
  }
  return out;
}

/**
 * Extrait le slug RFC 9457 (`type` sans le préfixe
 * `https://guc.cm/errors/`).
 *
 * ⚠️ **Différent de `getErrorCode`** — le slug identifie la FAMILLE
 *    d'erreur (`unique-violation`, `not-found`, `conflict`) tandis que
 *    `code` identifie le cas métier précis (`auth.invalid_credentials`,
 *    `oauth.disabled`). Les deux sont utiles, mais `code` est plus
 *    spécifique pour brancher.
 *
 * @returns Slug (`unique-violation`) ou `undefined` si pas ApiError.
 */
export function getErrorSlug(e: unknown): string | undefined {
  if (!isApiError(e)) return undefined;
  const type = e.problem.type;
  const prefix = 'https://guc.cm/errors/';
  return type.startsWith(prefix) ? type.slice(prefix.length) : type;
}

/**
 * Extrait le code applicatif stable (`problem.code`).
 *
 * @returns Le code (`auth.invalid_credentials`) ou `undefined` si
 *          absent (erreurs génériques 500, network, etc.).
 *
 * @example
 *   if (getErrorCode(err) === ErrorCode.OAUTH_DISABLED) {
 *     redirect('/login?oauth_disabled=1');
 *   }
 */
export function getErrorCode(e: unknown): string | undefined {
  return isApiError(e) ? e.problem.code : undefined;
}

/**
 * Extrait un message UTILISATEUR depuis une erreur quelconque.
 *
 * Ordre de préférence :
 *   1. `problem.detail` — traduit par le backend (générique) OU message
 *      métier spécifique (« Email déjà utilisé »).
 *   2. `problem.title` — fallback traduit par le backend.
 *   3. `Error.message` — pour les erreurs JS natives (rare).
 *   4. `fallback` — message par défaut fourni par l'appelant.
 *
 * ⚠️ **Pour un affichage localisé côté frontend** — préférer
 *    `t(\`errors.${getErrorCode(e)}\`)` avec une clé i18n dédiée, qui
 *    permet de personnaliser le texte sans dépendre du backend.
 *    `getErrorMessage` est un FALLBACK pour les cas où le backend
 *    n'a pas de traduction (erreurs 5xx, network).
 *
 * @param e Erreur quelconque.
 * @param fallback Message par défaut si rien d'exploitable.
 */
export function getErrorMessage(
  e: unknown,
  fallback = 'Une erreur est survenue. Réessayez dans quelques instants.',
): string {
  if (isApiError(e)) {
    if (typeof e.problem.detail === 'string' && e.problem.detail.trim().length > 0) {
      return e.problem.detail;
    }
    if (typeof e.problem.title === 'string' && e.problem.title.trim().length > 0) {
      return e.problem.title;
    }
  }
  if (e instanceof Error && e.message.trim().length > 0) {
    return e.message;
  }
  return fallback;
}

/**
 * Donne une clé de traduction aux titres HTTP génériques, qui ne sont
 * pas destinés à être affichés tels quels (« Bad Request », etc.).
 * Une erreur applicative 500 devient une erreur inattendue; seules les
 * réponses de passerelle 502/503/504 signalent un service indisponible.
 */
export type HttpErrorMessageKey =
  | 'requestNotProcessed'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'rateLimited'
  | 'serviceUnavailable'
  | 'databaseUnavailable'
  | 'unexpectedError';

export function getHttpErrorMessageKey(error: unknown): HttpErrorMessageKey | null {
  if (isApiError(error)) {
    if (error.problem.code === 'db.unavailable') return 'databaseUnavailable';
    if ([400, 405, 408, 413, 415, 422].includes(error.status)) {
      return 'requestNotProcessed';
    }
    if (error.status === 403) return 'forbidden';
    if (error.status === 404) return 'notFound';
    if (error.status === 409) return 'conflict';
    if (error.status === 429) return 'rateLimited';
    if (error.status >= 500) {
      return [502, 503, 504].includes(error.status) ? 'serviceUnavailable' : 'unexpectedError';
    }
    return null;
  }

  const message = typeof error === 'string' ? error : error instanceof Error ? error.message : '';
  const title = message.trim().toLowerCase().replace(/[.!]$/, '');

  if (['bad request', 'validation failed', 'request rejected'].includes(title)) {
    return 'requestNotProcessed';
  }
  if (title === 'not found') return 'notFound';
  if (title === 'conflict') return 'conflict';
  if (['too many requests', 'rate limit exceeded'].includes(title)) {
    return 'rateLimited';
  }
  if (
    [
      'bad gateway',
      'service unavailable',
      'gateway timeout',
      'http 502',
      'http 503',
      'http 504',
    ].includes(title)
  ) {
    return 'serviceUnavailable';
  }
  if (['internal server error', 'http 500'].includes(title)) return 'unexpectedError';
  return null;
}

/**
 * Extrait l'identifiant de corrélation backend (`problem.correlationId`).
 *
 * ⚠️ **Usage** — inclure dans les rapports Sentry/bug report pour
 *    permettre au support de retrouver la requête dans les logs serveur.
 *
 * @example
 *   Sentry.captureException(err, {
 *     tags: { correlationId: getErrorCorrelationId(err) },
 *   });
 */
export function getErrorCorrelationId(e: unknown): string | undefined {
  return isApiError(e) ? e.problem.correlationId : undefined;
}

// ════════════════════════════════════════════════════════════════════════════
// NORMALISATION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Normalise N'IMPORTE QUELLE erreur en `ApiError` uniforme.
 *
 * ⚠️ **Contrôle de flux Next.js — RE-THROW** — les erreurs
 *    `NEXT_REDIRECT` / `NEXT_NOT_FOUND` (lancées par `redirect()` /
 *    `notFound()`) sont **re-throwées** telles quelles, PAS wrappées.
 *    Sinon la redirection ou le 404 serait silencieusement cassé
 *    (affiché comme « Erreur inattendue »). Voir `isNextControlFlowError`.
 *
 * ⚠️ **Types d'entrée acceptés** :
 *    - `ApiError`            → retournée telle quelle (idempotent).
 *    - `AbortError` /
 *      `TimeoutError`        → `ApiError` slug `network-timeout`,
 *                              status 504, code `client.network_timeout`.
 *    - `TypeError` fetch     → `ApiError` slug `network-error`,
 *                              status 502, code `client.network_error`.
 *    - Autre `Error`         → `ApiError` slug `internal-error`,
 *                              status 500, code `client.unexpected_error`.
 *                              `detail` conservé pour logs Sentry.
 *    - Inconnu (string, etc.)→ `ApiError` slug `unknown-error`,
 *                              status 500, code `client.unknown_error`.
 *    - `NEXT_REDIRECT` /
 *      `NEXT_NOT_FOUND`      → **re-throw** (voir ci-dessus).
 *
 * ⚠️ **Pattern d'usage** — uniformiser les `catch` :
 *    ```ts
 *    try { await api.post(...); }
 *    catch (raw) {
 *      const err = toApiError(raw);
 *      if (err.status === 401) redirect('/login');
 *      toast.error(getErrorMessage(err));
 *    }
 *    ```
 *    Sans se soucier du type réel (`TypeError`, `AbortError`, `ApiError`).
 *
 * @param e Erreur quelconque (ApiError, Error natif, string, null…).
 * @returns Une `ApiError` uniforme.
 * @throws Re-throw `NEXT_REDIRECT` / `NEXT_NOT_FOUND` (contrôle de flux).
 */
export function toApiError(e: unknown): ApiError {
  // 0. Contrôle de flux Next.js — laisser passer (impératif).
  if (isNextControlFlowError(e)) {
    throw e;
  }

  // 1. Déjà une ApiError — idempotent.
  if (isApiError(e)) return e;

  // 2. AbortError / TimeoutError → timeout.
  if (e instanceof Error && (e.name === 'AbortError' || e.name === 'TimeoutError')) {
    return new ApiError({
      type: 'https://guc.cm/errors/network-timeout',
      title: 'Délai de réponse dépassé',
      status: 504,
      detail:
        'Le serveur met trop de temps à répondre. Vérifiez votre connexion ' + 'et réessayez.',
      code: 'client.network_timeout',
    });
  }

  // 3. TypeError fetch → réseau.
  if (e instanceof TypeError && /fetch|network/i.test(e.message)) {
    return new ApiError({
      type: 'https://guc.cm/errors/network-error',
      title: 'Connexion impossible',
      status: 502,
      detail: 'Impossible de joindre le serveur. Vérifiez votre connexion internet.',
      code: 'client.network_error',
    });
  }

  // 4. Error natif → internal-error (message conservé pour logs).
  if (e instanceof Error) {
    return new ApiError({
      type: 'https://guc.cm/errors/internal-error',
      title: 'Erreur inattendue',
      status: 500,
      detail: e.message,
      code: 'client.unexpected_error',
    });
  }

  // 5. Inconnu.
  return new ApiError({
    type: 'https://guc.cm/errors/unknown-error',
    title: 'Erreur inconnue',
    status: 500,
    detail: String(e),
    code: 'client.unknown_error',
  });
}

// ════════════════════════════════════════════════════════════════════════════
// CATALOGUES (documentation + autocomplete — pas de validation runtime)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Slugs de type RFC 9457 émis par le backend — voir
 * `apps/api/src/common/filters/problem-details.filter.ts`.
 *
 * ⚠️ **Pas une validation runtime** — un slug inconnu reste valide
 *    (le backend peut en ajouter). Ces constantes servent :
 *      - à documenter les cas gérés ;
 *      - à auto-compléter les `switch` (`case ErrorSlug.UNIQUE_VIOLATION:`) ;
 *      - à typer un use-case qui veut gérer une erreur spécifique.
 *
 * ⚠️ **Le slug est dérivé du `status` OU du `SQLSTATE`** — voir
 *    `SQLSTATE_TO_HTTP` + `fromHttpResponse` backend. Les slugs
 *    `network-*` sont synthétisés par `toApiError` (frontend only).
 */
export const ErrorSlug = {
  // ── Status-based (ProblemDetailsFilter.fromHttpResponse) ──
  BAD_REQUEST: 'bad-request',
  UNAUTHORIZED: 'unauthorized',
  FORBIDDEN: 'forbidden',
  NOT_FOUND: 'not-found',
  METHOD_NOT_ALLOWED: 'method-not-allowed',
  REQUEST_TIMEOUT: 'request-timeout',
  CONFLICT: 'conflict',
  PAYLOAD_TOO_LARGE: 'payload-too-large',
  UNSUPPORTED_MEDIA_TYPE: 'unsupported-media-type',
  UNPROCESSABLE_ENTITY: 'unprocessable-entity',
  TOO_MANY_REQUESTS: 'too-many-requests',
  INTERNAL_ERROR: 'internal-error',
  SERVICE_UNAVAILABLE: 'service-unavailable',
  // ── SQLSTATE-based (SQLSTATE_TO_HTTP) ──
  NOT_NULL_VIOLATION: 'not-null-violation',
  FOREIGN_KEY_VIOLATION: 'foreign-key-violation',
  UNIQUE_VIOLATION: 'unique-violation',
  CHECK_VIOLATION: 'check-violation',
  EXCLUSION_VIOLATION: 'exclusion-violation',
  INSUFFICIENT_PRIVILEGE: 'insufficient-privilege',
  OBJECT_NOT_IN_PREREQUISITE_STATE: 'object-not-in-prerequisite-state',
  BUSINESS_RULE_VIOLATION: 'business-rule-violation',
  SERIALIZATION_FAILURE: 'serialization-failure',
  DEADLOCK_DETECTED: 'deadlock-detected',
  STATEMENT_TIMEOUT: 'statement-timeout',
  // ── Autres ──
  VALIDATION_FAILED: 'validation-failed',
  DATABASE_ERROR: 'database-error',
  UNKNOWN_ERROR: 'unknown-error',
  // ── Frontend-only (toApiError) ──
  NETWORK_ERROR: 'network-error',
  NETWORK_TIMEOUT: 'network-timeout',
} as const;

/** Union des slugs connus (pour autocomplete + exhaustivité switch). */
export type KnownErrorSlug = (typeof ErrorSlug)[keyof typeof ErrorSlug];

/**
 * Codes applicatifs STABLES émis par le backend (`problem.code`) —
 * utilisés pour brancher côté frontend et pour la traduction
 * (`t(\`errors.${code}\`)`).
 *
 * ⚠️ **Non exhaustif** — chaque feature peut ajouter ses propres codes
 *    (`invitations.already_accepted`, `suggestions.already_resolved`,
 *    `marketplace.already_published`…). Cette liste documente les
 *    codes les plus transverses, surtout ceux qui demandent un
 *    traitement UI spécifique (refresh auth, redirection, retry).
 *
 * ⚠️ **Pattern** — `<domain>.<action>`, aligné sur les slugs i18n
 *    (`errors.<domain>.<action>.title`, `errors.<domain>.<action>.detail`).
 */
export const ErrorCode = {
  // ── Auth — Login ──
  AUTH_INVALID_CREDENTIALS: 'auth.invalid_credentials',
  AUTH_PASSWORD_LOGIN_UNAVAILABLE: 'auth.password_login_unavailable',
  AUTH_PASSWORD_RESET_RATE_LIMITED: 'auth.password_reset_rate_limited',
  AUTH_USER_DISABLED: 'auth.user_disabled',
  AUTH_USER_LOCKED: 'auth.user_locked',
  AUTH_USER_NOT_FOUND: 'auth.user_not_found',
  AUTH_SESSION_REQUIRED: 'auth.session_required',
  AUTH_SESSION_NOT_FOUND: 'auth.session_not_found',
  AUTH_SESSION_CONTEXT_MISSING: 'auth.session_context_missing',

  // ── Auth — MFA ──
  AUTH_MFA_REQUIRED: 'auth.mfa_required',
  AUTH_PENDING_VERIFICATION: 'auth.pending_verification',
  AUTH_MFA_INVALID: 'auth.mfa_invalid',
  AUTH_MFA_CHALLENGE_INVALID: 'auth.mfa_challenge_invalid',
  AUTH_MFA_CHALLENGE_EXPIRED: 'auth.mfa_challenge_expired',
  AUTH_MFA_CHALLENGE_TOO_MANY_ATTEMPTS: 'auth.mfa_challenge_too_many_attempts',
  AUTH_MFA_CHALLENGE_FINGERPRINT_MISMATCH: 'auth.mfa_challenge_fingerprint_mismatch',
  AUTH_MFA_ALREADY_ENROLLED: 'auth.mfa_already_enrolled',

  // ── Auth — Register ──
  AUTH_EMAIL_TAKEN: 'auth.email_taken',
  AUTH_PHONE_TAKEN: 'auth.phone_taken',
  AUTH_CONTACT_REQUIRED: 'auth.contact_required',
  AUTH_CONSENT_REQUIRED: 'auth.consent_required',
  AUTH_CONSENT_OUTDATED: 'auth.consent_outdated',
  AUTH_PASSWORD_WEAK: 'auth.password_weak',

  // ── Auth — Verification challenges (OTP) ──
  AUTH_CHALLENGE_INVALID: 'auth.challenge_invalid',
  AUTH_CHALLENGE_EXPIRED: 'auth.challenge_expired',
  AUTH_CHALLENGE_ATTEMPTS_EXCEEDED: 'auth.challenge_attempts_exceeded',
  AUTH_CHALLENGE_WRONG_PURPOSE: 'auth.challenge_wrong_purpose',

  // ── Auth — Password change ──
  AUTH_PASSWORD_CHANGE_INVALID: 'auth.password_change_invalid',
  AUTH_PASSWORD_CHANGE_REQUIRED: 'auth.password_change_required',

  // ── OAuth ──
  OAUTH_DISABLED: 'oauth.disabled',
  OAUTH_PROVIDER_DISABLED: 'oauth.provider_disabled',
  OAUTH_PROVIDER_UNKNOWN: 'oauth.provider_unknown',
  OAUTH_STATE_INVALID: 'oauth.state_invalid',
  OAUTH_STATE_EXPIRED: 'oauth.state_expired',
  OAUTH_STATE_ALREADY_USED: 'oauth.state_already_used',
  OAUTH_STATE_USER_MISMATCH: 'oauth.state_user_mismatch',
  OAUTH_EMAIL_MISSING: 'oauth.email_missing',
  OAUTH_EMAIL_UNVERIFIED: 'oauth.email_unverified',
  OAUTH_EXCHANGE_FAILED: 'oauth.exchange_failed',
  OAUTH_USERINFO_FAILED: 'oauth.userinfo_failed',
  OAUTH_ALREADY_LINKED: 'oauth.already_linked',
  OAUTH_IDENTITY_LINKED_ELSEWHERE: 'oauth.identity_linked_elsewhere',
  OAUTH_LAST_AUTH_METHOD: 'oauth.last_auth_method',
  OAUTH_NOT_LINKED: 'oauth.not_linked',

  // ── Marketplace ──
  MARKETPLACE_ORGANIZATION_NOT_FOUND: 'marketplace.organization_not_found',

  // ── BFF (route handlers Next.js) ──
  BFF_INVALID_JSON: 'bff.invalid_json',
  BFF_BACKEND_UNREACHABLE: 'bff.backend_unreachable',
  BFF_INVALID_BACKEND_RESPONSE: 'bff.invalid_backend_response',
  BFF_MISSING_SESSION_COOKIE: 'bff.missing_session_cookie',

  // ── Client (toApiError — frontend only) ──
  CLIENT_NETWORK_ERROR: 'client.network_error',
  CLIENT_NETWORK_TIMEOUT: 'client.network_timeout',
  CLIENT_UNEXPECTED_ERROR: 'client.unexpected_error',
  CLIENT_UNKNOWN_ERROR: 'client.unknown_error',
} as const;

/** Union des codes connus (pour autocomplete + exhaustivité switch). */
export type KnownErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
