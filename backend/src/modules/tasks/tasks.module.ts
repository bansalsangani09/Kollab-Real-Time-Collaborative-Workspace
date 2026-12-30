import { ActivityModule } from '../activity/activity.module';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { RealtimeModule } from '../../realtime/realtime.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { SchedulingModule } from '../scheduling/scheduling.module';
import { MyTasksController, TasksController } from './tasks.controller';
import { TasksService } from './tasks.service';
@Module({
  imports: [PrismaModule, ActivityModule, RealtimeModule, NotificationsModule, SchedulingModule],
  controllers: [TasksController, MyTasksController],
  providers: [TasksService],
  exports: [TasksService],
})
export class TasksModule {}
