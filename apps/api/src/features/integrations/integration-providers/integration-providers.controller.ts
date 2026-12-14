/**
 * Rôle : prototype non activé du contrôleur plateforme de `integration_providers`.
 *
 * Contrat futur : `GET/POST /v1/platform/integrations/providers`,
 * `GET/PATCH/DELETE /v1/platform/integrations/providers/:providerId`.
 * Toute méthode reste inaccessible tant que ce contrôleur n’est pas enregistré dans
 * `IntegrationsModule`; ses chemins/décorateurs actuels sont des squelettes.
 *
 * Accès futur : permission plateforme `platform.manage_integrations`. Le fournisseur est
 * global, sans `organizationId`; les plans et connexions sont ses ressources enfants.
 * La création exigera `Idempotency-Key`; les listes utiliseront `limit`/`cursor`
 * (défaut 50, maximum 200).
 *
 * Contrat détaillé, DTO, erreurs et tests requis : `apps/api/src/features/integrations/README.md`.
 * Ne jamais exposer d’erreur SQL brute ni de secret. Migrations : 0015, 0023.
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

import { IntegrationProvidersService } from './integration-providers.service';
import { SessionGuard } from '../../../common/guards/session.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { OrganizationGuard } from '../../../common/guards/organization.guard';

/**
 * Contrôleur HTTP de `integration_providers`.
 * Permissions vérifiées côté serveur (jamais l'UI).
 */
@ApiTags('integrations/integration-providers')
@Controller('integrations/integration-providers')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class IntegrationProvidersController {
  constructor(private readonly svc: IntegrationProvidersService) {}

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
