/**
 * Rôle : prototype non activé de lecture plateforme du journal `integration_exchanges`.
 *
 * Contrat futur : `GET` paginé sous
 * `/v1/platform/integrations/providers/:providerId/connections/:connectionId/exchanges`,
 * avec accès au détail par identifiant. La table est append-only : aucun endpoint de création,
 * modification ou suppression manuelle. Les champs de requête/réponse doivent être bornés,
 * expurgés des secrets et masqués selon la politique de données.
 *
 * Accès futur : `platform.manage_integrations`. Le journal n’a pas d’`organization_id`; ne pas
 * l’exposer comme une ressource d’organisation.
 *
 * Ce contrôleur n’est pas enregistré. DTO, filtres, pagination, erreurs et tests requis :
 * `apps/api/src/features/integrations/README.md`. Migration : 0009.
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

import { IntegrationExchangesService } from './integration-exchanges.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `integration_exchanges`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('integrations/integration-exchanges')
@Controller('integrations/integration-exchanges')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationExchangesController {
  constructor(private readonly svc: IntegrationExchangesService) {}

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
