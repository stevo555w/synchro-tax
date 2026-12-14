import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { AppPartnersService } from './app-partners.service';

@ApiTags('me/app-partner/integrations')
@ApiCookieAuth('sessionCookie')
@Controller('me/app-partner/integrations')
export class AppPartnerIntegrationsController {
  constructor(private readonly partners: AppPartnersService) {}

  @Get()
  @ApiOperation({
    summary:
      'Lire les intégrations configurées pour les applications de l’éditeur connecté',
  })
  get(@CurrentContext() ctx: RequestContext) {
    return this.partners.currentIntegrations(ctx);
  }
}
