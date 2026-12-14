/**
 * Contrôleur plateforme de consultation des obligations générées.
 *
 * Routes exposées sous `/v1/platform/tax/organization-obligations` :
 * - `GET /` : recherche globale des obligations, avec filtre facultatif
 *   `organizationId` dans la query-string;
 * - `GET /:id?organizationId=...` : détail d'une obligation, avec filtre
 *   facultatif sur l'organisation propriétaire.
 *
 * Le rôle plateforme actif et la permission `platform.validate_rules` sont
 * deux contrôles cumulatifs. Le chemin ne contient jamais d'identifiant
 * d'organisation. Cette vue est réservée à l'administration et s'appuie sur
 * `v_obligations_overview`; les routes organisationnelles interrogent les
 * tables tenant sous RLS.
 *
 * Dépend de `OrganizationObligationsService`, des DTO Zod/OpenAPI,
 * `PlatformRoleGuard`, `RequirePermission`, `CurrentContext` et
 * `ZodValidationPipe`.
 *
 * Ressources consultées indirectement : `v_obligations_overview`,
 * `organization_obligations`, `tax_obligation_types`, `declaration_cases`.
 *
 * Migrations d'origine : `0007_tax_declarations`, `0010_guards_views`,
 * `0011_row_level_security`.
 */
import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { TAX_ROUTE_PERMISSIONS } from '../tax.permissions';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  ListPlatformObligationsQueryDto,
  ListPlatformObligationsQuerySchema,
  ListPlatformObligationsResponseDto,
  PlatformObligationScopeQueryDto,
  PlatformObligationScopeQuerySchema,
  PlatformOrganizationObligationResponse,
  type ListPlatformObligationsQuery,
  type PlatformObligationScopeQuery,
} from './obligations.dto';
import { OrganizationObligationsService } from './obligations.service';

/** Contrôleur plateforme distinct de la ressource tenant des obligations. */
@ApiTags('platform/tax/organization-obligations')
@ApiCookieAuth('sessionCookie')
@Controller('platform/tax/organization-obligations')
@UseGuards(PlatformRoleGuard)
export class PlatformOrganizationObligationsController {
  /**
   * @param service Service applicatif des lectures de la vue plateforme.
   */
  constructor(private readonly service: OrganizationObligationsService) {}

  /**
   * Liste les obligations de toutes les organisations ou d'une organisation.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres métier, pagination et filtre tenant facultatif.
   * @returns Une page et le curseur de continuation éventuel.
   * @throws Réponse 400 si un filtre ou curseur est invalide.
   * @throws Réponse 403 si le rôle plateforme ou la permission manque.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Lister les obligations fiscales des organisations',
    description:
      'Recherche globale réservée aux validateurs plateforme. ' +
      '`organizationId` est un filtre facultatif de query-string; absent, ' +
      'la vue couvre toutes les organisations.',
  })
  @ApiQuery({ type: ListPlatformObligationsQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Page globale des obligations correspondant aux filtres.',
    type: ListPlatformObligationsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Filtre ou curseur invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absente.',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListPlatformObligationsQuerySchema))
    query: ListPlatformObligationsQuery,
  ): Promise<ListPlatformObligationsResponseDto> {
    return this.service.listForPlatform(ctx, query);
  }

  /**
   * Consulte une obligation par UUID avec filtre tenant facultatif.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de l'obligation.
   * @param scope `organizationId` facultatif, exclusivement en query-string.
   * @returns La projection de l'obligation dans le périmètre plateforme.
   * @throws Réponse 400 si l'UUID ou le filtre est invalide.
   * @throws Réponse 403 si le rôle plateforme ou la permission manque.
   * @throws Réponse 404 si l'obligation n'existe pas dans le filtre demandé.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Consulter une obligation fiscale depuis la plateforme',
    description:
      'Le filtre organisationnel est un paramètre query, jamais un segment ' +
      'de route. Sans ce filtre, la recherche porte sur la vue plateforme.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiQuery({ type: PlatformObligationScopeQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Obligation trouvée dans la vue plateforme.',
    type: PlatformOrganizationObligationResponse,
  })
  @ApiResponse({ status: 400, description: 'UUID ou filtre invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absente.',
  })
  @ApiResponse({ status: 404, description: 'Obligation introuvable.' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(PlatformObligationScopeQuerySchema))
    scope: PlatformObligationScopeQuery,
  ): Promise<PlatformOrganizationObligationResponse> {
    return this.service.findByIdForPlatform(ctx, id, scope.organizationId);
  }
}
