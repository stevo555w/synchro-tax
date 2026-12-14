import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { AppPartnersService } from './app-partners.service';

@ApiTags('me/app-partner/activity')
@ApiCookieAuth('sessionCookie')
@Controller('me/app-partner/activity')
export class AppPartnerActivityController {
  constructor(private readonly partners: AppPartnersService) {}

  @Get()
  @ApiOperation({
    summary:
      'Consulter les agrégats d’installations, abonnements et activité de l’éditeur connecté',
  })
  get(@CurrentContext() ctx: RequestContext) {
    return this.partners.currentActivity(ctx);
  }
}
