/**
 * Rôle : Module NestJS de la feature payroll. Importe DatabaseModule, CommonModule et expose les providers/controllers de toutes les tables de la feature. N'exporte que ce qui est réellement consommé par un autre module.
 *
 * Dépend de :
 *   - apps/api/src/features/payroll/payroll.permissions.ts
 *   - apps/api/src/database/database.module.ts
 *   - apps/api/src/common/common.module.ts
 *
 * Ressources DB touchées : employees, payroll_runs, payroll_lines
 *
 * À implémenter :
 *   - @Module({...}) export class PayrollModule
 *
 * À respecter :
 *   - N'exporter que ce qui est consommé par un autre module.
 *   - Feature module importé par AppModule (via AppModule.imports).
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';
import { EmployeesController } from './employees/employees.controller';
import { EmployeesRepository } from './employees/employees.repository';
import { EmployeesService } from './employees/employees.service';
import { PayrollLinesController } from './payroll-lines/payroll-lines.controller';
import { PayrollLinesRepository } from './payroll-lines/payroll-lines.repository';
import { PayrollLinesService } from './payroll-lines/payroll-lines.service';
import { PayrollRunsController } from './payroll-runs/payroll-runs.controller';
import { PayrollRunsRepository } from './payroll-runs/payroll-runs.repository';
import { PayrollRunsService } from './payroll-runs/payroll-runs.service';
import { FinalizePayrollRunUseCase } from './use-cases/finalize-payroll-run.use-case';

/** Module Payroll — providers/controllers à déclarer. */
@Module({
  imports: [DatabaseModule, CommonModule],
  providers: [
    EmployeesRepository,
    EmployeesService,
    PayrollLinesRepository,
    PayrollLinesService,
    FinalizePayrollRunUseCase,
    PayrollRunsRepository,
    PayrollRunsService,
  ],
  controllers: [
    EmployeesController,
    PayrollLinesController,
    PayrollRunsController,
  ],
  exports: [],
})
export class PayrollModule {}
