/**
 * Rôle : Dépôt SQL de la table `notifications` (feature notifications). Seul point d'accès à la table depuis l'API. Toutes les requêtes passent par TenantContextRunner pour que la RLS isole les données entre organisations. Colonnes protégées en écriture : id, organization_id, created_at, created_by, row_version. Retourne des rows typés (jamais de SELECT * non filtré).
 *
 * Dépend de :
 *   - apps/api/src/database/sql-repository.ts
 *   - apps/api/src/database/tenant-context.ts
 *
 * Ressources DB touchées : notifications
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<NotificationsRow | null>
 *   - list(ctx: TenantContext, limit = 50, cursor?: string): Promise<{rows: NotificationsRow[], nextCursor: string | null}>
 *   - create(ctx: TenantContext, dto: CreateNotificationsDto): Promise<NotificationsRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdateNotificationsDto, rowVersion: number): Promise<NotificationsRow>
 *   - delete(ctx: TenantContext, id: string): Promise<void>
 *
 * À respecter :
 *   - SELECT/INSERT/UPDATE/DELETE toujours paramétrés ($1, $2) — jamais d'interpolation.
 *   - Verrou optimiste : UPDATE ... WHERE id = $1 AND row_version = $2, échec → 409.
 *   - RLS appliquée par la base — set_config('app.organization_ids') fait par TenantContextRunner.
 *   - Pagination par curseur (clé composite created_at DESC, id) — pas OFFSET.
 *   - Mappe les codes SQLSTATE via pgErrorToHttp() — jamais de message PG brut remonté.
 *
 * Migrations d'origine : 0009_platform
 */
import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

/** Row typé de la table notifications. */
export interface NotificationsRow {
  id: string;
  user_id: string;
  organization_id: string | null;
  type: string;
  params: Record<string, unknown>;
  related_object_type: string | null;
  related_object_id: string | null;
  created_at: string;
  read_at: string | null;
  // TODO: colonnes métier
}

/**
 * Dépôt SQL de la table `notifications`.
 * Les requêtes utilisent les helpers de SqlRepository et son runner RLS.
 */
@Injectable()
export class NotificationsRepository extends SqlRepository {
  /**
   * Injecte le runner transactionnel partagé par le module base de données.
   *
   * @param runner Exécuteur utilisant le pool PostgreSQL Nest partagé
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Cherche une ligne par identifiant.
   *
   * @param ctx Contexte tenant (RLS)
   * @param id UUID de la ligne
   * @returns La ligne trouvée, ou null
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<NotificationsRow | null> {
    return this.queryOne<NotificationsRow>(
      ctx,
      `SELECT id, user_id, organization_id, type, params, related_object_type,
              related_object_id, created_at, read_at
       FROM notifications WHERE id = $1 AND user_id = $2`,
      [id, ctx.userId],
    );
  }

  /**
   * Liste paginée.
   *
   * @param ctx Contexte tenant
   * @param limit Nombre max (défaut 50, max 200)
   */
  async list(ctx: TenantContext, limit = 50): Promise<NotificationsRow[]> {
    return this.query<NotificationsRow>(
      ctx,
      `SELECT id, user_id, organization_id, type, params, related_object_type,
              related_object_id, created_at, read_at
       FROM notifications WHERE user_id = $1
       ORDER BY created_at DESC, id DESC LIMIT $2`,
      [ctx.userId, Math.min(Math.max(limit, 1), 200)],
    );
  }

  async markRead(
    ctx: TenantContext,
    id: string,
  ): Promise<NotificationsRow | null> {
    return this.queryOne<NotificationsRow>(
      ctx,
      `UPDATE notifications SET read_at = COALESCE(read_at, now())
       WHERE id = $1 AND user_id = $2
       RETURNING id, user_id, organization_id, type, params, related_object_type,
                 related_object_id, created_at, read_at`,
      [id, ctx.userId],
    );
  }

  // TODO: create/update/delete selon caps de la feature
}
