/**
 * Rôle : Mapping SQLSTATE et erreurs réseau PostgreSQL → ProblemDetail
 * RFC 9457. Centralise la traduction « erreur driver → erreur HTTP
 * actionnable » pour les services qui veulent throw directement (workers,
 * cron, scripts de maintenance).
 *
 * Dépend de :
 *   - `apps/api/src/common/filters/problem-details.filter.ts`
 *     (`SQLSTATE_TO_HTTP`, `createProblem`)
 *
 * À respecter :
 *   - **Ne jamais exposer le message PostgreSQL brut** au client — le
 *     `detail` renvoyé est toujours générique.
 *   - Les erreurs **réseau** (DNS, refus de connexion, auth refusée au
 *     handshake) n'ont **pas** de SQLSTATE → mappées en `503`
 *     `db.unavailable`, pas en `500`.
 *   - Les `DatabaseError` SQLSTATE connus passent par
 *     `SQLSTATE_TO_HTTP` (filtre → 409/422/…).
 *   - Le logger doit être sanitisé côté appelant via `sanitizeDbMessage`.
 *
 * Cas d'usage typique :
 *   ```ts
 *   try {
 *     await client.query('UPDATE …');
 *   } catch (err) {
 *     throwPgError(err);   // → HttpException ProblemDetail prête
 *   }
 *   ```
 */

import { HttpException } from '@nestjs/common';
import type { DatabaseError } from 'pg';
import {
  ProblemDetail,
  SQLSTATE_TO_HTTP,
  createProblem,
} from '../common/filters/problem-details.filter';

/**
 * Codes d'erreur **sans SQLSTATE** produits par `pg` ou la couche Node
 * quand la connexion ne s'établit pas (DNS, TCP, auth au handshake,
 * base inexistante, service en démarrage).
 *
 * ⚠️ Distincts des SQLSTATE (`23xxx`, `40xxx`, `57P01`…) : ces derniers
 *    sont traités par `SQLSTATE_TO_HTTP`.
 *
 * Partagé avec `tenant-context.ts` (`toDbException`) pour garantir un
 * mapping **identique** entre le runner et les services qui `throwPgError`.
 */
export const PG_NETWORK_CODES: ReadonlySet<string> = new Set([
  'ENOTFOUND', // DNS introuvable
  'EAI_AGAIN', // DNS temporairement indisponible
  'ECONNREFUSED', // TCP refusé
  'ECONNRESET', // TCP reset
  'ETIMEDOUT', // TCP timeout
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  '28P01', // invalid_password
  '3D000', // invalid_catalog_name (base absente)
  '57P03', // cannot_connect_now (startup)
]);

/**
 * Guard : détecte une `DatabaseError` `pg` **avec SQLSTATE**.
 *
 * SQLSTATE = exactement 5 caractères `[0-9A-Z]` (RFC 5.5 / pg).
 * `ENOTFOUND` (9 chars) n'est donc **pas** un SQLSTATE — c'est ce qui
 * manquait pour que l'erreur DNS initiale remonte en 500.
 */
export function isPgError(err: unknown): err is DatabaseError {
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as { code?: unknown }).code === 'string' &&
    /^[0-9A-Z]{5}$/.test((err as { code: string }).code)
  );
}

/**
 * Guard : détecte une erreur **réseau / connexion** `pg` (pas de SQLSTATE).
 *
 * @example
 * ```ts
 * isPgNetworkError({ code: 'ENOTFOUND', message: 'getaddrinfo …' }); // true
 * isPgNetworkError({ code: '23505', message: 'duplicate key' });     // false
 * ```
 */
export function isPgNetworkError(
  err: unknown,
): err is { code: string; message: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as { code?: unknown }).code === 'string' &&
    PG_NETWORK_CODES.has((err as { code: string }).code)
  );
}

/**
 * Convertit une erreur PostgreSQL (SQLSTATE **ou** réseau) en
 * `ProblemDetail` RFC 9457.
 *
 * Ordre de résolution :
 *   1. Erreur réseau (`PG_NETWORK_CODES`) → `503 db.unavailable`
 *   2. SQLSTATE connu (`SQLSTATE_TO_HTTP`) → statut mappé (409/422/…)
 *   3. SQLSTATE inconnu ou autre erreur → `500 database-error`
 *
 * Le `detail` renvoyé est **toujours** générique — le vrai message
 * part uniquement dans les logs applicatifs (via `sanitizeDbMessage`).
 *
 * @example
 * ```ts
 * // Timeout PG
 * pgErrorToHttp({ code: '57014', message: 'canceling statement …' });
 * // → { status: 408, type: '…/statement-timeout', detail: 'Voir les logs …' }
 *
 * // DNS introuvable (cas `CHANGE_ME`)
 * pgErrorToHttp({ code: 'ENOTFOUND', message: 'getaddrinfo …' });
 * // → { status: 503, type: '…/service-unavailable', code: 'db.unavailable' }
 * ```
 */
export function pgErrorToHttp(err: unknown): ProblemDetail {
  // 1. Réseau / handshake → service indisponible
  if (isPgNetworkError(err)) {
    const problem = createProblem(
      503,
      'service-unavailable',
      'Service indisponible',
    );
    problem.code = 'db.unavailable';
    return problem;
  }

  // 2. SQLSTATE mappé
  const code = isPgError(err) ? err.code : undefined;
  const mapping = code ? SQLSTATE_TO_HTTP[code] : undefined;
  if (mapping) {
    const problem = createProblem(
      mapping.status,
      mapping.slug,
      mapping.title,
      'Voir les logs serveur pour le détail.',
    );
    problem.code = code;
    return problem;
  }

  // 3. Inconnu
  const problem = createProblem(
    500,
    'database-error',
    'Erreur base de données',
    'Une erreur interne est survenue.',
  );
  if (code) problem.code = code;
  return problem;
}

/**
 * Lève une `HttpException` Nest à partir d'une erreur PostgreSQL.
 * Utile dans les workers/cron qui n'ont pas de filtre HTTP au-dessus.
 *
 * @example
 * ```ts
 * try { await client.query('…'); }
 * catch (err) { throwPgError(err); }   // → 503 / 409 / 422 / 500
 * ```
 */
export function throwPgError(err: unknown): never {
  const problem = pgErrorToHttp(err);
  throw new HttpException(problem, problem.status);
}
