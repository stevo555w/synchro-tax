/**
 * Rôle : prototype non activé du contrôleur plateforme de `integration_connections`.
 *
 * Contrat futur : routes imbriquées sous
 * `/v1/platform/integrations/providers/:providerId/connections`; les opérations de liste,
 * détail, création, modification et désactivation sont décrites dans le README de la feature.
 * Ce contrôleur conserve actuellement des chemins squelettes et n’est pas enregistré dans
 * `IntegrationsModule`.
 *
 * Accès futur : `platform.manage_integrations`. Depuis la migration 0023, une connexion est
 * globale et n’a plus d’`organization_id`. Elle appartient à un fournisseur éventuel; ses
 * capacités et ses journaux sont des enfants. Une création exige `Idempotency-Key`.
 * Ne jamais renvoyer une valeur secrète : `secret_reference` pointe vers Vault.
 *
 * Pagination, DTO, OpenAPI, erreurs et tests requis :
 * `apps/api/src/features/integrations/README.md`. Migrations : 0008, 0015, 0023, 0025.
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

import { IntegrationConnectionsService } from './integration-connections.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `integration_connections`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('integrations/integration-connections')
@Controller('integrations/integration-connections')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationConnectionsController {
  constructor(private readonly svc: IntegrationConnectionsService) {}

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
