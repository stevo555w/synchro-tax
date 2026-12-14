/**
 * Contrôleur HTTP des obligations fiscales de l'organisation active.
 *
 * Routes exposées sous `/v1/tax/organization-obligations` :
 * - `GET /` : liste paginée des obligations, avec état, échéance et année;
 * - `GET /:id` : détail d'une obligation et de son dernier dossier non annulé.
 *
 * Le tenant vient du contexte de session établi par les gardes globaux.
 * Aucun identifiant d'organisation n'est accepté dans le chemin, la query
 * ou le body. `tax.read` est requis pour chaque lecture. Les mutations ne
 * sont pas exposées : génération, calcul et acceptation suivent leurs
 * workflows dédiés.
 *
 * Dépend de `OrganizationObligationsService`, des contrats Zod/OpenAPI du
 * DTO, `CurrentContext`, `RequirePermission` et `ZodValidationPipe`.
 *
 * Ressources consultées indirectement : `organization_obligations`,
 * `tax_obligation_types`, `declaration_cases`, sous RLS.
 *
 * Migrations d'origine : `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`.
 */
import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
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
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  ListOrganizationObligationsQueryDto,
  ListOrganizationObligationsQuerySchema,
  ListOrganizationObligationsResponseDto,
  OrganizationObligationResponse,
  type ListOrganizationObligationsQuery,
} from './obligations.dto';
import { OrganizationObligationsService } from './obligations.service';

/** Contrôleur tenant-scoped des obligations consultables par l'organisation. */
@ApiTags('tax/organization-obligations')
@ApiCookieAuth('sessionCookie')
@Controller('tax/organization-obligations')
export class ObligationsController {
  /**
   * @param service Service applicatif des lectures tenant.
   */
  constructor(private readonly service: OrganizationObligationsService) {}

  /**
   * Liste les obligations de l'organisation active.
   *
   * @param ctx Contexte authentifié, dont l'organisation est établie par les
   * gardes de session et d'organisation.
   * @param query Filtres de statut, d'échéance et d'année, plus pagination.
   * @returns Une page et le curseur opaque de continuation éventuel.
   * @throws Réponse 400 si les filtres ou le curseur sont invalides.
   * @throws Réponse 403 si `tax.read` n'est pas accordée.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Lister les obligations fiscales de l’organisation',
    description:
      'Retourne les obligations du tenant actif, y compris les informations ' +
      'de déclaration et les indicateurs calculés d’échéance. Le tenant est ' +
      'dérivé de la session et aucun organizationId n’est accepté.',
  })
  @ApiQuery({ type: ListOrganizationObligationsQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Page des obligations de l’organisation active.',
    type: ListOrganizationObligationsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Filtre ou curseur invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({ status: 404, description: 'Organisation inaccessible.' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListOrganizationObligationsQuerySchema))
    query: ListOrganizationObligationsQuery,
  ): Promise<ListOrganizationObligationsResponseDto> {
    return this.service.list(ctx, query);
  }

  /**
   * Consulte une obligation de l'organisation active.
   *
   * Les identifiants absents et ceux d'un autre tenant produisent la même
   * réponse 404, grâce à la RLS et au filtre explicite du dépôt.
   *
   * @param ctx Contexte authentifié contenant le tenant actif.
   * @param id UUID de l'obligation.
   * @returns L'obligation et son éventuelle déclaration associée.
   * @throws Réponse 400 si l'UUID est mal formé.
   * @throws Réponse 403 si `tax.read` n'est pas accordée.
   * @throws Réponse 404 si l'obligation est absente ou hors tenant.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Consulter une obligation fiscale',
    description:
      'Retourne le détail d’une obligation appartenant à l’organisation ' +
      'active. Un identifiant d’un autre tenant n’est pas divulgué.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'Identifiant de l’obligation.',
  })
  @ApiResponse({
    status: 200,
    description: 'Obligation trouvée dans le tenant actif.',
    type: OrganizationObligationResponse,
  })
  @ApiResponse({ status: 400, description: 'UUID invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({
    status: 404,
    description: 'Obligation absente ou inaccessible.',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<OrganizationObligationResponse> {
    return this.service.findById(ctx, id);
  }
}
