import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { WorkspaceMemberGuard } from '../../common/guards/workspace-member.guard';
import { ActivityService } from './activity.service';
@Controller()
export class ActivityController {
  constructor(private readonly service: ActivityService) {}
  @Get('activity') personal(
    @CurrentUser('sub') uid: string,
    @Query('page') page?: string,
  ) {
    return this.service.listPersonal(
      uid,
      Math.max(1, Math.floor(Number(page) || 1)),
    );
  }
  @Get('workspaces/:workspaceId/activity')
  @UseGuards(WorkspaceMemberGuard)
  workspace(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') uid: string,
    @Query('page') page?: string,
  ) {
    return this.service.listWorkspace(
      wid,
      uid,
      Math.max(1, Math.floor(Number(page) || 1)),
    );
  }
}
