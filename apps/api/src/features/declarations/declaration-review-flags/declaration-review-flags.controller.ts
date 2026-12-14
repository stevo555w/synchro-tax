import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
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
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { DECLARATIONS_PERMISSIONS } from '../declarations.permissions';
import { DeclarationReviewFlagsService } from './declaration-review-flags.service';
import {
  ListDeclarationReviewFlagsQuerySchema,
  ResolveDeclarationReviewFlagSchema,
} from './declaration-review-flags.dto';
import type {
  ListDeclarationReviewFlagsQuery,
  ResolveDeclarationReviewFlagDto,
} from './declaration-review-flags.dto';

@ApiTags('declarations/declaration-review-flags')
@Controller('organizations/:organizationId/declaration-review-flags')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class DeclarationReviewFlagsController {
  constructor(private readonly svc: DeclarationReviewFlagsService) {}

  @Get()
  @RequirePermission(DECLARATIONS_PERMISSIONS.READ)
  @ApiOperation({ summary: 'Liste les alertes de revue des déclarations' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListDeclarationReviewFlagsQuerySchema))
    query: ListDeclarationReviewFlagsQuery,
  ) {
    return this.svc.list(
      ctx,
      query.caseId,
      query.openOnly === 'true',
      query.limit,
    );
  }

  @Get(':id')
  @RequirePermission(DECLARATIONS_PERMISSIONS.READ)
  get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.svc.findById(ctx, id);
  }

  @Post(':id/resolve')
  @RequirePermission(DECLARATIONS_PERMISSIONS.PREPARE)
  @ApiOperation({
    summary: 'Résout une alerte de revue par note ou déclaration rectificative',
  })
  resolve(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ResolveDeclarationReviewFlagSchema))
    body: ResolveDeclarationReviewFlagDto,
  ) {
    return this.svc.resolve(ctx, id, body);
  }
}
