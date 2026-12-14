import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { CurrentContext } from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { OrganizationGuard } from '../../../common/guards/organization.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { SessionGuard } from '../../../common/guards/session.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { DECLARATIONS_PERMISSIONS } from '../declarations.permissions';
import {
  AmendDeclarationSchema,
  CreateDeclarationCasesSchema,
  ListDeclarationCasesQuerySchema,
  UpdateDeclarationCasesSchema,
} from './declaration-cases.dto';
import type {
  AmendDeclarationDto,
  CreateDeclarationCasesDto,
  ListDeclarationCasesQuery,
  UpdateDeclarationCasesDto,
} from './declaration-cases.dto';
import { DeclarationCasesService } from './declaration-cases.service';

const PrepareSchema = z.object({ calculation_id: z.string().uuid() });
const NoteSchema = z.object({
  note: z.string().trim().min(1).max(2000).optional(),
});
const ExternalReferenceSchema = z.object({
  external_reference: z.string().trim().min(1).max(200).optional(),
});
const ConfirmationSchema = z.object({
  external_reference: z.string().trim().min(1).max(200),
});
const RejectionSchema = z.object({
  reason: z.string().trim().min(1).max(2000),
});

@ApiTags('declarations/declaration-cases')
@Controller('organizations/:organizationId/declaration-cases')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class DeclarationCasesController {
  constructor(private readonly svc: DeclarationCasesService) {}

  @Get()
  @RequirePermission(DECLARATIONS_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Liste les dossiers de déclaration de l’organisation',
  })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListDeclarationCasesQuerySchema))
    query: ListDeclarationCasesQuery,
  ) {
    return this.svc.list(ctx, query);
  }

  @Get(':id')
  @RequirePermission(DECLARATIONS_PERMISSIONS.READ)
  @ApiOperation({ summary: 'Retourne un dossier de déclaration' })
  get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.svc.findById(ctx, id);
  }

  @Post()
  @RequirePermission(DECLARATIONS_PERMISSIONS.PREPARE)
  @ApiOperation({ summary: 'Crée un brouillon de déclaration' })
  create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateDeclarationCasesSchema))
    dto: CreateDeclarationCasesDto,
  ) {
    return this.svc.createDraft(ctx, dto);
  }

  @Patch(':id')
  @RequirePermission(DECLARATIONS_PERMISSIONS.PREPARE)
  @ApiOperation({ summary: 'Modifie un brouillon de déclaration' })
  update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateDeclarationCasesSchema))
    dto: UpdateDeclarationCasesDto,
  ) {
    return this.svc.updateDraft(ctx, id, dto);
  }

  @Post(':id/prepare')
  @RequirePermission(DECLARATIONS_PERMISSIONS.PREPARE)
  prepare(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(PrepareSchema))
    body: z.infer<typeof PrepareSchema>,
  ) {
    return this.svc.prepare(ctx, id, body.calculation_id);
  }

  @Post(':id/request-review')
  @RequirePermission(DECLARATIONS_PERMISSIONS.PREPARE)
  requestReview(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(NoteSchema)) body: z.infer<typeof NoteSchema>,
  ) {
    return this.svc.requestReview(ctx, id, body.note);
  }

  @Post(':id/approve')
  @RequirePermission(DECLARATIONS_PERMISSIONS.APPROVE)
  approve(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(NoteSchema)) body: z.infer<typeof NoteSchema>,
  ) {
    return this.svc.approve(ctx, id, body.note);
  }

  @Post(':id/submit')
  @RequirePermission(DECLARATIONS_PERMISSIONS.SUBMIT)
  @ApiOperation({ summary: 'Démarre le suivi d’un dépôt manuel' })
  submit(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (
      !idempotencyKey ||
      !z.string().uuid().safeParse(idempotencyKey).success
    ) {
      throw new BadRequestException(
        'A UUID Idempotency-Key header is required',
      );
    }
    return this.svc.beginManualSubmission(ctx, id, idempotencyKey);
  }

  @Post(':id/record-submission')
  @RequirePermission(DECLARATIONS_PERMISSIONS.SUBMIT)
  recordSubmission(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ExternalReferenceSchema))
    body: z.infer<typeof ExternalReferenceSchema>,
  ) {
    return this.svc.recordManualSubmission(ctx, id, body.external_reference);
  }

  @Post(':id/confirm')
  @RequirePermission(DECLARATIONS_PERMISSIONS.SUBMIT)
  @ApiOperation({
    summary: 'Enregistre une confirmation manuelle avec preuve jointe',
  })
  confirm(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ConfirmationSchema))
    body: z.infer<typeof ConfirmationSchema>,
  ) {
    return this.svc.recordConfirmation(ctx, id, body.external_reference);
  }

  @Post(':id/reject')
  @RequirePermission(DECLARATIONS_PERMISSIONS.SUBMIT)
  reject(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(RejectionSchema))
    body: z.infer<typeof RejectionSchema>,
  ) {
    return this.svc.reject(ctx, id, body.reason);
  }

  @Post(':id/amend')
  @RequirePermission(DECLARATIONS_PERMISSIONS.PREPARE)
  @ApiOperation({
    summary: 'Crée un brouillon rectificatif pour une déclaration déposée',
  })
  amend(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AmendDeclarationSchema))
    body: AmendDeclarationDto,
  ) {
    return this.svc.amend(ctx, id, body);
  }
}
