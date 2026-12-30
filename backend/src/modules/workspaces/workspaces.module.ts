import { RealtimeModule } from '../../realtime/realtime.module';
import { ActivityModule } from '../activity/activity.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SearchController } from './search.controller';
import { Module } from '@nestjs/common';
import {
  WorkspacesController,
  InvitationsController,
} from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';
import { PrismaModule } from '../../prisma/prisma.module';
@Module({
  imports: [PrismaModule, NotificationsModule, ActivityModule, RealtimeModule],
  controllers: [SearchController, WorkspacesController, InvitationsController],
  providers: [WorkspacesService],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
