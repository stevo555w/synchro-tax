import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { PlatformRoleGuard } from '../../common/guards/platform-role.guard';
import { SessionGuard } from '../../common/guards/session.guard';
import { DeclarationCasesRepository } from './declaration-cases/declaration-cases.repository';
import { ORGANIZATIONS_PERMISSIONS } from '../organizations/organizations.permissions';

@ApiTags('platform/declarations')
@Controller('platform/organizations/:organizationId/declarations')
@UseGuards(SessionGuard, PlatformRoleGuard, PermissionsGuard)
export class DeclarationsPlatformController {
  constructor(private readonly cases: DeclarationCasesRepository) {}

  @Get()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.PLATFORM_MANAGE_USERS)
  @ApiOperation({
    summary:
      'Lecture plateforme des dossiers, événements et alertes de déclarations',
  })
  readOrganizationDeclarations(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ) {
    return this.cases.platformSnapshot(organizationId);
  }
}
