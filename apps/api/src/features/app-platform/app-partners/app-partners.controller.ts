import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { CurrentContext } from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { AppPartnersService } from './app-partners.service';

const CreateAppPartnerSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  contactName: z.string().trim().min(2).max(160),
  contactEmail: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  websiteUrl: z
    .union([
      z
        .string()
        .trim()
        .url()
        .refine((url) => url.startsWith('https://')),
      z.literal(''),
    ])
    .optional(),
});

const ReviewPartnerAppSchema = z
  .object({
    decision: z.enum(['approve', 'return_to_draft']),
  })
  .strict();

@ApiTags('platform/app-partners')
@ApiCookieAuth('sessionCookie')
@Controller('platform/app-partners')
@UseGuards(PlatformRoleGuard)
@RequirePermission('platform.manage_users')
export class AppPartnersController {
  constructor(private readonly partners: AppPartnersService) {}

  @Get()
  @ApiOperation({ summary: 'Liste les profils partenaires éditeurs SaaS' })
  list(@CurrentContext() ctx: RequestContext, @Query('limit') limit?: string) {
    const parsedLimit = limit ? Number(limit) : 100;
    return this.partners.list(
      ctx,
      Number.isInteger(parsedLimit) ? parsedLimit : 100,
    );
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulter la fiche détaillée d’un partenaire éditeur',
  })
  get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.get(ctx, id);
  }

  @Get(':id/apps')
  @ApiOperation({
    summary: 'Lister les fiches et versions d’un partenaire éditeur',
  })
  listApps(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.listPartnerApps(ctx, id);
  }

  @Post(':id/apps/:appId/review')
  @RequirePermission('platform.manage_users', 'platform.review_apps')
  @ApiOperation({
    summary:
      'Approuver et publier une fiche en revue ou la renvoyer au brouillon',
  })
  reviewApp(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('appId', ParseUUIDPipe) appId: string,
    @Body(new ZodValidationPipe(ReviewPartnerAppSchema))
    body: z.infer<typeof ReviewPartnerAppSchema>,
  ) {
    return this.partners.reviewPartnerApp(ctx, {
      partnerId: id,
      appId,
      decision: body.decision,
    });
  }

  @Post()
  @ApiOperation({
    summary: 'Crée un profil partenaire en attente d’activation',
  })
  create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateAppPartnerSchema))
    body: z.infer<typeof CreateAppPartnerSchema>,
  ) {
    return this.partners.create(ctx, {
      companyName: body.companyName,
      contactName: body.contactName,
      contactEmail: body.contactEmail,
      websiteUrl: body.websiteUrl || null,
    });
  }

  @Post(':id/invite')
  @ApiOperation({
    summary:
      'Lie le compte éditeur et envoie un lien sécurisé de vérification et de définition du mot de passe',
  })
  invite(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.invite(ctx, id);
  }

  @Get(':id/invitation-delivery')
  @ApiOperation({
    summary:
      'Consulter le statut sans contenu sensible du dernier email d’invitation',
  })
  invitationDelivery(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.invitationDeliveryStatus(ctx, id);
  }

  @Post(':id/activate')
  @ApiOperation({
    summary: 'Associe le compte vérifié du contact et active le partenaire',
  })
  activate(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.activate(ctx, id);
  }

  @Post(':id/suspend')
  @ApiOperation({ summary: 'Suspend un partenaire actif' })
  suspend(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.suspend(ctx, id);
  }

  @Delete(':id')
  @ApiOperation({
    summary:
      'Supprime un profil partenaire en attente et son compte d’invitation non revendiqué',
  })
  deletePending(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.deletePending(ctx, id);
  }
}
