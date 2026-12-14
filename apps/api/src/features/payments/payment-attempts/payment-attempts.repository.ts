/**
 * Rôle : Dépôt SQL de la table `payment_attempts` (feature payments). Seul point d'accès à la table depuis l'API. Toutes les requêtes passent par TenantContextRunner pour que la RLS isole les données entre organisations. Colonnes protégées en écriture : id, organization_id, created_at, created_by, row_version. Retourne des rows typés (jamais de SELECT * non filtré).
 *
 * Dépend de :
 *   - apps/api/src/database/sql-repository.ts
 *   - apps/api/src/database/tenant-context.ts
 *
 * Ressources DB touchées : payment_attempts
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<PaymentAttemptsRow | null>
 *   - list(ctx: TenantContext, limit = 50, cursor?: string): Promise<{rows: PaymentAttemptsRow[], nextCursor: string | null}>
 *   - create(ctx: TenantContext, dto: CreatePaymentAttemptsDto): Promise<PaymentAttemptsRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdatePaymentAttemptsDto, rowVersion: number): Promise<PaymentAttemptsRow>
 *   - delete(ctx: TenantContext, id: string): Promise<void>
 *
 * À respecter :
 *   - SELECT/INSERT/UPDATE/DELETE toujours paramétrés ($1, $2) — jamais d'interpolation.
 *   - Verrou optimiste : UPDATE ... WHERE id = $1 AND row_version = $2, échec → 409.
 *   - RLS appliquée par la base — set_config('app.organization_ids') fait par TenantContextRunner.
 *   - Pagination par curseur (clé composite created_at DESC, id) — pas OFFSET.
 *   - Mappe les codes SQLSTATE via pgErrorToHttp() — jamais de message PG brut remonté.
 *
 * Migrations d'origine : 0008_payments_links
 */
import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

/** Row typé de la table payment_attempts. */
export interface PaymentAttemptsRow {
  id: string;
  organization_id: string;
  created_at: string;
  updated_at: string;
  row_version: number;
  // TODO: colonnes métier
}

/**
 * Dépôt SQL de la table `payment_attempts`.
 * Les requêtes utilisent les helpers de SqlRepository et son runner RLS.
 */
@Injectable()
export class PaymentAttemptsRepository extends SqlRepository {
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
  ): Promise<PaymentAttemptsRow | null> {
    return this.queryOne<PaymentAttemptsRow>(
      ctx,
      'SELECT * FROM payment_attempts WHERE id = $1',
      [id],
    );
  }

  /**
   * Liste paginée.
   *
   * @param ctx Contexte tenant
   * @param limit Nombre max (défaut 50, max 200)
   */
  async list(ctx: TenantContext, limit = 50): Promise<PaymentAttemptsRow[]> {
    return this.query<PaymentAttemptsRow>(
      ctx,
      'SELECT * FROM payment_attempts ORDER BY requested_at DESC, id DESC LIMIT $1',
      [Math.min(Math.max(limit, 1), 200)],
    );
  }

  // TODO: create/update/delete selon caps de la feature
}
