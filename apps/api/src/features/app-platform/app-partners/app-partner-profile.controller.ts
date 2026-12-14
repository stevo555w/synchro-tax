import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { AppPartnersService } from './app-partners.service';

const UpdateAppPartnerProfileSchema = z
  .object({
    companyName: z.string().trim().min(2).max(160).optional(),
    contactName: z.string().trim().min(2).max(160).optional(),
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
  })
  .strict()
  .refine(
    (body) => Object.keys(body).length > 0,
    'Au moins un champ doit être modifié.',
  );

@ApiTags('me/app-partner')
@ApiCookieAuth('sessionCookie')
@Controller('me/app-partner')
export class AppPartnerProfileController {
  constructor(private readonly partners: AppPartnersService) {}

  @Get()
  @ApiOperation({
    summary: 'Consulter le profil éditeur lié au compte courant',
  })
  get(@CurrentContext() ctx: RequestContext) {
    return this.partners.currentProfile(ctx);
  }

  @Patch()
  @ApiOperation({
    summary: 'Modifier les informations de base du profil éditeur',
  })
  update(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(UpdateAppPartnerProfileSchema))
    body: z.infer<typeof UpdateAppPartnerProfileSchema>,
  ) {
    return this.partners.updateCurrentProfile(ctx, {
      ...body,
      ...(body.websiteUrl !== undefined
        ? { websiteUrl: body.websiteUrl || null }
        : {}),
    });
  }
}
