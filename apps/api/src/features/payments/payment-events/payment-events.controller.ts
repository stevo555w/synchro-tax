/**
 * Rôle : Contrôleur HTTP de `payment_events` sous /v1/organizations/:organizationId/payment-events. OpenAPI (Swagger decorators), permissions, idempotence en création, pagination curseur. Traduit les erreurs du service en problem+json RFC 9457.
 *
 * Dépend de :
 *   - apps/api/src/features/payments/payment-events/payment-events.service.ts
 *   - apps/api/src/common/guards/session.guard.ts
 *   - apps/api/src/common/guards/permissions.guard.ts
 *   - apps/api/src/common/guards/organization.guard.ts
 *   - apps/api/src/common/interceptors/idempotency.interceptor.ts
 *
 * Ressources DB touchées : payment_events
 *
 * À implémenter :
 *   - @Get() list
 *   - @Get(':id') get
 *   - @Post() create
 *   - @Patch(':id') update
 *
 * À respecter :
 *   - Permission lecture : payments.read · écriture : payments.initiate.
 *   - Documenter OpenAPI via @ApiOperation / @ApiResponse / @ApiTags.
 *   - Ne jamais renvoyer le message PostgreSQL brut au client.
 *   - @Post() exige Idempotency-Key (via IdempotencyInterceptor).
 *   - Pagination : ?limit=50&cursor=xxx, max 200.
 *   - Le organizationId est extrait du path via @Param,
ParseUUIDPipe, jamais du body.
 *
 * Migrations d'origine : 0008_payments_links
 */
import {
  BadRequestException,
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

import { PaymentEventsService } from './payment-events.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `payment_events`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('payments/payment-events')
@Controller('organizations/:organizationId/payments/payment-events')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class PaymentEventsController {
  constructor(private readonly svc: PaymentEventsService) {}

  /** Liste paginée. */
  @Get()
  @RequirePermission('payments.read')
  @ApiOperation({ summary: 'Liste' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query('limit') limit?: string,
  ) {
    return this.svc.list(ctx, organizationId, Number(limit) || 50);
  }

  /** Détail par ID. */
  @Get(':id')
  @RequirePermission('payments.read')
  @ApiOperation({ summary: 'Détail' })
  async get(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('id') id: string,
  ) {
    if (
      !/^\d{1,19}$/.test(id) ||
      BigInt(id) === 0n ||
      BigInt(id) > 9223372036854775807n
    ) {
      throw new BadRequestException();
    }
    return this.svc.findById(ctx, id, organizationId);
  }
}
