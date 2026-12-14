/**
 * Rôle : Deux pools PostgreSQL singleton.
 *
 *   - `Pool`      : rôle `guc_api` (port 6543, transaction pooler). RLS
 *                   activée. C'est le pool PAR DÉFAUT pour 100 % des
 *                   requêtes API normales.
 *   - `AdminPool` : rôle `postgres` (port 5432, direct). RLS contournable
 *                   via `SET LOCAL row_security = off`. Réservé aux lookups
 *                   publics (invitations preview/accept) et aux workers.
 *                   JAMAIS utilisé pour une requête liée à la session
 *                   utilisateur.
 *
 * Dépend de :
 *   - `apps/api/src/config/env.ts` (`DATABASE_URL`, `DATABASE_URL_DIRECT`)
 *   - `apps/api/src/database/sanitize.ts` (`sanitizeDbMessage`) — **feuille**,
 *     cet import ne crée aucune dépendance circulaire avec `tenant-context.ts`.
 *
 * À respecter :

*   - Deux instances distinctes, chacune `OnApplicationShutdown` pour fermer
 *     après le serveur HTTP et laisser finir les requêtes en cours.
 *   - `AdminPool` : `max` volontairement bas (2) — les lookups bypass RLS
 *     sont rares ; un pool large masquerait une fuite.
 *   - Aucun appel direct à `pool.connect()` hors `TenantContextRunner`.
 *     `AdminPool.connect()` n'est légitime QUE dans `TenantContextRunner.runAsSystem`.
 *   - `statement_timeout` posé en config ET en `SET LOCAL` par transaction.
 *   - **Ne jamais exposer la chaîne de connexion dans un log d'erreur** —
 *     tous les messages `'error'` du pool passent par `sanitizeDbMessage`.
 *   - **Ne PAS importer `tenant-context.ts` ici** — cycle garanti
 *     (Pool → tenant-context → Pool) qui rend `Pool`/`AdminPool`
 *     `undefined` à l'injection Nest.
 *
 * Migrations d'origine : 0011_row_level_security, 0021_rls_supabase_hardening
 */

import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { Pool as PgPool, type PoolConfig } from 'pg';
import { env } from '../config/env';
import { registerPoolErrorListeners } from './pool-error-listeners';

// ══════════════════════════════════════════════════════════════════════════════
// POOL APPLICATIF (rôle guc_api, RLS activée)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Pool principal — rôle `guc_api`, transaction pooler (port 6543).
 *
 * Toutes les requêtes exécutées via `SqlRepository.query` / `queryOne` /
 * `execute` passent par ce pool. La RLS est **toujours** active : les
 * policies PostgreSQL filtrent par `app.user_id` / `app.organization_ids`.
 *
 * ⚠️ `max: 20` — le pooler Supabase (port 6543) sert plusieurs instances
 *    applicatives ; 20 connexions par instance × N instances doit rester
 *    sous le quota du pooler (typiquement 200).
 *
 * @example
 * ```ts
 * // Injecté par Nest — jamais `new Pool()`
 * @Injectable()
 * class FooService {
 *   constructor(private readonly runner: TenantContextRunner) {}
 * }
 * ```
 */
@Injectable()
export class Pool extends PgPool implements OnApplicationShutdown {
  private readonly logger = new Logger(Pool.name);

  constructor() {
    const config: PoolConfig = {
      connectionString: env.DATABASE_URL,
      max: 20,
      min: 2, // ← CHANGÉ : 0 → 2. Pré-chauffe 2 connexions.
      //   Élimine les 5 s d'acquire sur les premières requêtes
      //   après inactivité. Coût : 2 sockets vers le pooler.
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000, // ← CHANGÉ : 5 s → 15 s.
      //   Supabase cold-connect peut prendre
      //   8-12 s (auth SASL + handshake pgbouncer).
      //   5 s = faux timeout, retry en cascade.
      statement_timeout: 10_000, // ← CHANGÉ : 5 s → 10 s.
      //   5 s est trop agressif pour /v1/me qui
      //   prend 3-5 s à cause de l'acquire (cascade).
      application_name: 'guc-api',
      allowExitOnIdle: false,
      // ── NOUVEAU — prévention TCP idle resets ─────────────────────
      keepAlive: true, // Active TCP keepalive probes to detect stale sockets.
      keepAliveInitialDelayMillis: 10_000, // Premier probe après 10 s.
      // Les probes réduisent la fenêtre de détection, sans empêcher un reset
      // serveur; les listeners client/pool gèrent ces erreurs.
    };

    super(config);

    registerPoolErrorListeners(this, this.logger, Pool.name);

    this.on('connect', () => {
      this.logger.debug('Pool: nouvelle connexion établie');
    });

    this.logger.log(
      `Pool initialisé (role=guc_api, max=${config.max}, timeout=${config.connectionTimeoutMillis}ms)`,
    );
  }

  /**
   * Ferme le pool après la fermeture du serveur HTTP pour ne pas couper
   * les requêtes en cours pendant l'arrêt.
   */
  async onApplicationShutdown(): Promise<void> {
    this.logger.log('Fermeture du pool guc_api...');
    await this.end();
    this.logger.log('Pool guc_api fermé');
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// POOL ADMINISTRATEUR (rôle postgres, bypass RLS possible)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Pool administrateur — rôle `postgres`, connexion directe (port 5432).
 *
 * **Usage strictement limité** à `TenantContextRunner.runAsSystem` qui
 * exécute `SET LOCAL row_security = off` dans une transaction dédiée.
 * Réservé à :
 *
 *   - Lookup invitation par hash de jeton (endpoints publics
 *     `POST /v1/invitations/:token/accept`, `GET /v1/invitations/:token/preview`)
 *   - Lookup organisation pour affichage d'une invitation
 *   - Workers asynchrones (outbox, webhooks)
 *
 * ⚠️ **JAMAIS** pour une requête répondant à une session utilisateur — dans
 *    ce cas la RLS est la défense en profondeur contre les IDOR. Une seule
 *    utilisation abusive contourne la sécurité multi-tenant.
 *
 * ⚠️ `max: 2` — le bypass RLS doit être l'exception, pas la règle. Un pic
 *    d'activité sur cet endpoint est le signe d'une erreur de conception.
 *
 * ⚠️ **Ne PAS ajouter** `statement_timeout` élevé — l'endpoint public est
 *    sensible au DoS. `5s` suffit pour un lookup.
 */
@Injectable()
export class AdminPool extends PgPool implements OnApplicationShutdown {
  private readonly logger = new Logger(AdminPool.name);

  constructor() {
    const config: PoolConfig = {
      connectionString: env.DATABASE_URL_DIRECT,
      max: 2,
      min: 1,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      statement_timeout: 10_000,
      application_name: 'guc-api-system',
      allowExitOnIdle: false,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    };

    super(config);

    registerPoolErrorListeners(this, this.logger, AdminPool.name);

    this.logger.log(
      `AdminPool initialisé (role=postgres, max=${config.max}, connectionTimeout=${config.connectionTimeoutMillis}ms, bypass RLS disponible)`,
    );
  }

  async onApplicationShutdown(): Promise<void> {
    this.logger.log('Fermeture de l’AdminPool...');
    await this.end();
    this.logger.log('AdminPool fermé');
  }
}
