/**
 * Rôle : Contrôleur HTTP de `support_tickets` sous /v1/platform/support-tickets. OpenAPI (Swagger decorators), permissions, idempotence en création, pagination curseur. Traduit les erreurs du service en problem+json RFC 9457.
 *
 * Dépend de :
 *   - apps/api/src/features/support/support-tickets/support-tickets.service.ts
 *   - apps/api/src/common/guards/session.guard.ts
 *   - apps/api/src/common/guards/permissions.guard.ts
 *   - apps/api/src/common/guards/organization.guard.ts
 *   - apps/api/src/common/interceptors/idempotency.interceptor.ts
 *
 * Ressources DB touchées : support_tickets
 *
 * À implémenter :
 *   - @Get() list
 *   - @Get(':id') get
 *   - @Post() create
 *   - @Patch(':id') update
 *   - @Delete(':id') delete
 *
 * À respecter :
 *   - Permission lecture : platform.handle_support · écriture : platform.handle_support.
 *   - Documenter OpenAPI via @ApiOperation / @ApiResponse / @ApiTags.
 *   - Ne jamais renvoyer le message PostgreSQL brut au client.
 *   - @Post() exige Idempotency-Key (via IdempotencyInterceptor).
 *   - Pagination : ?limit=50&cursor=xxx, max 200.
 *   - Le organizationId est extrait du path via @Param,
ParseUUIDPipe, jamais du body.
 *
 * Migrations d'origine : 0009_platform
 */
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags, ApiOperation } from '@nestjs/swagger';

import { SupportTicketsService } from './support-tickets.service';
import { SupportTicketMessagesService } from '../support-ticket-messages/support-ticket-messages.service';
import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';

/**
 * Contrôleur HTTP de `support_tickets`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('support/support-tickets')
@Controller('platform/support/tickets')
@ApiCookieAuth('sessionCookie')
@UseGuards(PlatformRoleGuard, PermissionsGuard)
@RequirePermission('platform.handle_support')
export class SupportTicketsController {
  constructor(
    private readonly svc: SupportTicketsService,
    private readonly messages: SupportTicketMessagesService,
  ) {}

  /** Liste paginée. */
  @Get()
  @ApiOperation({ summary: 'Liste' })
  async list(
    @CurrentContext() context: RequestContext,
    @Query('limit') limit?: string,
  ) {
    return this.svc.list(context, Number(limit) || 50);
  }

  /** Détail par ID. */
  @Get(':id')
  @ApiOperation({ summary: 'Détail' })
  async get(
    @CurrentContext() context: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const ticket = await this.svc.findById(context, id);
    const messages = await this.messages.listForTicket(context, id);
    return { ...ticket, messages };
  }

  @Post(':id/messages')
  @ApiOperation({
    summary: 'Reply to a support ticket or add an internal note',
  })
  reply(
    @CurrentContext() context: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { body?: unknown; isInternal?: unknown },
  ) {
    if (
      typeof body?.body !== 'string' ||
      (body.isInternal !== undefined && typeof body.isInternal !== 'boolean')
    ) {
      throw new BadRequestException();
    }
    return this.messages.reply(
      context,
      id,
      body.body,
      body.isInternal === true,
    );
  }
}
