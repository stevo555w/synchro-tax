/**
 * Rôle : prototype non activé de lecture plateforme du journal `integration_inbound_events`.
 *
 * Contrat futur : `GET` paginé sous
 * `/v1/platform/integrations/providers/:providerId/connections/:connectionId/inbound-events`,
 * avec filtre par connexion et détail par identifiant d’événement. Les payloads doivent être
 * minimisés/masqués; aucun CRUD ni suppression n’est exposé. Un éventuel retraitement est une
 * commande distincte, auditée, et ne modifie que le résultat autorisé par le trigger.
 *
 * Accès futur : `platform.manage_integrations`. Le journal n’a pas d’`organization_id`; ne pas
 * le scoper par un ID tenant supposé.
 *
 * Le contrôleur n’est pas enregistré. Pagination, limites de payload, erreurs, DTO et tests :
 * `apps/api/src/features/integrations/README.md`. Migration : 0015.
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

import { IntegrationInboundEventsService } from './integration-inbound-events.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `integration_inbound_events`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('integrations/integration-inbound-events')
@Controller('integrations/integration-inbound-events')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationInboundEventsController {
  constructor(private readonly svc: IntegrationInboundEventsService) {}

  /** Liste paginée. */
  @Get()
  @ApiOperation({ summary: 'Liste' })
  async list(@Query('limit') limit?: string) {
    return this.svc.list({} as never, Number(limit) || 50);
  }

  /** Détail par ID. */
  @Get(':id')
  @ApiOperation({ summary: 'Détail' })
  async get(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.findById({} as never, id);
  }
}
