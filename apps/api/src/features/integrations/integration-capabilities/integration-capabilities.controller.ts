/**
 * Rôle : prototype non activé du contrôleur plateforme de `integration_capabilities`.
 *
 * Contrat futur : opérations imbriquées sous
 * `/v1/platform/integrations/providers/:providerId/connections/:connectionId/capabilities`.
 * Une capacité appartient à une connexion globale et référence un code de
 * `integration_capability_types`; elle n’est pas possédée par une organisation.
 *
 * Accès futur : `platform.manage_integrations`. Respecter les guards SQL de mode, environnement,
 * connexion active et accès confirmé. Toute mutation de statut doit réutiliser les use cases
 * existants. Ce contrôleur n’est pas enregistré dans `IntegrationsModule`; ses chemins actuels
 * sont des squelettes.
 *
 * DTO, pagination, erreurs, OpenAPI et tests requis :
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

import { IntegrationCapabilitiesService } from './integration-capabilities.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `integration_capabilities`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('integrations/integration-capabilities')
@Controller('integrations/integration-capabilities')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationCapabilitiesController {
  constructor(private readonly svc: IntegrationCapabilitiesService) {}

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
