import { Controller, Delete, Get, Param, Patch, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}
  @Get() list(
    @CurrentUser('sub') uid: string,
    @Query('unread') unread?: string,
    @Query('page') page?: string,
  ) {
    return this.service.list(
      uid,
      unread === undefined ? undefined : unread === 'true',
      Math.max(1, Math.floor(Number(page) || 1)),
    );
  }
  @Get('unread-count') count(@CurrentUser('sub') uid: string) {
    return this.service.unreadCount(uid);
  }
  @Patch(':id/read') read(
    @CurrentUser('sub') uid: string,
    @Param('id') id: string,
  ) {
    return this.service.markRead(uid, id);
  }
  @Patch('read-all') readAll(@CurrentUser('sub') uid: string) {
    return this.service.markAllRead(uid);
  }
  @Delete(':id') remove(
    @CurrentUser('sub') uid: string,
    @Param('id') id: string,
  ) {
    return this.service.remove(uid, id);
  }
}
