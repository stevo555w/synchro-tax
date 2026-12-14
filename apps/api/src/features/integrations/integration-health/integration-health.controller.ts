/**
 * Rôle : prototype non activé d’une lecture plateforme de `integration_health`.
 *
 * Contrat futur : `GET /v1/platform/integrations/providers/:providerId/connections/:connectionId/capabilities/:capabilityId/health`.
 * La table a une seule ligne par capacité et l’état est géré par les use cases/disjoncteurs;
 * aucun CRUD générique, création, modification ni suppression directe n’est prévu.
 *
 * Accès futur : `platform.manage_integrations`. La santé est liée à une capacité globale, pas à
 * l’organisation qui déclenche éventuellement une route. Ne pas exposer les diagnostics sensibles
 * aux utilisateurs tenant.
 *
 * Le contrôleur n’est pas enregistré et ses routes sont des squelettes. DTO de lecture,
 * documentation OpenAPI et tests : `apps/api/src/features/integrations/README.md`.
 * Migration : 0015.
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

import { IntegrationHealthService } from './integration-health.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `integration_health`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('integrations/integration-health')
@Controller('integrations/integration-health')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationHealthController {
  constructor(private readonly svc: IntegrationHealthService) {}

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
