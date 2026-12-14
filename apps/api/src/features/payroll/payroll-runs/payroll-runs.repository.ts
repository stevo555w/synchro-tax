/**
 * Rôle : Dépôt SQL de la table `payroll_runs` (feature payroll). Seul point d'accès à la table depuis l'API. Toutes les requêtes passent par TenantContextRunner pour que la RLS isole les données entre organisations. Colonnes protégées en écriture : id, organization_id, created_at, created_by, row_version. Retourne des rows typés (jamais de SELECT * non filtré).
 *
 * Dépend de :
 *   - apps/api/src/database/sql-repository.ts
 *   - apps/api/src/database/tenant-context.ts
 *
 * Ressources DB touchées : payroll_runs
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<PayrollRunsRow | null>
 *   - list(ctx: TenantContext, limit = 50, cursor?: string): Promise<{rows: PayrollRunsRow[], nextCursor: string | null}>
 *   - create(ctx: TenantContext, dto: CreatePayrollRunsDto): Promise<PayrollRunsRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdatePayrollRunsDto, rowVersion: number): Promise<PayrollRunsRow>
 *   - delete(ctx: TenantContext, id: string): Promise<void>
 *
 * À respecter :
 *   - SELECT/INSERT/UPDATE/DELETE toujours paramétrés ($1, $2) — jamais d'interpolation.
 *   - Verrou optimiste : UPDATE ... WHERE id = $1 AND row_version = $2, échec → 409.
 *   - RLS appliquée par la base — set_config('app.organization_ids') fait par TenantContextRunner.
 *   - Pagination par curseur (clé composite created_at DESC, id) — pas OFFSET.
 *   - Mappe les codes SQLSTATE via pgErrorToHttp() — jamais de message PG brut remonté.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';

/** Row typé de la table payroll_runs. */
export interface PayrollRunsRow {
  id: string;
  organization_id: string;
  created_at: string;
  period_start: string;
  period_end: string;
  status: string;
  currency: string;
  employee_count: number;
  gross_total: string;
  deductions_total: string;
  created_by: string;
  finalized_at: string | null;
  finalized_by: string | null;
}

/**
 * Dépôt SQL de la table `payroll_runs`.
 * Les requêtes utilisent les helpers de SqlRepository et son runner RLS.
 */
@Injectable()
export class PayrollRunsRepository extends SqlRepository {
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
  ): Promise<PayrollRunsRow | null> {
    return this.queryOne<PayrollRunsRow>(
      ctx,
      'SELECT * FROM payroll_runs WHERE id = $1',
      [id],
    );
  }

  /**
   * Liste paginée.
   *
   * @param ctx Contexte tenant
   * @param limit Nombre max (défaut 50, max 200)
   */
  async list(ctx: TenantContext, limit = 50): Promise<PayrollRunsRow[]> {
    return this.query<PayrollRunsRow>(
      ctx,
      'SELECT * FROM payroll_runs ORDER BY created_at DESC, id DESC LIMIT $1',
      [Math.min(Math.max(limit, 1), 200)],
    );
  }

  async finalize(ctx: TenantContext, id: string): Promise<PayrollRunsRow> {
    if (!ctx.userId) throw new UnauthorizedException();
    return this.withTenant(ctx, async (q) => {
      const { rows } = await q.query<PayrollRunsRow>(
        `SELECT id, organization_id, period_start, period_end, status, currency,
                employee_count, gross_total, deductions_total, created_by, created_at,
                finalized_at, finalized_by
           FROM payroll_runs WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const run = rows[0];
      if (!run) throw new NotFoundException();
      if (run.status === 'finalized') return run;
      if (run.status !== 'draft') throw new ConflictException();
      if (run.employee_count < 1) throw new BadRequestException();
      const { rows: updated } = await q.query<PayrollRunsRow>(
        `UPDATE payroll_runs SET status = 'finalized', finalized_at = now(), finalized_by = $2
          WHERE id = $1
          RETURNING id, organization_id, period_start, period_end, status, currency,
                    employee_count, gross_total, deductions_total, created_by, created_at,
                    finalized_at, finalized_by`,
        [id, ctx.userId],
      );
      if (!updated[0]) throw new ConflictException();
      return updated[0];
    });
  }

  // TODO: create/update/delete selon caps de la feature
}
