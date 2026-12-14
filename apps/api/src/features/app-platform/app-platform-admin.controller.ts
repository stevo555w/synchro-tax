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
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CurrentContext,
  type RequestContext,
} from '../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AppPlatformAdminService } from './app-platform-admin.service';

const ListingDecisionSchema = z
  .object({ decision: z.enum(['approve', 'return_to_draft']) })
  .strict();

@ApiTags('platform/app-platform')
@ApiCookieAuth('sessionCookie')
@Controller('platform/app-platform')
@UseGuards(PlatformRoleGuard)
@RequirePermission('platform.review_apps')
export class AppPlatformAdminController {
  constructor(private readonly appPlatform: AppPlatformAdminService) {}

  @Get('app-listings')
  @ApiOperation({
    summary: 'Lister les fiches d’applications de la plateforme',
  })
  listListings(
    @CurrentContext() ctx: RequestContext,
    @Query('limit') limit?: string,
  ) {
    const parsed = limit ? Number(limit) : 100;
    return this.appPlatform.listListings(
      ctx,
      Number.isInteger(parsed) ? parsed : 100,
    );
  }

  @Get('app-listings/:id')
  @ApiOperation({
    summary: 'Consulter une fiche et ses versions et identifiants non secrets',
  })
  getListing(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appPlatform.getListing(ctx, id);
  }

  @Post('app-listings/:id/review')
  @ApiOperation({
    summary:
      'Approuver et publier une fiche en revue ou la renvoyer au brouillon',
  })
  review(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ListingDecisionSchema))
    body: z.infer<typeof ListingDecisionSchema>,
  ) {
    return this.appPlatform.decide(ctx, id, body.decision);
  }

  @Post('app-listings/:id/suspend')
  @ApiOperation({
    summary: 'Suspendre une fiche publique actuellement publiée',
  })
  suspend(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appPlatform.suspend(ctx, id);
  }

  @Get('app-versions')
  @ApiOperation({
    summary: 'Lister les versions enregistrées des applications',
  })
  listVersions(
    @CurrentContext() ctx: RequestContext,
    @Query('limit') limit?: string,
  ) {
    const parsed = limit ? Number(limit) : 200;
    return this.appPlatform.listVersions(
      ctx,
      Number.isInteger(parsed) ? parsed : 200,
    );
  }

  @Get('app-versions/:id')
  @ApiOperation({ summary: 'Consulter les détails d’une version' })
  getVersion(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appPlatform.getVersion(ctx, id);
  }

  @Get('app-credentials')
  @ApiOperation({ summary: 'Lister les identifiants OAuth sans leurs secrets' })
  listCredentials(
    @CurrentContext() ctx: RequestContext,
    @Query('limit') limit?: string,
  ) {
    const parsed = limit ? Number(limit) : 100;
    return this.appPlatform.listCredentials(
      ctx,
      Number.isInteger(parsed) ? parsed : 100,
    );
  }

  @Get('app-credentials/:id')
  @ApiOperation({
    summary:
      'Consulter les métadonnées d’un identifiant sans relire son secret',
  })
  getCredential(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.appPlatform.getCredential(ctx, id);
  }
}
