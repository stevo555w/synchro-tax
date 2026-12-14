/**
 * Contrôleur HTTP org-scoped de la ressource `organization_authorities`.
 *
 * Le tenant vient du paramètre `:organizationId`, validé par les guards
 * globaux. Les mutations exigent `organization.update`; les lectures
 * exigent `organization.read`. La suppression HTTP radie le rattachement
 * et ne cascade jamais vers ses identifiants ou ses régimes.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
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
import { ORGANIZATIONS_PERMISSIONS } from '../organizations.permissions';
import {
  CreateOrganizationAuthorityRequest,
  CreateOrganizationAuthoritySchema,
  ListOrganizationAuthoritiesResponse,
  ListOrganizationAuthoritiesQuerySchema,
  ListOrganizationAuthoritiesQueryDto,
  type ListOrganizationAuthoritiesQuery,
  OrganizationAuthorityResponse,
  UpdateOrganizationAuthorityRequest,
  UpdateOrganizationAuthoritySchema,
  type CreateOrganizationAuthorityDto,
  type UpdateOrganizationAuthorityDto,
} from './authorities.dto';
import { OrganizationAuthoritiesService } from './authorities.service';

/** Endpoints de gestion des administrations liées à une organisation. */
@ApiTags('organization/authorities')
@ApiCookieAuth('sessionCookie')
@Controller('organizations/:organizationId/authorities')
export class OrganizationAuthoritiesController {
  /**
   * @param service Service org-scoped des rattachements administratifs.
   */
  constructor(private readonly service: OrganizationAuthoritiesService) {}

  /**
   * Liste les rattachements administratifs et leurs données associées.
   *
   * @param ctx Contexte tenant établi par les guards globaux.
   * @returns Les rattachements actifs et radiés, triés avec le principal en tête.
   */
  @Get()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiQuery({ type: ListOrganizationAuthoritiesQueryDto })
  @ApiOperation({
    summary: 'Lister les administrations d’une organisation',
    description:
      'Retourne les rattachements actifs et historiques, leurs centres, ' +
      'identifiants officiels et affectations de régime.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiResponse({ status: 200, type: ListOrganizationAuthoritiesResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.read` absente.',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou hors périmètre.',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListOrganizationAuthoritiesQuerySchema))
    query: ListOrganizationAuthoritiesQuery,
  ): Promise<ListOrganizationAuthoritiesResponse> {
    return this.service.list(ctx, query);
  }

  /**
   * Consulte un rattachement administratif par son UUID relationnel.
   *
   * @param ctx Contexte tenant établi par les guards globaux.
   * @param id UUID de la ligne `organization_authorities`.
   * @returns Fiche complète avec ses identifiants et régimes.
   */
  @Get(':organizationAuthorityId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Consulter une administration rattachée',
    description:
      'Retourne le rattachement appartenant à l’organisation, avec son ' +
      'administration de référence, son centre, ses identifiants et son ' +
      'historique de régimes.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({
    name: 'organizationAuthorityId',
    format: 'uuid',
    description:
      'UUID du rattachement, pas celui de l’administration de référence.',
  })
  @ApiResponse({ status: 200, type: OrganizationAuthorityResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.read` absente.',
  })
  @ApiResponse({
    status: 404,
    description: 'Rattachement absent ou hors organisation.',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationAuthorityId', ParseUUIDPipe) id: string,
  ): Promise<OrganizationAuthorityResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Crée un rattachement et ses identifiants/régimes dans une même transaction.
   *
   * @param ctx Contexte tenant et acteur établi par les guards.
   * @param body Administration, centre facultatif, identifiants par schéma et
   * périodes de régime déclarées.
   * @returns Fiche créée après application des contraintes de référence.
   */
  @Post()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Rattacher une administration',
    description:
      'Crée un rattachement administratif et, si fournis, ses identifiants ' +
      'et périodes de régime atomiquement. Une seule administration peut ' +
      'être principale pour l’organisation.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiBody({ type: CreateOrganizationAuthorityRequest })
  @ApiResponse({
    status: 201,
    type: OrganizationAuthorityResponse,
    description: 'Rattachement créé.',
  })
  @ApiResponse({
    status: 400,
    description: 'Corps ou références incompatibles.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente.',
  })
  @ApiResponse({ status: 404, description: 'Organisation hors périmètre.' })
  @ApiResponse({
    status: 409,
    description:
      'Administration déjà liée, identifiant en conflit ou période de régime chevauchante.',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateOrganizationAuthoritySchema))
    body: CreateOrganizationAuthorityDto,
  ): Promise<OrganizationAuthorityResponse> {
    return this.service.create(ctx, body);
  }

  /**
   * Met à jour les champs mutables du rattachement.
   *
   * @param ctx Contexte tenant établi par les guards globaux.
   * @param id UUID du rattachement.
   * @param body Champs partiels validés; l'administration reste immuable.
   * @returns Fiche mise à jour.
   */
  @Patch(':organizationAuthorityId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Modifier un rattachement administratif',
    description:
      'Met à jour le centre, le statut, la date d’affiliation ou la priorité. ' +
      'Les identifiants et affectations déjà enregistrés restent conservés.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'organizationAuthorityId', format: 'uuid' })
  @ApiBody({ type: UpdateOrganizationAuthorityRequest })
  @ApiResponse({ status: 200, type: OrganizationAuthorityResponse })
  @ApiResponse({ status: 400, description: 'Corps ou centre invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente.',
  })
  @ApiResponse({
    status: 404,
    description: 'Rattachement absent ou hors tenant.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Une autre administration ou un autre identifiant est déjà principal.',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationAuthorityId', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateOrganizationAuthoritySchema))
    body: UpdateOrganizationAuthorityDto,
  ): Promise<OrganizationAuthorityResponse> {
    return this.service.update(ctx, id, body);
  }

  /**
   * Radie le rattachement tout en préservant ses enfants et son historique.
   *
   * @param ctx Contexte tenant établi par les guards globaux.
   * @param id UUID du rattachement à radier.
   * @returns Fiche conservée avec `status=deregistered`.
   */
  @Delete(':organizationAuthorityId')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_UPDATE)
  @ApiOperation({
    summary: 'Radier un rattachement administratif',
    description:
      'Désactive logiquement le rattachement et retire son statut principal. ' +
      'Aucune ligne liée d’identifiant ou de régime n’est supprimée.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'organizationAuthorityId', format: 'uuid' })
  @ApiResponse({ status: 200, type: OrganizationAuthorityResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.update` absente.',
  })
  @ApiResponse({
    status: 404,
    description: 'Rattachement absent ou hors tenant.',
  })
  async deregister(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationAuthorityId', ParseUUIDPipe) id: string,
  ): Promise<OrganizationAuthorityResponse> {
    return this.service.deregister(ctx, id);
  }
}
