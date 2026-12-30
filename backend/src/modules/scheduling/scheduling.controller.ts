import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { WorkspaceRole } from '@prisma/client';
import { Roles } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WorkspaceMemberGuard } from '../../common/guards/workspace-member.guard';
import { WorkspaceRoleGuard } from '../../common/guards/workspace-role.guard';
import {
  ApplySimulationDto,
  CreateDependencyDto,
  RecalculateScheduleDto,
  SimulateScheduleDto,
  UpdateSchedulingConfigDto,
  UpdateTaskDurationDto,
} from './dto/scheduling.dto';
import { SchedulingService } from './scheduling.service';

@Controller('workspaces/:workspaceId/scheduling')
@UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
export class SchedulingController {
  constructor(private readonly scheduling: SchedulingService) {}

  @Get('schedule')
  getSchedule(@Param('workspaceId') wid: string) {
    return this.scheduling.getSchedule(wid);
  }

  @Get('graph')
  getGraph(@Param('workspaceId') wid: string) {
    return this.scheduling.getGraph(wid);
  }

  @Get('critical-path')
  getCriticalPath(@Param('workspaceId') wid: string) {
    return this.scheduling.getCriticalPath(wid);
  }

  @Get('blocked')
  getBlocked(@Param('workspaceId') wid: string) {
    return this.scheduling.getBlockedTasks(wid);
  }

  @Get('risk')
  getRisk(@Param('workspaceId') wid: string) {
    return this.scheduling.getRiskAnalysis(wid);
  }

  @Get('dependencies')
  listDependencies(@Param('workspaceId') wid: string) {
    return this.scheduling.listDependencies(wid);
  }

  @Post('dependencies')
  createDependency(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: CreateDependencyDto,
  ) {
    return this.scheduling.createDependency(wid, uid, dto);
  }

  @Delete('dependencies/:dependencyId')
  removeDependency(
    @Param('workspaceId') wid: string,
    @Param('dependencyId') depId: string,
    @CurrentUser('sub') uid: string,
  ) {
    return this.scheduling.removeDependency(wid, depId, uid);
  }

  @Get('tasks/:taskId/dependencies')
  getTaskDependencies(
    @Param('workspaceId') wid: string,
    @Param('taskId') taskId: string,
  ) {
    return this.scheduling.getTaskNeighbors(wid, taskId);
  }

  @Patch('tasks/:taskId/duration')
  updateTaskDuration(
    @Param('workspaceId') wid: string,
    @Param('taskId') taskId: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: UpdateTaskDurationDto,
  ) {
    return this.scheduling.updateTaskDuration(
      wid,
      taskId,
      uid,
      dto.estimatedDuration,
      dto.version,
    );
  }

  @Patch('config')
  @Roles(WorkspaceRole.ADMIN)
  updateConfig(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: UpdateSchedulingConfigDto,
  ) {
    return this.scheduling.updateConfig(wid, uid, dto);
  }

  @Post('recalculate')
  recalculate(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: RecalculateScheduleDto,
  ) {
    return this.scheduling.recalculate(wid, uid, dto.expectedScheduleRevision);
  }

  @Post('simulate')
  simulate(
    @Param('workspaceId') wid: string,
    @Body() dto: SimulateScheduleDto,
  ) {
    return this.scheduling.simulate(wid, dto);
  }

  @Post('simulate/apply')
  applySimulation(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: ApplySimulationDto,
  ) {
    return this.scheduling.applySimulation(wid, uid, dto);
  }
}
