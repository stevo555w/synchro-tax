import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { AppPartnersService } from './app-partners.service';

const optionalHttpsUrl = z
  .union([
    z
      .string()
      .trim()
      .url()
      .refine((url) => url.startsWith('https://')),
    z.literal(''),
  ])
  .optional();

const CreatePartnerAppSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_-]{3,60}$/),
    name: z.string().trim().min(2).max(120),
    summary: z.string().trim().min(10).max(300),
    description: z.string().trim().max(10000).optional(),
    logoUrl: optionalHttpsUrl,
    coverUrl: optionalHttpsUrl,
    homepageUrl: z
      .string()
      .trim()
      .url()
      .refine((url) => url.startsWith('https://')),
    privacyPolicyUrl: optionalHttpsUrl,
    supportUrl: optionalHttpsUrl,
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    requestedScopes: z
      .array(z.string().regex(/^[a-z][a-z0-9_.:-]{1,99}$/))
      .max(50)
      .default([]),
    webhookTopics: z
      .array(z.string().regex(/^[a-z_]+\/[a-z_]+$/))
      .max(50)
      .default([]),
    redirectUrls: z
      .array(
        z
          .string()
          .url()
          .refine((url) => url.startsWith('https://')),
      )
      .max(20)
      .default([]),
    embeddedUrl: optionalHttpsUrl,
  })
  .strict();

const UpdatePartnerAppSchema = CreatePartnerAppSchema.partial()
  .omit({
    version: true,
    requestedScopes: true,
    webhookTopics: true,
    redirectUrls: true,
    embeddedUrl: true,
  })
  .strict()
  .refine(
    (body) => Object.keys(body).length > 0,
    'Au moins un champ doit être modifié.',
  );

@ApiTags('me/app-partner/apps')
@ApiCookieAuth('sessionCookie')
@Controller('me/app-partner/apps')
export class AppPartnerAppsController {
  constructor(private readonly partners: AppPartnersService) {}

  @Get()
  @ApiOperation({
    summary:
      'Lister les applications appartenant au partenaire éditeur connecté',
  })
  list(@CurrentContext() ctx: RequestContext, @Query('limit') limit?: string) {
    const parsed = limit ? Number(limit) : 50;
    return this.partners.listCurrentApps(
      ctx,
      Number.isInteger(parsed) ? parsed : 50,
    );
  }

  @Post()
  @ApiOperation({
    summary: 'Créer une fiche SaaS publique et sa première version brouillon',
  })
  create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreatePartnerAppSchema))
    body: z.infer<typeof CreatePartnerAppSchema>,
  ) {
    return this.partners.createCurrentApp(ctx, {
      code: body.code,
      name: body.name,
      summary: body.summary,
      description: body.description || null,
      logoUrl: body.logoUrl || null,
      coverUrl: body.coverUrl || null,
      homepageUrl: body.homepageUrl,
      privacyPolicyUrl: body.privacyPolicyUrl || null,
      supportUrl: body.supportUrl || null,
      version: body.version,
      requestedScopes: body.requestedScopes,
      webhookTopics: body.webhookTopics,
      redirectUrls: body.redirectUrls,
      embeddedUrl: body.embeddedUrl || null,
    });
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Modifier une fiche SaaS brouillon appartenant à l’éditeur courant',
  })
  update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdatePartnerAppSchema))
    body: z.infer<typeof UpdatePartnerAppSchema>,
  ) {
    return this.partners.updateCurrentApp(ctx, id, {
      ...body,
      ...(body.homepageUrl !== undefined
        ? { homepageUrl: body.homepageUrl || null }
        : {}),
      ...(body.description !== undefined
        ? { description: body.description || null }
        : {}),
      ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl || null } : {}),
      ...(body.coverUrl !== undefined
        ? { coverUrl: body.coverUrl || null }
        : {}),
      ...(body.privacyPolicyUrl !== undefined
        ? { privacyPolicyUrl: body.privacyPolicyUrl || null }
        : {}),
      ...(body.supportUrl !== undefined
        ? { supportUrl: body.supportUrl || null }
        : {}),
    });
  }

  @Post(':id/submit-review')
  @ApiOperation({
    summary: 'Soumettre une fiche SaaS complète à la revue de la plateforme',
  })
  submitForReview(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.submitCurrentAppForReview(ctx, id);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulter une application éditeur et ses versions',
  })
  get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partners.getCurrentApp(ctx, id);
  }
}
