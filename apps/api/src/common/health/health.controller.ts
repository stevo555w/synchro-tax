/**
 * Rôle : Sondes de santé.
 *   - `/health/live` : 200 si le process répond (aucune dépendance externe).
 *   - `/health/ready` : vérifie pool pg, Redis et les 4 services FastAPI.
 *     Renvoie 503 si PostgreSQL ou Redis échoue; les services FastAPI
 *     indisponibles dégradent le statut sans retirer l'API du pool.
 *
 * Dépend de :
 *   - apps/api/src/database/pool.ts (Pool — SELECT 1)
 *   - apps/api/src/common/redis/redis.service.ts (ping Redis)
 *   - apps/api/src/config/configuration.ts (URLs FastAPI + HMAC)
 *   - apps/api/src/common/decorators/public.decorator.ts
 *
 * À respecter :
 *   - `@Public()` obligatoire : le load balancer ne fournit ni cookie ni
 *     Bearer token — sinon `SessionGuard` rejetterait avec 401.
 *   - `/live` : AUCUNE dépendance externe. Le LB doit pouvoir l'appeler
 *     même si pg, Redis et FastAPI sont down.
 *   - `/ready` : timeout global 2 s pour ne pas bloquer le LB (le
 *     K8s readiness probe timeout par défaut est 1 s → 2 s est une
 *     marge de sécurité).
 *   - Les checks sont exécutés en PARALLÈLE (`Promise.allSettled`) pour
 *     que le timeout global soit respecté même si un check bloque.
 *   - Ne jamais exposer la chaîne de connexion, ni le mot de passe, ni
 *     aucun secret dans la réponse.
 *   - Le HMAC des services FastAPI est signé (X-GUC-Signature) — voir
 *     `verifySignature` dans le service FastAPI.
 */

