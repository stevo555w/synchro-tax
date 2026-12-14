/**
 * Rôle : Porte d'accès aux tables RLS. `TenantContextRunner.run()` ouvre
 * une transaction, pose `app.user_id` + `app.organization_ids`, exécute la
 * closure, commit/rollback. `TenantContextRunner.runAsSystem()` ouvre une
 * transaction sur le pool **admin** avec `SET LOCAL row_security = off` —
 * réservé aux lookups publics.
 *
 * Dépend de :
 *   - `apps/api/src/database/pool.ts` (`Pool`, `AdminPool`)
 *   - `apps/api/src/database/sanitize.ts` (`sanitizeDbMessage`) — **feuille**
 *   - `apps/api/src/database/pg-errors.ts` (`PG_NETWORK_CODES`) — **feuille**
 *     (importe le filtre, mais pas `tenant-context`)
 *
 * ⚠️ **NE JAMAIS importer `sanitizeDbMessage` depuis ce fichier dans
 *    `pool.ts`** — c'était la cause du `UndefinedDependencyException` :
 *    cycle `pool.ts ↔ tenant-context.ts` qui rendait `Pool`/`AdminPool`
 *    `undefined` à l'injection Nest. `sanitize.ts` doit rester feuille.
 *
 * Ressources DB touchées : toutes les tables soumises à RLS (via les
 * policies qui lisent `app.user_id` et `app.organization_ids`).
 *
 * À respecter :
 *   - Une transaction par opération de dépôt — pas de session longue.
 *   - `run()` utilise **uniquement** le pool `Pool` (rôle `guc_api`).
 *   - `runAsSystem()` utilise **uniquement** le pool `AdminPool` (rôle
 *     `postgres`). `SET LOCAL row_security = off` échoue sur `guc_api`.
 *   - `set_config(..., true)` = `LOCAL` à la transaction : pas de fuite
 *     entre transactions réutilisant la même connexion poolée.
 *   - `statement_timeout` posé en `SET LOCAL` — la config pool est une
 *     borne haute, la transaction impose la sienne.
 *   - Les policies doivent utiliser
 *     `NULLIF(current_setting('app.user_id', true), '')::uuid`.
 *   - **Ne jamais logger `ctx.userId`** ni `ctx.organizationIds` au niveau
 *     `info` — niveau `debug` maximum.
 *   - **Le `client.connect()` doit être HORS du try/catch de la
 *     transaction** mais **DANS un try/catch dédié** — sinon une erreur
 *     réseau/DNS fuit brute jusqu'au `ProblemDetailsFilter` (bug corrigé
 *     ici ligne `run()`/`runAsSystem()`).
 *
 * Migrations d'origine : 0011_row_level_security, 0021_rls_supabase_hardening
 */

