/**
 * Rôle : Cas d'usage `finalize-payroll-run` de la feature payroll. Une transaction unique ; erreurs DB traduites ; audit de l'action. Expose execute(ctx, input) qui orchestre le dépôt + les services.
 *
 * Dépend de :
 *   - apps/api/src/features/payroll/payroll.module.ts
 *
 * Ressources DB touchées : employees, payroll_runs, payroll_lines
 *
 * À implémenter :
 *   - async execute(ctx: TenantContext, input: Finalize-payroll-runInput): Promise<Finalize-payroll-runResult
 *
 * À respecter :
 *   - Idempotence si l'action peut être rejouée (création, transmission).
 *   - Ne jamais faire confiance à l'input client pour un identifiant.
 *   - Toute transition de statut valide state_transitions en base.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  PayrollRunsRepository,
  type PayrollRunsRow,
} from '../payroll-runs/payroll-runs.repository';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';

export interface FinalizePayrollRunInput {
  id: string;
}

export type FinalizePayrollRunResult = PayrollRunsRow;

/** Cas d'usage `finalize-payroll-run` — transaction unique, audit. */
@Injectable()
export class FinalizePayrollRunUseCase {
  constructor(private readonly runs: PayrollRunsRepository) {}
  /**
   * Exécute le cas d'usage.
   *
   * @param _ctx Contexte tenant
   * @param _input Données d'entrée validées
   */
  async execute(
    ctx: RequestContext,
    input: FinalizePayrollRunInput,
  ): Promise<FinalizePayrollRunResult> {
    if (!ctx.permissions.has('payroll.write')) throw new ForbiddenException();
    return this.runs.finalize(ctx, input.id);
  }
}
