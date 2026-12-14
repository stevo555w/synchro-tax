/**
 * Rôle : Dépôt SQL de la table `webhook_subscriptions` (feature app-platform). Seul point d'accès à la table depuis l'API. Toutes les requêtes passent par TenantContextRunner pour que la RLS isole les données entre organisations. Colonnes protégées en écriture : id, organization_id, created_at, created_by, row_version. Retourne des rows typés (jamais de SELECT * non filtré).
 *
 * Dépend de :
 *   - apps/api/src/database/sql-repository.ts
 *   - apps/api/src/database/tenant-context.ts
 *
 * Ressources DB touchées : webhook_subscriptions
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<WebhookSubscriptionsRow | null>
 *   - list(ctx: TenantContext, limit = 50, cursor?: string): Promise<{rows: WebhookSubscriptionsRow[], nextCursor: string | null}>
 *   - create(ctx: TenantContext, dto: CreateWebhookSubscriptionsDto): Promise<WebhookSubscriptionsRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdateWebhookSubscriptionsDto, rowVersion: number): Promise<WebhookSubscriptionsRow>
 *   - delete(ctx: TenantContext, id: string): Promise<void>
 *
 * À respecter :
 *   - SELECT/INSERT/UPDATE/DELETE toujours paramétrés ($1, $2) — jamais d'interpolation.
 *   - Verrou optimiste : UPDATE ... WHERE id = $1 AND row_version = $2, échec → 409.
 *   - RLS appliquée par la base — set_config('app.organization_ids') fait par TenantContextRunner.
 *   - Pagination par curseur (clé composite created_at DESC, id) — pas OFFSET.
 *   - Mappe les codes SQLSTATE via pgErrorToHttp() — jamais de message PG brut remonté.
 *
 * Migrations d'origine : 0020_app_platform
 */
import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

/** Row typé de la table webhook_subscriptions. */
export interface WebhookSubscriptionsRow {
  id: string;
  organization_id: string;
  installation_id: string | null;
  topic: string;
  endpoint_url: string;
  api_version: string;
  is_active: boolean;
  failure_threshold: number;
  consecutive_failures: number;
  disabled_at: Date | null;
  disabled_reason: string | null;
  created_at: Date;
}

/**
 * Colonnes exposables des abonnements. `secret_reference` est volontairement
 * exclu : la référence Vault est une donnée interne, jamais une réponse API.
 */
const SELECT_COLUMNS = `
  id,
  organization_id,
  installation_id,
  topic,
  endpoint_url,
  api_version,
  is_active,
  failure_threshold,
  consecutive_failures,
  disabled_at,
  disabled_reason,
  created_at
`;

/**
 * Dépôt SQL de la table `webhook_subscriptions`.
 * Les requêtes utilisent les helpers de SqlRepository et son runner RLS.
 */
@Injectable()
export class WebhookSubscriptionsRepository extends SqlRepository {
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
  ): Promise<WebhookSubscriptionsRow | null> {
    return this.queryOne<WebhookSubscriptionsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM webhook_subscriptions
        WHERE id = $1`,
      [id],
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
  ): Promise<WebhookSubscriptionsRow[]> {
    return this.query<WebhookSubscriptionsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM webhook_subscriptions
        ORDER BY created_at DESC, id DESC
        LIMIT $1`,
      [Math.min(Math.max(limit, 1), 200)],
    );
  }

  // TODO: create/update/delete selon caps de la feature
}
