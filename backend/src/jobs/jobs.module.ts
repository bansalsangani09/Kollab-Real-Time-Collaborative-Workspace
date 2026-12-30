import { RealtimeModule } from '../realtime/realtime.module';
import { NotificationsModule } from '../modules/notifications/notifications.module';
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '../prisma/prisma.module';
import { JobsService } from './jobs.service';
@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    NotificationsModule,
    RealtimeModule,
  ],
  providers: [JobsService],
})
export class JobsModule {}
