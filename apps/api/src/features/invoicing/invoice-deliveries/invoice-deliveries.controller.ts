/**
 * Rôle : Contrôleur HTTP de `invoice_deliveries` sous /v1/organizations/:organizationId/invoice-deliveries. OpenAPI (Swagger decorators), permissions, idempotence en création, pagination curseur. Traduit les erreurs du service en problem+json RFC 9457.
 *
 * Dépend de :
 *   - apps/api/src/features/invoicing/invoice-deliveries/invoice-deliveries.service.ts
 *   - apps/api/src/common/guards/session.guard.ts
 *   - apps/api/src/common/guards/permissions.guard.ts
 *   - apps/api/src/common/guards/organization.guard.ts
 *   - apps/api/src/common/interceptors/idempotency.interceptor.ts
 *
 * Ressources DB touchées : invoice_deliveries
 *
 * À implémenter :
 *   - @Get() list
 *   - @Get(':id') get
 *   - @Post() create
 *   - @Patch(':id') update
 *   - @Delete(':id') delete
 *
 * À respecter :
 *   - Permission lecture : invoices.read · écriture : invoices.write.
 *   - Documenter OpenAPI via @ApiOperation / @ApiResponse / @ApiTags.
 *   - Ne jamais renvoyer le message PostgreSQL brut au client.
 *   - @Post() exige Idempotency-Key (via IdempotencyInterceptor).
 *   - Pagination : ?limit=50&cursor=xxx, max 200.
 *   - Le organizationId est extrait du path via @Param,
ParseUUIDPipe, jamais du body.
 *
 * Migrations d'origine : 0019_channels_security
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

import { InvoiceDeliveriesService } from './invoice-deliveries.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `invoice_deliveries`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('invoicing/invoice-deliveries')
@Controller('organizations/:organizationId/invoicing/invoice-deliveries')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
@RequirePermission('invoices.read')
export class InvoiceDeliveriesController {
  constructor(private readonly svc: InvoiceDeliveriesService) {}

  /** Liste paginée. */
  @Get()
  @ApiOperation({ summary: 'Liste' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query('limit') limit?: string,
  ) {
    return this.svc.list(ctx, Number(limit) || 50);
  }

  /** Détail par ID. */
  @Get(':id')
  @ApiOperation({ summary: 'Détail' })
  async get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.svc.findById(ctx, id);
  }
}
