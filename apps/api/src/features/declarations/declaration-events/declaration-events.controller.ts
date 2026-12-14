import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentContext } from '../../../common/decorators/current-context.decorator';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { OrganizationGuard } from '../../../common/guards/organization.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { SessionGuard } from '../../../common/guards/session.guard';
import { DECLARATIONS_PERMISSIONS } from '../declarations.permissions';
import { ListDeclarationEventsQuerySchema } from './declaration-events.dto';
import type { ListDeclarationEventsQuery } from './declaration-events.dto';
import { DeclarationEventsService } from './declaration-events.service';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';

@ApiTags('declarations/declaration-events')
@Controller('organizations/:organizationId/declaration-events')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class DeclarationEventsController {
  constructor(private readonly svc: DeclarationEventsService) {}

  @Get()
  @RequirePermission(DECLARATIONS_PERMISSIONS.READ)
  @ApiOperation({ summary: 'Historique d’un dossier de déclaration' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListDeclarationEventsQuerySchema))
    query: ListDeclarationEventsQuery,
  ) {
    return this.svc.list(ctx, query.caseId, query.limit);
  }

  @Get(':id')
  @RequirePermission(DECLARATIONS_PERMISSIONS.READ)
  get(@CurrentContext() ctx: RequestContext, @Param('id') id: string) {
    if (!/^[1-9][0-9]*$/.test(id))
      throw new BadRequestException('Event id must be a positive integer');
    return this.svc.findById(ctx, id);
  }
}
