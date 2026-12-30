import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WorkspaceMemberGuard } from '../../common/guards/workspace-member.guard';
import { RealtimeService } from '../../realtime/realtime.service';
import { CreateCommentDto, UpdateCommentDto } from './dto/comment.dto';
import { CommentsService } from './comments.service';
@Controller('workspaces/:workspaceId/tasks/:taskId/comments')
@UseGuards(WorkspaceMemberGuard)
export class CommentsController {
  constructor(
    private readonly service: CommentsService,
    private readonly realtime: RealtimeService,
  ) {}
  @Get() list(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @CurrentUser('sub') uid: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.list(
      wid,
      tid,
      uid,
      Math.max(1, Math.floor(Number(page) || 1)),
      Math.max(1, Math.min(100, Math.floor(Number(limit) || 30))),
    );
  }
  @Post() async create(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: CreateCommentDto,
  ) {
    const comment = await this.service.create(wid, tid, uid, dto);
    this.realtime.emitWorkspace(wid, 'comment:created', {
      ...comment,
      workspaceId: wid,
    });
    return comment;
  }
  @Patch(':commentId') async update(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @Param('commentId') cid: string,
    @CurrentUser('sub') uid: string,
    @Body() dto: UpdateCommentDto,
  ) {
    const comment = await this.service.update(wid, tid, cid, uid, dto);
    this.realtime.emitWorkspace(wid, 'comment:updated', {
      ...comment,
      workspaceId: wid,
    });
    return comment;
  }
  @Delete(':commentId') async remove(
    @Param('workspaceId') wid: string,
    @Param('taskId') tid: string,
    @Param('commentId') cid: string,
    @CurrentUser('sub') uid: string,
  ) {
    const result = await this.service.remove(wid, tid, cid, uid);
    this.realtime.emitWorkspace(wid, 'comment:deleted', {
      workspaceId: wid,
      taskId: tid,
      commentId: cid,
    });
    return result;
  }
}
