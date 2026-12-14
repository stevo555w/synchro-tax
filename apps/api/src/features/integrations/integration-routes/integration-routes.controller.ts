/**
 * Rôle : prototype non activé du contrôleur de `integration_routes`, ressource multi-scope.
 *
 * Contrat futur : endpoints plateforme `/v1/platform/integrations/routes` pour les scopes
 * `platform` et `country`; endpoints tenant
 * `/v1/organizations/:organizationId/integrations/routes` limités à `route_scope=organization`.
 * L’identifiant tenant provient du chemin et du contexte authentifié, jamais du body.
 *
 * Accès futur : `platform.manage_integrations` pour plateforme/pays, `integrations.manage` pour
 * routes d’organisation. Ne jamais permettre au tenant de modifier une route globale ou pays.
 * Le guard DB vérifie que le code de capacité correspond à `capability_id`.
 *
 * Ce contrôleur n’est pas enregistré et ses décorateurs de route sont des squelettes.
 * Contrats, DTO, erreurs, pagination et tests : `apps/api/src/features/integrations/README.md`.
 * Migration : 0015, scopes matérialisés par 0023.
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

import { IntegrationRoutesService } from './integration-routes.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `integration_routes`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('integrations/integration-routes')
@Controller('integrations/integration-routes')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationRoutesController {
  constructor(private readonly svc: IntegrationRoutesService) {}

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
