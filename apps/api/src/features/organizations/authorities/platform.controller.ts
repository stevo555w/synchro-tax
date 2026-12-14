/**
 * Rôle : endpoints de lecture plateforme des rattachements administratifs
 * d’une organisation.
 *
 * Cette surface est séparée du contrôleur général des organisations pour
 * garder les routes, contrats et tests de la ressource `authorities` au même
 * endroit. Le service vérifie que le rattachement appartient à l’organisation
 * demandée, y compris pour un administrateur plateforme.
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
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ORGANIZATIONS_PERMISSIONS } from '../organizations.permissions';
import {
  ListOrganizationAuthoritiesResponse,
  ListOrganizationAuthoritiesQuerySchema,
  ListOrganizationAuthoritiesQueryDto,
  type ListOrganizationAuthoritiesQuery,
  OrganizationAuthorityResponse,
} from './authorities.dto';
import { OrganizationAuthoritiesService } from './authorities.service';

/**
 * Contrôleur plateforme des administrations rattachées aux organisations.
 *
 * Les guards de session et de permission valident l’accès à l’annuaire. Le
 * service filtre toujours les rattachements sur l’organisation demandée.
 */
@ApiTags('platform/organization-authorities')
@ApiCookieAuth('sessionCookie')
@Controller('platform/organizations')
@UseGuards(PlatformRoleGuard)
export class PlatformOrganizationAuthoritiesController {
  /**
   * @param authorities Service métier des rattachements administratifs.
   */
  constructor(private readonly authorities: OrganizationAuthoritiesService) {}

  /**
   * Liste les rattachements administratifs d'une organisation pour l'audit
   * plateforme. La réponse comprend les centres, identifiants et régimes.
   *
   * @param ctx Contexte plateforme établi par les guards globaux.
   * @param organizationId UUID de l'organisation cible.
   * @returns Rattachements actifs et historiques de l'organisation.
   */
  @Get(':organizationId/authorities')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiQuery({ type: ListOrganizationAuthoritiesQueryDto })
  @ApiOperation({
    summary: 'Lister les administrations rattachées d’une organisation',
    description:
      'Lecture plateforme des rattachements administratifs et de leurs ' +
      'centres, identifiants officiels et affectations de régime.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiResponse({ status: 200, type: ListOrganizationAuthoritiesResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise.',
  })
  async listAuthorities(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(new ZodValidationPipe(ListOrganizationAuthoritiesQuerySchema))
    query: ListOrganizationAuthoritiesQuery,
  ): Promise<ListOrganizationAuthoritiesResponse> {
    return this.authorities.listForPlatform(ctx, organizationId, query);
  }

  /**
   * Consulte un rattachement administratif dans le contexte plateforme.
   *
   * @param ctx Contexte plateforme établi par les guards globaux.
   * @param organizationId UUID de l'organisation cible.
   * @param organizationAuthorityId UUID relationnel du rattachement.
   * @returns Fiche complète liée exclusivement à l'organisation du chemin.
   */
  @Get(':organizationId/authorities/:organizationAuthorityId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary: 'Consulter une administration rattachée',
    description:
      'Lecture plateforme de la fiche du rattachement, de son centre, de ' +
      'ses identifiants et de son historique de régimes.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({
    name: 'organizationAuthorityId',
    format: 'uuid',
    description: 'UUID du rattachement administratif.',
  })
  @ApiResponse({ status: 200, type: OrganizationAuthorityResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_users requise.',
  })
  @ApiResponse({
    status: 404,
    description: 'Rattachement absent ou hors organisation.',
  })
  async findAuthority(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('organizationAuthorityId', ParseUUIDPipe)
    organizationAuthorityId: string,
  ): Promise<OrganizationAuthorityResponse> {
    return this.authorities.findByIdForPlatform(
      ctx,
      organizationId,
      organizationAuthorityId,
    );
  }
}
