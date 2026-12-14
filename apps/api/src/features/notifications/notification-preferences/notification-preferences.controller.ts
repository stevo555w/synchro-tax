import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { NotificationPreferencesService } from './notification-preferences.service';

@ApiTags('me/notification-preferences')
@ApiCookieAuth('sessionCookie')
@Controller('me/notification-preferences')
export class NotificationPreferencesController {
  constructor(private readonly service: NotificationPreferencesService) {}

  @Get()
  @ApiOperation({
    summary: 'List notification preferences for the authenticated user',
  })
  list(
    @CurrentContext() context: RequestContext,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(context, Number(limit) || 200);
  }

  @Patch(':eventType/:channel')
  @ApiOperation({
    summary: 'Set a notification channel preference for the authenticated user',
  })
  setEnabled(
    @CurrentContext() context: RequestContext,
    @Param('eventType') eventType: string,
    @Param('channel') channel: string,
    @Body() body: { isEnabled?: unknown },
  ) {
    if (
      !/^[a-z0-9_.]{1,100}$/.test(eventType) ||
      !['in_app', 'email', 'sms', 'push'].includes(channel) ||
      typeof body?.isEnabled !== 'boolean'
    ) {
      throw new BadRequestException();
    }
    return this.service.setEnabled(
      context,
      eventType,
      channel as 'in_app' | 'email' | 'sms' | 'push',
      body.isEnabled,
    );
  }
}
