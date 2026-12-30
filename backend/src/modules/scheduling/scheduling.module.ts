import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { RealtimeModule } from '../../realtime/realtime.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ActivityModule } from '../activity/activity.module';
import { DependencyService } from './dependency.service';
import { SchedulingService } from './scheduling.service';
import { SchedulingController } from './scheduling.controller';

@Module({
  imports: [PrismaModule, RealtimeModule, NotificationsModule, ActivityModule],
  controllers: [SchedulingController],
  providers: [DependencyService, SchedulingService],
  exports: [SchedulingService, DependencyService],
})
export class SchedulingModule {}
