import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { NotificationsService } from './notifications.service';

@ApiTags('me/notifications')
@ApiCookieAuth('sessionCookie')
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List notifications for the authenticated user' })
  list(
    @CurrentContext() context: RequestContext,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(context, Number(limit) || 50);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get one notification belonging to the authenticated user',
  })
  get(
    @CurrentContext() context: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.findById(context, id);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark one owned notification as read' })
  markRead(
    @CurrentContext() context: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.markRead(context, id);
  }
}
