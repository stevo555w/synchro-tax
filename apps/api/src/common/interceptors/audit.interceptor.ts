/**
 * Rôle : Écrit `audit_events` pour toute méthode mutante (POST/PATCH/DELETE).
 * Capture acteur, org, objet, résultat, corrélation, IP (brute ou hashée),
 * et métadonnées minimisées (jamais de secret ni PII inutile).
 *
 * Dépend de :
 *   - apps/api/src/database/tenant-context.ts (`TenantContextRunner`)
 *   - apps/api/src/common/decorators/current-context.decorator.ts
 *   - apps/api/src/config/configuration.ts (`observability.piiHashing`)
 *
 * Ressources DB touchées : audit_events
 *
 * À respecter :
 *   - N'écrit QUE si `ctx.userId` est non null (les routes anonymes n'ont
 *     pas d'acteur identifiable).
 *   - Capture les succès ET les échecs (`outcome` = 'success' | 'failure').
 *   - Les refus de permission (`outcome` = 'denied') sont écrits par
 *     `PermissionsGuard` — l'interceptor ne fait que passer.
 *   - Si `piiHashing = true` : `ip_address` = NULL, `metadata.ip_hash` =
 *     SHA-256(IP + sel). Sinon : `ip_address` brut.
 *   - `metadata` = `{ method, path, duration_ms }` — jamais le body, jamais
 *     les headers, jamais les query params sensibles.
 *   - Trigger `audit_events_chain` calcule `prev_hash` et `row_hash` — on
 *     ne les fournit pas.
 *   - Best-effort : un échec d'écriture d'audit est loggué mais ne bloque
 *     pas la réponse au client (l'audit est un journal, pas un verrou).
 */

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { catchError, tap, throwError, type Observable } from 'rxjs';
import type { Request } from 'express';

import type { AppConfiguration } from '../../config/configuration';
import { TenantContextRunner } from '../../database/tenant-context';
import {
  getOrInitContext,
  type RequestContext,
} from '../decorators/current-context.decorator';

/** Sel appliqué avant hachage de l'IP (défense contre les rainbow tables). */
const IP_HASH_SALT = 'guc:audit:ip:v1';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);
  private readonly piiHashing: boolean;

  constructor(
    private readonly runner: TenantContextRunner,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.piiHashing = config.get('observability.piiHashing', { infer: true });
  }

  /**
   * Enregistre l'audit pour chaque mutation.
   *
   * @param context Contexte d'exécution Nest
   * @param next    Chaîne d'exécution
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();

    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      return next.handle();
    }

    const ctx = getOrInitContext(req);
    if (ctx.userId === null) {
      // Pas d'acteur identifiable → pas d'audit (les refus sont audités
      // par les guards qui ont la main sur l'acteur).
      return next.handle();
    }

    const startedAt = Date.now();
    const action = deriveAuditAction(req);

    return next.handle().pipe(
      tap(() => {
        void this.record(ctx, req, action, 'success', startedAt);
      }),
      catchError((err: unknown) => {
        void this.record(ctx, req, action, 'failure', startedAt, err);
        return throwError(() => err);
      }),
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère la ligne `audit_events` (best-effort).
   */
  private async record(
    ctx: RequestContext,
    req: Request,
    action: string,
    outcome: 'success' | 'failure',
    startedAt: number,
    err?: unknown,
  ): Promise<void> {
    const durationMs = Date.now() - startedAt;
    const rawIp = req.ip ?? null;
    const ipAddress = this.piiHashing ? null : rawIp;

    const metadata: Record<string, unknown> = {
      method: req.method,
      path: req.path,
      duration_ms: durationMs,
    };
    if (this.piiHashing && rawIp) {
      metadata.ip_hash = createHash('sha256')
        .update(IP_HASH_SALT)
        .update(rawIp, 'utf-8')
        .digest('hex');
    }
    if (outcome === 'failure' && err instanceof Error) {
      // On n'écrit PAS le message complet (risque de PII) — juste le nom
      // de la classe d'erreur, qui suffit à catégoriser.
      metadata.error_name = err.name;
    }

    try {
      await this.runner.run(
        {
          userId: ctx.userId,
          organizationIds: ctx.organizationIds,
        },
        async (q) => {
          await q.query(
            `INSERT INTO audit_events
               (actor_type, actor_user_id, organization_id, action,
                object_type, object_id, outcome, correlation_id,
                ip_address, metadata)
             VALUES
               ('user', $1, $2, $3, NULL, NULL, $4, $5, $6, $7::jsonb)`,
            [
              ctx.userId,
              ctx.organizationId,
              action,
              outcome,
              ctx.correlationId,
              ipAddress,
              JSON.stringify(metadata),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit ignoré (action=${action}, outcome=${outcome}) : ${(err as Error).message}`,
      );
    }
  }
}

/**
 * Dérive l'action d'audit depuis la méthode HTTP et le path.
 *
 * Les routes d'accès utilisent `/v1/access/<resource>` sans segment
 * d'organisation; les autres routes conservent la convention existante.
 */
export function deriveAuditAction(
  req: Pick<Request, 'method' | 'path'>,
): string {
  const segments = req.path.split('/').filter(Boolean);
  const feature =
    segments[1] === 'access'
      ? (segments[2] ?? 'root')
      : (segments[3] ?? 'root');
  const methodMap: Record<string, string> = {
    POST: 'create',
    PATCH: 'update',
    PUT: 'update',
    DELETE: 'delete',
  };
  const action = methodMap[req.method] ?? 'mutate';
  return segments[1] === 'platform'
    ? `platform.${segments[2] ?? 'root'}.${action}`
    : `${feature}.${action}`;
}
