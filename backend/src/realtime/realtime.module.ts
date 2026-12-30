import { JwtModule } from '@nestjs/jwt';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { WorkspaceGateway } from './workspace.gateway';
import { RealtimeService } from './realtime.service';
@Module({
  imports: [PrismaModule, JwtModule.register({})],
  providers: [WorkspaceGateway, RealtimeService],
  exports: [RealtimeService],
})
export class RealtimeModule {}
