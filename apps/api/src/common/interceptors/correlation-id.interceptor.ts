/**
 * Rôle : Pose `X-Correlation-Id` sur chaque requête (lu depuis l'en-tête
 * si fourni, sinon généré en UUID v7). Le contexte (`request.context`) est
 * déjà initialisé par `SessionGuard` (ou par le premier guard qui touche
 * la requête) ; cet interceptor garantit que la valeur est cohérente entre
 * contexte, logs, audit et réponse HTTP.
 *
 * Dépend de :
 *   - apps/api/src/common/decorators/current-context.decorator.ts
 *     (`getOrInitContext`, `resolveCorrelationId`)
 *
 * À respecter :
 *   - UUID v7 (trié par temps) — compatible OpenTelemetry.
 *   - Si un `X-Correlation-Id` UUID est fourni par le client, il est
 *     préservé tel quel. Une valeur mal formée est remplacée par un UUID
 *     v7 généré, compatible avec la colonne d'audit.
 *   - Le header est posé sur la réponse AVANT que les interceptors
 *     suivants ne s'exécutent, pour que les erreurs précoces (filtre)
 *     l'aient aussi.
 *   - Aucun accès DB, aucun log : purement méta.
 *   - Aucun `process.env` : `getOrInitContext` fait déjà le travail.
 */

import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import type { Request, Response } from 'express';

import { getOrInitContext } from '../decorators/current-context.decorator';

/** Nom du header HTTP exposé. */
const HEADER = 'X-Correlation-Id';

@Injectable()
export class CorrelationIdInterceptor implements NestInterceptor {
  /**
   * Pose `X-Correlation-Id` sur la réponse et garantit que le contexte
   * porte une valeur.
   *
   * Le contexte est créé par `getOrInitContext` si absent ; la valeur est
   * ensuite réutilisée par `LoggingInterceptor`, `AuditInterceptor` et
   * `ProblemDetailsFilter`.
   *
   * @param context Contexte d'exécution Nest
   * @param next    Chaîne d'exécution
   */
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    // Le contexte existe déjà (SessionGuard) ou est créé ici. La génération
    // est faite par `resolveCorrelationId` (UUID v7 ou header client).
    const ctx = getOrInitContext(req);

    // Pose le header de réponse (idempotent si déjà posé).
    if (!res.headersSent) {
      res.setHeader(HEADER, ctx.correlationId);
    }

    return next.handle();
  }
}
