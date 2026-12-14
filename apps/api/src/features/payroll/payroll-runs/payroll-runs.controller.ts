/**
 * Rôle : Contrôleur HTTP de `payroll_runs` sous /v1/organizations/:organizationId/payroll-runs. OpenAPI (Swagger decorators), permissions, idempotence en création, pagination curseur. Traduit les erreurs du service en problem+json RFC 9457.
 *
 * Dépend de :
 *   - apps/api/src/features/payroll/payroll-runs/payroll-runs.service.ts
 *   - apps/api/src/common/guards/session.guard.ts
 *   - apps/api/src/common/guards/permissions.guard.ts
 *   - apps/api/src/common/guards/organization.guard.ts
 *   - apps/api/src/common/interceptors/idempotency.interceptor.ts
 *
 * Ressources DB touchées : payroll_runs
 *
 * À implémenter :
 *   - @Get() list
 *   - @Get(':id') get
 *   - @Post() create
 *   - @Patch(':id') update
 *   - @Delete(':id') delete
 *
 * À respecter :
 *   - Permission lecture : payroll.read · écriture : payroll.write.
 *   - Documenter OpenAPI via @ApiOperation / @ApiResponse / @ApiTags.
 *   - Ne jamais renvoyer le message PostgreSQL brut au client.
 *   - @Post() exige Idempotency-Key (via IdempotencyInterceptor).
 *   - Pagination : ?limit=50&cursor=xxx, max 200.
 *   - Le organizationId est extrait du path via @Param,
ParseUUIDPipe, jamais du body.
 *
 * Migrations d'origine : 0018_commerce_payroll
 */
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';

import { PayrollRunsService } from './payroll-runs.service';
import { FinalizePayrollRunUseCase } from '../use-cases/finalize-payroll-run.use-case';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `payroll_runs`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('payroll/payroll-runs')
@Controller('organizations/:organizationId/payroll/payroll-runs')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class PayrollRunsController {
  constructor(
    private readonly svc: PayrollRunsService,
    private readonly finalizeRun: FinalizePayrollRunUseCase,
  ) {}

  /** Liste paginée. */
  @Get()
  @RequirePermission('payroll.read')
  @ApiOperation({ summary: 'Liste' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query('limit') limit?: string,
  ) {
    return this.svc.list(ctx, Number(limit) || 50);
  }

  /** Détail par ID. */
  @Get(':id')
  @RequirePermission('payroll.read')
  @ApiOperation({ summary: 'Détail' })
  async get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.svc.findById(ctx, id);
  }

  @Post(':id/finalize')
  @RequirePermission('payroll.write')
  @ApiOperation({ summary: 'Finalize a calculated payroll run' })
  finalize(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.finalizeRun.execute(ctx, { id });
  }
}
