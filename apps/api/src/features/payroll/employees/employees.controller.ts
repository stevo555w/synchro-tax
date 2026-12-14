/**
 * Rôle : Contrôleur HTTP de `employees` sous /v1/organizations/:organizationId/employees. OpenAPI (Swagger decorators), permissions, idempotence en création, pagination curseur. Traduit les erreurs du service en problem+json RFC 9457.
 *
 * Dépend de :
 *   - apps/api/src/features/payroll/employees/employees.service.ts
 *   - apps/api/src/common/guards/session.guard.ts
 *   - apps/api/src/common/guards/permissions.guard.ts
 *   - apps/api/src/common/guards/organization.guard.ts
 *   - apps/api/src/common/interceptors/idempotency.interceptor.ts
 *
 * Ressources DB touchées : employees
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
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';

import { EmployeesService } from './employees.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `employees`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('payroll/employees')
@Controller('organizations/:organizationId/payroll/employees')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class EmployeesController {
  constructor(private readonly svc: EmployeesService) {}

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
}
