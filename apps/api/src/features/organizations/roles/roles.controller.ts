/**
 * Rôle : Routes org-scoped de gestion des rôles personnalisés.
 *
 * Les lectures sont accessibles aux membres de l'organisation disposant de
 * `members.manage` et aux administrateurs plateforme disposant de
 * `platform.manage_users`. Les mutations restent réservées aux membres de
 * l'organisation disposant de `members.manage`.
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
  Put,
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
import {
  RequireAnyPermission,
  RequirePermission,
} from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  CreateOrganizationRoleRequest,
  CreateOrganizationRoleSchema,
  ListRolesQueryDto,
  ListRolesQuerySchema,
  ListRolesResponseDto,
  RolePermissionsResponseDto,
  RoleResponse,
  SetRolePermissionsRequest,
  SetRolePermissionsSchema,
  UpdateRoleRequest,
  UpdateRoleSchema,
  type CreateOrganizationRoleDto,
  type ListRolesQuery,
  type SetRolePermissionsDto,
  type UpdateRoleDto,
} from '../../access/roles/roles.dto';
import { RolesService } from '../../access/roles/roles.service';

@ApiTags('organizations/roles')
@ApiCookieAuth('sessionCookie')
@Controller('organizations/:organizationId')
export class OrganizationRolesController {
  constructor(private readonly roles: RolesService) {}

  @Get('roles')
  @RequireAnyPermission('members.manage', 'platform.manage_users')
  @ApiOperation({
    summary: 'Liste les rôles personnalisés de l’organisation',
    description:
      'Liste paginée des rôles personnalisés appartenant à ' +
      'l’organisation du chemin. Lecture autorisée avec `members.manage` ' +
      'dans cette organisation ou `platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: ListRolesQueryDto })
  @ApiResponse({ status: 200, type: ListRolesResponseDto })
  @ApiResponse({
    status: 403,
    description:
      'Permission `members.manage` ou `platform.manage_users` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou hors périmètre',
  })
  list(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Query(new ZodValidationPipe(ListRolesQuerySchema)) query: ListRolesQuery,
  ): Promise<ListRolesResponseDto> {
    return this.roles.listOrganization(ctx, organizationId, query);
  }

  @Post('roles')
  @RequirePermission('members.manage')
  @ApiOperation({
    summary: 'Créer un rôle personnalisé dans l’organisation',
    description:
      'Crée un rôle personnalisé organisationnel. `organizationId`, ' +
      '`scopeKind` et `isSystem` sont imposés par la route.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiBody({ type: CreateOrganizationRoleRequest })
  @ApiResponse({ status: 201, type: RoleResponse })
  @ApiResponse({ status: 400, description: 'Corps invalide' })
  @ApiResponse({
    status: 403,
    description:
      'Permission `members.manage` ou `platform.manage_users` absente',
  })
  @ApiResponse({
    status: 409,
    description: 'Code de rôle déjà utilisé dans cette organisation',
  })
  create(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body(new ZodValidationPipe(CreateOrganizationRoleSchema))
    body: CreateOrganizationRoleDto,
  ): Promise<RoleResponse> {
    return this.roles.createOrganizationRole(ctx, organizationId, body);
  }

  @Get('roles/:roleId/permissions')
  @RequireAnyPermission('members.manage', 'platform.manage_users')
  @ApiOperation({
    summary: 'Lire les permissions d’un rôle personnalisé',
    description:
      'Retourne les codes de permission du rôle personnalisé de cette ' +
      'organisation. Lecture autorisée avec `members.manage` dans cette ' +
      'organisation ou `platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'roleId', format: 'uuid' })
  @ApiResponse({ status: 200, type: RolePermissionsResponseDto })
  @ApiResponse({
    status: 403,
    description:
      'Permission `members.manage` ou `platform.manage_users` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rôle introuvable ou hors organisation',
  })
  listPermissions(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ): Promise<RolePermissionsResponseDto> {
    return this.roles.listOrganizationRolePermissions(
      ctx,
      organizationId,
      roleId,
    );
  }

  @Put('roles/:roleId/permissions')
  @RequirePermission('members.manage')
  @ApiOperation({
    summary: 'Remplacer les permissions d’un rôle personnalisé',
    description:
      'Remplace atomiquement l’ensemble des permissions du rôle. ' +
      'Requiert `members.manage`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'roleId', format: 'uuid' })
  @ApiBody({ type: SetRolePermissionsRequest })
  @ApiResponse({ status: 200, type: RolePermissionsResponseDto })
  @ApiResponse({ status: 400, description: 'Codes de permission invalides' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rôle introuvable ou hors organisation',
  })
  setPermissions(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body(new ZodValidationPipe(SetRolePermissionsSchema))
    body: SetRolePermissionsDto,
  ): Promise<RolePermissionsResponseDto> {
    return this.roles.setOrganizationRolePermissions(
      ctx,
      organizationId,
      roleId,
      body,
    );
  }

  @Patch('roles/:roleId')
  @RequirePermission('members.manage')
  @ApiOperation({
    summary: 'Modifier le libellé d’un rôle personnalisé',
    description: 'Modifie uniquement le libellé. Requiert `members.manage`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'roleId', format: 'uuid' })
  @ApiBody({ type: UpdateRoleRequest })
  @ApiResponse({ status: 200, type: RoleResponse })
  @ApiResponse({ status: 400, description: 'Corps invalide' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rôle introuvable ou hors organisation',
  })
  update(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @Body(new ZodValidationPipe(UpdateRoleSchema)) body: UpdateRoleDto,
  ): Promise<RoleResponse> {
    return this.roles.updateOrganizationRole(ctx, organizationId, roleId, body);
  }

  @Delete('roles/:roleId')
  @RequirePermission('members.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un rôle personnalisé',
    description:
      'Supprime normalement le rôle. La suppression est refusée tant que ' +
      'des membres ou invitations le référencent.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'roleId', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Rôle supprimé' })
  @ApiResponse({
    status: 403,
    description: 'Permission `members.manage` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rôle introuvable ou hors organisation',
  })
  @ApiResponse({ status: 409, description: 'Rôle encore référencé' })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ): Promise<void> {
    await this.roles.deleteOrganizationRole(ctx, organizationId, roleId);
  }

  @Get('roles/:roleId')
  @RequireAnyPermission('members.manage', 'platform.manage_users')
  @ApiOperation({
    summary: 'Lire un rôle personnalisé',
    description:
      'Retourne un rôle personnalisé de cette organisation. Lecture autorisée ' +
      'avec `members.manage` dans cette organisation ou `platform.manage_users`.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'roleId', format: 'uuid' })
  @ApiResponse({ status: 200, type: RoleResponse })
  @ApiResponse({
    status: 403,
    description:
      'Permission `members.manage` ou `platform.manage_users` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Rôle introuvable ou hors organisation',
  })
  findById(
    @CurrentContext() ctx: RequestContext,
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ): Promise<RoleResponse> {
    return this.roles.findOrganizationRole(ctx, organizationId, roleId);
  }
}