import {
  GatewayTimeoutException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { PoolClient, QueryResultRow } from 'pg';
import { AdminPool, Pool } from './pool';
import { PG_NETWORK_CODES } from './pg-errors';
import { sanitizeDbMessage } from './sanitize';

const logger = new Logger('TenantContextRunner');

// Compat : ancien chemin d'import `'./tenant-context'` pour
// `sanitizeDbMessage` — évite de casser les appelants existants.
export { sanitizeDbMessage } from './sanitize';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte tenant posé sur chaque requête HTTP par les guards.
 *
 * - `userId` : `null` pour les opérations anonymes (login, register,
 *   preview/accept d'invitation, marketplace).
 * - `organizationIds` : liste des organisations accessibles au compte. La
 *   RLS applique `organization_id = ANY (app_organization_ids())`.
 */
export interface TenantContext {
  userId: string | null;
  organizationIds: string[];
  /** Active country scope for platform tax resources; null means global. */
  taxCountryCode?: string | null;
}

/**
 * Client transactionnel fourni à la closure de `run()` / `runAsSystem()`.
 * `R` doit étendre `QueryResultRow` (contrainte `pg`).
 */
export interface TenantQuery {
  query: <R extends QueryResultRow = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ) => Promise<{ rows: R[]; rowCount: number | null }>;
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Pose les variables de session RLS + les bornes de transaction sur la
 * connexion courante. Appelé par `run()`, **pas** par `runAsSystem()` —
 * le pool admin ne lit pas ces variables.
 *
 * @internal
 */
async function applyRlsContext(
  client: { query: (sql: string, params?: unknown[]) => Promise<unknown> },
  ctx: TenantContext,
): Promise<void> {
  // Pose les paramètres locaux à la transaction en un seul aller-retour SQL.
  // Le login ouvre plusieurs transactions courtes ; séparer ces réglages
  // multipliait la latence du pooler pour chaque dépôt.
  await client.query(
    `SELECT
       set_config('statement_timeout', '5000', true),
       set_config('idle_in_transaction_session_timeout', '10000', true),
       set_config('app.user_id', $1, true),
       set_config('app.organization_ids', $2, true),
       set_config('app.tax_country_code', $3, true)`,
    [ctx.userId ?? '', ctx.organizationIds.join(','), ctx.taxCountryCode ?? ''],
  );
}

/**
 * Mappe une erreur d'acquisition **ou** de requête `pg` → exception HTTP
 * sûre. Ne JAMAIS laisser sortir le message brut du driver.
 *
 * Décision :
 *   - `op === 'connect'`  : toute erreur → `503` (le pool ne peut pas
 *     servir la requête, indépendamment de la cause réseau/auth).
 *   - `op === 'query'` :
 *       • code ∈ `PG_NETWORK_CODES`  → `503 db.unavailable`
 *       • code = `57014`             → `504 db.timeout`
 *       • SQLSTATE 5-char connu/inconnu → **`throw err`** (le filtre
 *         global mappe via `SQLSTATE_TO_HTTP` — sinon un `23505` unique
 *         violation deviendrait un `500` au lieu du `409` attendu).
 *       • autre                      → `500 internal.error` générique.
 *
 * @internal
 */
function toDbException(
  err: unknown,
  op: 'connect' | 'query',
  context: 'application' | 'system',
): never {
  const code =
    typeof (err as { code?: unknown })?.code === 'string'
      ? (err as { code: string }).code
      : '';

  // 1. Acquisition de connexion → toujours 503 (l'API ne peut pas servir)
  // 2. Erreur réseau au milieu d'une requête → 503
  if (op === 'connect' || PG_NETWORK_CODES.has(code)) {
    const errorName = err instanceof Error ? err.name : 'UnknownError';
    const detail =
      err instanceof Error ? sanitizeDbMessage(err.message) : 'unknown cause';
    logger.error(
      `Database ${context} ${op} failed (error=${errorName}, code=${code || 'none'}): ${detail}`,
    );
    throw new ServiceUnavailableException({
      type: 'https://guc.cm/errors/service-unavailable',
      title: 'Connexion à la base de données indisponible',
      status: 503,
      code: 'db.unavailable',
    });
  }

  // 3. Statement timeout PostgreSQL
  if (code === '57014') {
    throw new GatewayTimeoutException({
      type: 'https://guc.cm/errors/statement-timeout',
      title: 'Requête trop longue',
      status: 504,
      detail: 'La requête a dépassé le délai autorisé.',
      code: 'db.timeout',
    });
  }

  // 4. DatabaseError SQLSTATE → laisser le filtre global mapper
  //    (23505 → 409, 23502 → 422, etc.)
  if (/^[0-9A-Z]{5}$/.test(code)) {
    throw err as Error;
  }

  // 5. Autre → 500 générique (jamais le message brut)
  throw new InternalServerErrorException({
    type: 'https://guc.cm/errors/internal-error',
    title: 'Erreur interne',
    status: 500,
    detail: 'Une erreur interne est survenue.',
    code: 'internal.error',
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// RUNNER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Exécuteur transactionnel injecté par Nest. Les dépôts l'utilisent via
 * `SqlRepository` (qui délègue ses helpers).
 *
 * ⚠️ Toutes les erreurs qui sortent de `run()`/`runAsSystem()` sont **soit**
 *    une `HttpException` prête pour le filtre, **soit** un `DatabaseError`
 *    SQLSTATE que le filtre mappera. Le message brut du driver ne fuit
 *    jamais au client (voir `toDbException`).
 */
@Injectable()
export class TenantContextRunner {
  constructor(
    private readonly pool: Pool,
    private readonly adminPool: AdminPool,
  ) {}

  /**
   * Signale les attentes anormales d'acquisition d'une connexion afin de
   * distinguer la saturation du pool de la durée réelle des requêtes SQL.
   */
  private logPoolAcquire(
    poolName: 'application' | 'system',
    pool: Pool | AdminPool,
    startedAt: number,
    failed = false,
  ): void {
    const waitMs = Date.now() - startedAt;
    if (!failed && waitMs < 250) return;

    logger.warn(
      `Database pool acquire (pool=${poolName}, wait_ms=${waitMs}, ` +
        `total=${pool.totalCount}, idle=${pool.idleCount}, waiting=${pool.waitingCount}, ` +
        `failed=${failed})`,
    );
  }

  // ──────────────────────────────────────────────────────────────────────
  // MODE APPLICATIF (RLS active)
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Exécute `fn` dans une transaction RLS-aware (rôle `guc_api`).
   *
   * Toutes les requêtes exécutées dans `fn` partagent la même transaction
   * PostgreSQL et la même configuration RLS. Un `throw` dans `fn` provoque
   * un `ROLLBACK` — la transaction est intégralement annulée.
   *
   * ⚠️ `this.pool.connect()` est **hors** du try/catch de la transaction
   *    mais **dans** un try/catch dédié. Sinon une erreur DNS (`ENOTFOUND`,
   *    cas `CHANGE_ME`) remonterait brute au `ProblemDetailsFilter` sans
   *    être mappée en `503`.
   *
   * @param ctx Contexte tenant (au moins `{ userId, organizationIds }`)
   * @param fn  Closure exécutée avec le client transactionnel
   * @returns Le résultat de `fn`
   *
   * @throws ServiceUnavailableException (503) — DNS / réseau / auth DB
   * @throws GatewayTimeoutException (504) — statement_timeout PG
   * @throws ConflictException (409) — typiquement via `assertRowVersion`
   * @throws ForbiddenException (403) — typiquement via RLS / policy
   *
   * @example
   * ```ts
   * const rows = await runner.run(ctx, async (q) => {
   *   const { rows } = await q.query<InvoiceRow>(
   *     'SELECT * FROM invoices WHERE organization_id = $1',
   *     [orgId],
   *   );
   *   return rows;
   * });
   * ```
   */
  async run<T>(
    ctx: TenantContext,
    fn: (q: TenantQuery) => Promise<T>,
  ): Promise<T> {
    // 1. Acquisition isolée — mappée en 503 (réseau/DNS/auth)
    let client: PoolClient;
    const acquireStartedAt = Date.now();
    try {
      client = await this.pool.connect();
      this.logPoolAcquire('application', this.pool, acquireStartedAt);
    } catch (err) {
      this.logPoolAcquire('application', this.pool, acquireStartedAt, true);
      throw toDbException(err, 'connect', 'application');
    }

    // 2. Transaction + closure — mappée selon la cause
    try {
      await client.query('BEGIN');
      await applyRlsContext(client, ctx);
      const result = await fn({
        query: async <R extends QueryResultRow = Record<string, unknown>>(
          sql: string,
          params?: unknown[],
        ) => {
          const r = await client.query<R>(sql, params);
          return { rows: r.rows, rowCount: r.rowCount };
        },
      });
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);

      // Domain exception (ConflictException, ForbiddenException…) → inchangée
      if (err instanceof HttpException) throw err;

      throw toDbException(err, 'query', 'application');
    } finally {
      client.release();
    }
  }

  // ──────────────────────────────────────────────────────────────────────
  // MODE SYSTÈME (bypass RLS — pool admin)
  // ──────────────────────────────────────────────────────────────────────

  /**
   * Exécute `fn` dans une transaction **sans contexte RLS**
   * (`SET LOCAL row_security = off`) sur le pool admin (`postgres`).
   *
   * Appelé par `SqlRepository.queryAsSystem` / `queryOneAsSystem` /
   * `executeAsSystem`. Voir leur JSDoc pour les règles d'usage.
   *
   * ⚠️ Le rôle `postgres` (variable `DATABASE_URL_DIRECT`) est requis.
   *    `guc_api` n'a PAS `BYPASSRLS`.
   *
   * ⚠️ Pas de `set_config('app.user_id')` ici — la RLS est désactivée, les
   *    variables seraient lues mais ignorées.
   *
   * ⚠️ `statement_timeout` posé en `SET LOCAL` (5 s). Le pool a aussi 5 s
   *    en config, mais la redondance évite les oublis si quelqu'un clone
   *    `runAsSystem` dans un worker.
   *
   * @param fn Closure exécutée avec le client admin
   * @returns Le résultat de `fn`
   *
   * @example
   * ```ts
   * const invitation = await repo.queryOneAsSystem<InvitationRow>(
   *   'SELECT * FROM invitations WHERE token_hash = $1 AND deleted_at IS NULL',
   *   [hashedToken],
   * );
   * ```
   */
  async runAsSystem<T>(fn: (q: TenantQuery) => Promise<T>): Promise<T> {
    // 1. Acquisition isolée — mappée en 503
    let client: PoolClient;
    const acquireStartedAt = Date.now();
    try {
      client = await this.adminPool.connect();
      this.logPoolAcquire('system', this.adminPool, acquireStartedAt);
    } catch (err) {
      this.logPoolAcquire('system', this.adminPool, acquireStartedAt, true);
      throw toDbException(err, 'connect', 'system');
    }

    // A checked-out pg Client emits `error` directly when its socket resets.
    // The Pool's own error listener only covers idle clients, so a reset on
    // this system connection would otherwise become an unhandled EventEmitter
    // error and terminate the Nest process. Keep the listener until release;
    // the failed query still rejects and is mapped to a 503 below.
    const onClientError = (err: Error) => {
      logger.warn(
        `PG system client error (query will reject with same cause): ${sanitizeDbMessage(err.message)}`,
      );
    };
    client.on('error', onClientError);

    // 2. Transaction + closure
    try {
      await client.query('BEGIN');
      await client.query(
        `SELECT
           set_config('row_security', 'off', true),
           set_config('statement_timeout', '5000', true)`,
      );
      const result = await fn({
        query: async <R extends QueryResultRow = Record<string, unknown>>(
          sql: string,
          params?: unknown[],
        ) => {
          const r = await client.query<R>(sql, params);
          return { rows: r.rows, rowCount: r.rowCount };
        },
      });
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);

      if (err instanceof HttpException) throw err;

      throw toDbException(err, 'query', 'system');
    } finally {
      client.off('error', onClientError);
      client.release();
    }
  }
}
