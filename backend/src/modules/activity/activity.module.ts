import { RealtimeModule } from '../../realtime/realtime.module';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { ActivityController } from './activity.controller';
import { ActivityService } from './activity.service';
@Module({
  imports: [PrismaModule, RealtimeModule],
  controllers: [ActivityController],
  providers: [ActivityService],
  exports: [ActivityService],
})
export class ActivityModule {}
