import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { Public } from '../../../common/decorators/public.decorator';
import { AppPartnersService } from './app-partners.service';

@ApiTags('app-platform/marketplace')
@Public()
@Controller('app-platform/marketplace/apps')
export class PublicAppMarketplaceController {
  constructor(private readonly partners: AppPartnersService) {}

  @Get()
  @ApiOperation({
    summary: 'Lister les applications SaaS partenaires approuvées et publiées',
  })
  list(@CurrentContext() ctx: RequestContext, @Query('limit') limit?: string) {
    const parsed = limit ? Number(limit) : 12;
    return this.partners.listPublicMarketplaceApps(
      ctx,
      Number.isInteger(parsed) ? Math.min(Math.max(parsed, 1), 100) : 12,
    );
  }
}
