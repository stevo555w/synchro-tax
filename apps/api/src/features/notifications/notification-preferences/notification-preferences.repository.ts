/**
 * Rôle : Dépôt SQL de la table `notification_preferences` (feature notifications). Seul point d'accès à la table depuis l'API. Toutes les requêtes passent par TenantContextRunner pour que la RLS isole les données entre organisations. Colonnes protégées en écriture : id, organization_id, created_at, created_by, row_version. Retourne des rows typés (jamais de SELECT * non filtré).
 *
 * Dépend de :
 *   - apps/api/src/database/sql-repository.ts
 *   - apps/api/src/database/tenant-context.ts
 *
 * Ressources DB touchées : notification_preferences
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<NotificationPreferencesRow | null>
 *   - list(ctx: TenantContext, limit = 50, cursor?: string): Promise<{rows: NotificationPreferencesRow[], nextCursor: string | null}>
 *   - create(ctx: TenantContext, dto: CreateNotificationPreferencesDto): Promise<NotificationPreferencesRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdateNotificationPreferencesDto, rowVersion: number): Promise<NotificationPreferencesRow>
 *   - delete(ctx: TenantContext, id: string): Promise<void>
 *
 * À respecter :
 *   - SELECT/INSERT/UPDATE/DELETE toujours paramétrés ($1, $2) — jamais d'interpolation.
 *   - Verrou optimiste : UPDATE ... WHERE id = $1 AND row_version = $2, échec → 409.
 *   - RLS appliquée par la base — set_config('app.organization_ids') fait par TenantContextRunner.
 *   - Pagination par curseur (clé composite created_at DESC, id) — pas OFFSET.
 *   - Mappe les codes SQLSTATE via pgErrorToHttp() — jamais de message PG brut remonté.
 *
 * Migrations d'origine : 0019_channels_security
 */
import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

/** Row typé de la table notification_preferences. */
export interface NotificationPreferencesRow {
  user_id: string;
  event_type: string;
  channel: string;
  is_enabled: boolean;
  updated_at: string;
  // TODO: colonnes métier
}

/**
 * Dépôt SQL de la table `notification_preferences`.
 * Les requêtes utilisent les helpers de SqlRepository et son runner RLS.
 */
@Injectable()
export class NotificationPreferencesRepository extends SqlRepository {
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
  ): Promise<NotificationPreferencesRow | null> {
    return this.queryOne<NotificationPreferencesRow>(
      ctx,
      `SELECT user_id, event_type, channel, is_enabled, updated_at
       FROM notification_preferences
       WHERE user_id = $1 AND (event_type || ':' || channel) = $2`,
      [ctx.userId, id],
    );
  }

  /**
   * Liste paginée.
   *
   * @param ctx Contexte tenant
   * @param limit Nombre max (défaut 50, max 200)
   */
  async list(
    ctx: TenantContext,
    limit = 50,
  ): Promise<NotificationPreferencesRow[]> {
    return this.query<NotificationPreferencesRow>(
      ctx,
      `SELECT user_id, event_type, channel, is_enabled, updated_at
       FROM notification_preferences WHERE user_id = $1
       ORDER BY event_type ASC, channel ASC LIMIT $2`,
      [ctx.userId, Math.min(Math.max(limit, 1), 200)],
    );
  }

  async setEnabled(
    ctx: TenantContext,
    eventType: string,
    channel: 'in_app' | 'email' | 'sms' | 'push',
    isEnabled: boolean,
  ): Promise<NotificationPreferencesRow> {
    return this.queryOne<NotificationPreferencesRow>(
      ctx,
      `INSERT INTO notification_preferences (user_id, event_type, channel, is_enabled)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, event_type, channel)
       DO UPDATE SET is_enabled = EXCLUDED.is_enabled, updated_at = now()
       RETURNING user_id, event_type, channel, is_enabled, updated_at`,
      [ctx.userId, eventType, channel, isEnabled],
    ).then((row) => {
      if (!row) throw new Error('Preference upsert returned no row');
      return row;
    });
  }

  // TODO: create/update/delete selon caps de la feature
}
