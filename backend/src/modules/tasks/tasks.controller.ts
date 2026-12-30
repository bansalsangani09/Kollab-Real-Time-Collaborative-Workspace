import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WorkspaceMemberGuard } from '../../common/guards/workspace-member.guard';
import { RealtimeService } from '../../realtime/realtime.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { MoveTaskDto, ReorderTasksDto } from './dto/move-task.dto';
import { TaskQueryDto } from './dto/task-query.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TasksService } from './tasks.service';
@Controller('workspaces/:workspaceId/tasks')
@UseGuards(WorkspaceMemberGuard)
export class TasksController {
  constructor(
    private readonly service: TasksService,
    private readonly realtime: RealtimeService,
  ) {}
  @Post() async create(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: CreateTaskDto,
  ) {
    const task = await this.service.create(wid, uid, dto);
    this.realtime.emitWorkspace(wid, 'task:created', task);
    return task;
  }
  @Get('stats') stats(@Param('workspaceId') wid: string) {
    return this.service.stats(wid);
  }
  @Patch('reorder') async reorder(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: ReorderTasksDto,
  ) {
    const tasks = await this.service.reorder(wid, dto, uid);
    this.realtime.emitWorkspace(wid, 'tasks:reordered', tasks);
    return tasks;
  }
  @Get() list(@Param('workspaceId') wid: string, @Query() query: TaskQueryDto) {
    return this.service.list(wid, query);
  }
  @Get(':taskId') get(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
  ) {
    return this.service.get(wid, tid);
  }
  @Patch(':taskId') async update(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: UpdateTaskDto,
  ) {
    const task = await this.service.update(wid, tid, uid, dto);
    this.realtime.emitWorkspace(wid, 'task:updated', task);
    return task;
  }
  @Delete(':taskId') async remove(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @CurrentUser('sub') uid: string,
    @Query('version', new ParseIntPipe({ optional: true })) version?: number,
  ) {
    const result = await this.service.remove(wid, tid, uid, version);
    this.realtime.emitWorkspace(wid, 'task:deleted', {
      workspaceId: wid,
      taskId: tid,
    });
    return result;
  }
  @Patch(':taskId/assign') async assign(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @CurrentUser('sub') uid: string,
    @Body('assigneeId') assigneeId: string,
    @Body('version') version: number,
  ) {
    const task = await this.service.assign(wid, tid, uid, assigneeId, version);
    this.realtime.emitWorkspace(wid, 'task:assigned', task);
    return task;
  }
  @Patch(':taskId/unassign') async unassign(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @CurrentUser('sub') uid: string,
    @Body('version') version: number,
  ) {
    const task = await this.service.assign(wid, tid, uid, null, version);
    this.realtime.emitWorkspace(wid, 'task:assigned', task);
    return task;
  }
  @Patch(':taskId/move') async move(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: MoveTaskDto,
  ) {
    const task = await this.service.move(wid, tid, dto, uid);
    this.realtime.emitWorkspace(wid, 'task:moved', task);
    return task;
  }
}
@Controller('tasks')
export class MyTasksController {
  constructor(private readonly service: TasksService) {}
  @Get('my-tasks') myTasks(
    @CurrentUser('sub') uid: string,
    @Query() query: TaskQueryDto,
  ) {
    return this.service.myTasks(uid, query);
  }
}
