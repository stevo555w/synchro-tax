/**
 * Rôle : Applique le rate-limit partagé via `TokenBucketService` :
 * politiques configurées pour les tokens d'application et bucket borné
 * par utilisateur pour les requêtes de session ordinaires.
 *
 * Dépend de :
 *   - apps/api/src/common/rate-limit/token-bucket.service.ts
 *   - apps/api/src/common/redis/redis.service.ts (via TokenBucketService)
 *   - apps/api/src/common/decorators/current-context.decorator.ts
 *     (`RequestContext.userId`, `rateLimitPolicy` + `membershipId`)
 *   - apps/api/src/database/tenant-context.ts (chargement de la policy)
 *
 * Ressources DB touchées : api_rate_limit_policies
 *
 * À respecter :
 *   - Les tokens d'application utilisent leur politique stockée en DB.
 *   - Les utilisateurs authentifiés utilisent 120 requêtes de burst puis
 *     2 requêtes/seconde, avec un bucket Redis partagé entre instances.
 *   - **Skip** si le contexte n'a ni policy applicative ni utilisateur.
 *   - Charge la policy depuis `api_rate_limit_policies` avec un cache
 *     mémoire de 60 s : ces valeurs changent par admin et n'ont pas
 *     besoin d'une requête DB par requête HTTP.
 *   - Pose les headers `X-RateLimit-Limit`, `X-RateLimit-Remaining`,
 *     `X-RateLimit-Reset` même en cas de succès (observabilité client).
 *   - Dépassement : `X-RateLimit-Remaining: 0`, `Retry-After: <secondes>`,
 *     puis `HttpException` 429 avec un `ProblemDetail` typé — le filtre
 *     global traduit `errors.too-many-requests.title/detail` via
 *     `I18nService`.
 *   - **Ordre** dans `APP_INTERCEPTOR` : après Logging, **avant** Idempotency
 *     (si 429 → on ne réserve pas de clé idempotente).
 *   - Best-effort : une erreur Redis (panne) → **fail-open** (on autorise)
 *     pour ne pas bloquer l'API en cas de panne du cache. Loggué en warn.
 */

import {
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { tap, type Observable } from 'rxjs';
import type { Request, Response } from 'express';

import { TenantContextRunner } from '../../database/tenant-context';
import { getOrInitContext } from '../decorators/current-context.decorator';
import {
  TokenBucketService,
  type TokenBucketPolicy,
} from '../rate-limit/token-bucket.service';

/** Durée de vie du cache en mémoire (ms). */
const POLICY_CACHE_TTL_MS = 60_000;
const USER_API_RATE_LIMIT_POLICY: TokenBucketPolicy = {
  capacity: 120,
  leak_rate_per_second: 2,
};

interface CachedPolicy extends TokenBucketPolicy {
  cached_at: number;
}

/** Ligne retournée par `SELECT … FROM api_rate_limit_policies`. */
interface PolicyRow {
  bucket_capacity: number;
  leak_rate_per_second: string;
}

@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  private readonly logger = new Logger(RateLimitInterceptor.name);

  /** Cache en mémoire `code → policy` (TTL 60 s). */
  private readonly policyCache = new Map<string, CachedPolicy>();

  constructor(
    private readonly runner: TenantContextRunner,
    private readonly tokenBucket: TokenBucketService,
  ) {}

  /**
   * Applique le rate-limit si la requête est éligible.
   *
   * @param context Contexte d'exécution Nest
   * @param next    Chaîne d'exécution
   * @throws HttpException 429 si le bucket est vide
   */
  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const ctx = getOrInitContext(req);

    let policy: TokenBucketPolicy;
    let key: string;
    let subject: string;

    if (ctx.rateLimitPolicy !== null && ctx.membershipId !== null) {
      const configuredPolicy = await this.loadPolicy(ctx.rateLimitPolicy);
      if (!configuredPolicy) {
        this.logger.warn(
          `Policy "${ctx.rateLimitPolicy}" introuvable — rate-limit ignoré`,
        );
        return next.handle();
      }

      policy = configuredPolicy;
      key = `rate:install:${ctx.membershipId}:policy:${ctx.rateLimitPolicy}`;
      subject = `installation=${ctx.membershipId}, policy=${ctx.rateLimitPolicy}`;
    } else if (ctx.userId !== null) {
      policy = USER_API_RATE_LIMIT_POLICY;
      key = `rate:user:${ctx.userId}:api`;
      subject = 'authenticated user';
    } else {
      return next.handle();
    }

    let result;
    try {
      result = await this.tokenBucket.consume(key, policy);
    } catch (err) {
      // Fail-open : Redis en panne ne doit pas bloquer l'API.
      this.logger.warn(
        `Token bucket indisponible (${subject}) : ${(err as Error).message}`,
      );
      return next.handle();
    }

    // ── 4. Pose les headers d'observabilité ────────────────────────────
    const resetUnix = Math.ceil(
      Date.now() / 1000 + (result.retry_after_ms || 0) / 1000,
    );
    res.setHeader('X-RateLimit-Limit', policy.capacity);
    res.setHeader('X-RateLimit-Remaining', result.remaining);
    res.setHeader('X-RateLimit-Reset', resetUnix);

    // ── 5. Dépassement → 429 + Retry-After ─────────────────────────────
    if (!result.allowed) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil(result.retry_after_ms / 1000),
      );
      res.setHeader('Retry-After', retryAfterSec);

      this.logger.warn(
        `Rate-limit atteint (${subject}, retry_after=${retryAfterSec}s)`,
      );

      // Le filtre global traduit `errors.too-many-requests.title/detail`.
      throw new HttpException(
        {
          type: 'https://guc.cm/errors/too-many-requests',
          title: 'Trop de requêtes',
          status: HttpStatus.TOO_MANY_REQUESTS,
          detail: 'Veuillez patienter avant de réessayer.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // ── 6. Autorisé : exécute le handler ───────────────────────────────
    return next.handle().pipe(tap());
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge la policy `api_rate_limit_policies` avec un cache TTL 60 s.
   *
   * @param code Code de la policy (`app_installations.rate_limit_policy`)
   * @returns Paramètres du token bucket, ou `null` si introuvable
   */
  private async loadPolicy(code: string): Promise<TokenBucketPolicy | null> {
    const cached = this.policyCache.get(code);
    if (cached && Date.now() - cached.cached_at < POLICY_CACHE_TTL_MS) {
      return cached;
    }

    const row = await this.runner.run(
      { userId: null, organizationIds: [] },
      async (q) => {
        const { rows } = await q.query<PolicyRow>(
          `SELECT bucket_capacity, leak_rate_per_second::text
             FROM api_rate_limit_policies
            WHERE code = $1
            LIMIT 1`,
          [code],
        );
        return rows[0] ?? null;
      },
    );

    if (!row) return null;

    const policy: CachedPolicy = {
      capacity: Number(row.bucket_capacity),
      leak_rate_per_second: Number(row.leak_rate_per_second),
      cached_at: Date.now(),
    };
    this.policyCache.set(code, policy);
    return policy;
  }
}
