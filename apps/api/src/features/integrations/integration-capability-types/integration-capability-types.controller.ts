/**
 * Rôle : prototype non activé du contrôleur plateforme de `integration_capability_types`.
 *
 * Contrat futur : `GET/POST /v1/platform/integrations/capability-types` et
 * `GET/PATCH/DELETE /v1/platform/integrations/capability-types/:code`. Le `code` est la clé
 * primaire textuelle; ce n’est ni un UUID ni une ressource d’organisation.
 *
 * Accès futur : `platform.manage_integrations`. Les types forment le référentiel utilisé par
 * les capacités configurées sous les connexions. Les routes actuelles du contrôleur ne sont
 * que des squelettes et le module ne l’enregistre pas.
 *
 * DTO, OpenAPI, pagination, erreurs et tests requis :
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

import { IntegrationCapabilityTypesService } from './integration-capability-types.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `integration_capability_types`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('integrations/integration-capability-types')
@Controller('integrations/integration-capability-types')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationCapabilityTypesController {
  constructor(private readonly svc: IntegrationCapabilityTypesService) {}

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