import { Controller, Get, Logger, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { createHash, createHmac } from 'node:crypto';
import type { Response } from 'express';

import type { AppConfiguration } from '../../config/configuration';
import { Pool } from '../../database/pool';
import { Public, SkipOptionalSession } from '../decorators/public.decorator';
import { RedisService } from '../redis/redis.service';

/** Timeout global pour l'ensemble des checks de `/ready`. */
const READY_TIMEOUT_MS = 2_000;

/** Timeout par service FastAPI (évite qu'un seul service bloque tout). */
const FASTAPI_TIMEOUT_MS = 1_500;

/**
 * Statut global retourné par `/ready`.
 *   - `ok`       : tous les checks sont verts
 *   - `degraded` : au moins un service FastAPI non critique échoue
 *   - `down`     : au moins un check critique échoue → 503
 */
type ReadyStatus = 'ok' | 'degraded' | 'down';

interface CheckResult {
  /** Nom du check : `database`, `redis`, `fastapi-tax-engine`, etc. */
  name: string;
  /** `true` si le check est vert. */
  ok: boolean;
  /** Durée du check en ms (utile pour diagnostiquer les lenteurs). */
  duration_ms: number;
  /** Message d'erreur (uniquement si `ok === false`). */
  error?: string;
}

interface ReadyResponse {
  status: ReadyStatus;
  checks: CheckResult[];
  /** Version sémantique de l'API (hardcodée pour l'instant). */
  version: string;
  /** Timestamp ISO 8601 de l'exécution. */
  timestamp: string;
}

@ApiExcludeController()
@Public()
@SkipOptionalSession()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);
  private readinessChecksInFlight: Promise<CheckResult[]> | null = null;

  constructor(
    private readonly pool: Pool,
    private readonly redis: RedisService,
    private readonly config: ConfigService<AppConfiguration, true>,
  ) {}

  /**
   * Liveness probe — 200 si le process Node.js répond.
   *
   * Aucune dépendance externe : cette sonde doit réussir même si pg,
   * Redis et les FastAPI sont down. Sinon le LB/K8s tuerait un process
   * sain qui attend juste que ses dépendances reviennent.
   */
  @Get('live')
  liveness(): { status: 'ok'; timestamp: string } {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  /**
   * Readiness probe — 200 si toutes les dépendances critiques répondent,
   * 503 sinon avec le détail.
   *
   * Les checks sont exécutés en parallèle et globalement bornés à 2 s
   * (`Promise.race`) pour ne pas bloquer le load balancer.
   */
  @Get('ready')
  async readiness(
    @Res({ passthrough: true }) res: Response,
  ): Promise<ReadyResponse> {
    const checks = await this.runChecksWithTimeout();

    const failed = checks.filter((c) => !c.ok);
    const criticalFailed = failed.filter(
      (check) =>
        check.name === 'database' ||
        check.name === 'redis' ||
        check.name === 'ready-timeout',
    );
    const status: ReadyStatus =
      criticalFailed.length > 0
        ? 'down'
        : failed.length > 0
          ? 'degraded'
          : 'ok';

    if (status === 'down') {
      res.status(503);
      this.logger.warn(
        `Readiness DOWN : ${criticalFailed.map((c) => `${c.name}(${c.error ?? 'ko'})`).join(', ')}`,
      );
    } else if (status === 'degraded') {
      this.logger.warn(
        `Readiness DEGRADED : ${failed.map((c) => `${c.name}(${c.error ?? 'ko'})`).join(', ')}`,
      );
    }

    return {
      status,
      checks,
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Exécute tous les checks en parallèle.
   *
   * `Promise.allSettled` garantit qu'un check qui throw n'empêche pas
   * les autres de s'exécuter — chaque check capture ses propres erreurs
   * de toute façon.
   */
  private async runAllChecks(): Promise<CheckResult[]> {
    const fastapi = this.fastapiTargets();

    const settled = await Promise.allSettled([
      this.checkDatabase(),
      this.checkRedis(),
      ...fastapi.map((t) => this.checkFastApi(t.name, t.url)),
    ]);

    return settled.map((s) =>
      s.status === 'fulfilled'
        ? s.value
        : {
            name: 'unknown',
            ok: false,
            duration_ms: 0,
            error: (s.reason as Error)?.message ?? 'unknown error',
          },
    );
  }

  /**
   * Partage les checks readiness déjà en cours afin qu'une dépendance lente
   * ne provoque pas une nouvelle acquisition à chaque appel de la sonde.
   */
  private getReadinessChecks(): Promise<CheckResult[]> {
    if (this.readinessChecksInFlight) return this.readinessChecksInFlight;

    const checks = this.runAllChecks();
    this.readinessChecksInFlight = checks;
    void checks.then(
      () => {
        if (this.readinessChecksInFlight === checks) {
          this.readinessChecksInFlight = null;
        }
      },
      () => {
        if (this.readinessChecksInFlight === checks) {
          this.readinessChecksInFlight = null;
        }
      },
    );
    return checks;
  }

  /**
   * Borne le temps de réponse HTTP et libère son timer si les checks
   * terminent avant l'échéance. Les appels suivants partagent tout check
   * encore en cours après un timeout.
   */
  private async runChecksWithTimeout(): Promise<CheckResult[]> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.getReadinessChecks(),
        new Promise<CheckResult[]>((resolve) => {
          timeout = setTimeout(() => {
            resolve([
              {
                name: 'ready-timeout',
                ok: false,
                duration_ms: READY_TIMEOUT_MS,
                error: `Readiness checks ont dépassé ${READY_TIMEOUT_MS} ms`,
              },
            ]);
          }, READY_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  /**
   * Check : `SELECT 1` sur le pool pg (timeout implicite = pool statement_timeout).
   */
  private async checkDatabase(): Promise<CheckResult> {
    const start = Date.now();
    try {
      await this.pool.query('SELECT 1');
      return { name: 'database', ok: true, duration_ms: Date.now() - start };
    } catch (err) {
      return {
        name: 'database',
        ok: false,
        duration_ms: Date.now() - start,
        error: (err as Error).message,
      };
    }
  }

  /**
   * Check : `PING` Redis via `RedisService`.
   */
  private async checkRedis(): Promise<CheckResult> {
    const start = Date.now();
    const ok = await this.redis.ping();
    return {
      name: 'redis',
      ok,
      duration_ms: Date.now() - start,
      ...(ok ? {} : { error: 'PING n’a pas retourné PONG' }),
    };
  }

  /**
   * Check : `GET /health` sur un service FastAPI, signé HMAC.
   *
   * Le HMAC porte sur `method|path|timestamp` (convention partagée avec
   * les services FastAPI — voir `verify_signature` côté Python).
   */
  private async checkFastApi(name: string, url: string): Promise<CheckResult> {
    const start = Date.now();
    const secret = this.config.get('fastapi.hmacSecret', { infer: true });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const path = '/health';
    const bodyHash = createHash('sha256').update('').digest('hex');
    const signature = createHmac('sha256', secret)
      .update(`GET|${path}|${timestamp}|${bodyHash}`)
      .digest('hex');

    try {
      const response = await fetch(`${url}${path}`, {
        method: 'GET',
        headers: {
          'X-GUC-Timestamp': timestamp,
          'X-GUC-Signature': signature,
        },
        signal: AbortSignal.timeout(FASTAPI_TIMEOUT_MS),
      });
      if (!response.ok) {
        return {
          name,
          ok: false,
          duration_ms: Date.now() - start,
          error: `HTTP ${response.status}`,
        };
      }
      return { name, ok: true, duration_ms: Date.now() - start };
    } catch (err) {
      return {
        name,
        ok: false,
        duration_ms: Date.now() - start,
        error: (err as Error).message,
      };
    }
  }

  /**
   * Liste des 4 services FastAPI à sonder, lue depuis la config typée.
   */
  private fastapiTargets(): Array<{ name: string; url: string }> {
    return [
      {
        name: 'fastapi-tax-engine',
        url: this.config.get('fastapi.taxEngine', { infer: true }),
      },
      {
        name: 'fastapi-document-intelligence',
        url: this.config.get('fastapi.documentIntelligence', { infer: true }),
      },
      {
        name: 'fastapi-reconciliation',
        url: this.config.get('fastapi.reconciliation', { infer: true }),
      },
      {
        name: 'fastapi-pdf-renderer',
        url: this.config.get('fastapi.pdfRenderer', { infer: true }),
      },
    ];
  }
}
