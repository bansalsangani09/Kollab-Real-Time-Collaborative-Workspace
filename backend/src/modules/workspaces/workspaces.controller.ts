import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/auth.decorators';
import { WorkspaceMemberGuard } from '../../common/guards/workspace-member.guard';
import { WorkspaceRoleGuard } from '../../common/guards/workspace-role.guard';
import { WorkspaceRole } from '@prisma/client';
import {
  AcceptInvitationDto,
  CreateInvitationDto,
  CreateWorkspaceDto,
  ListWorkspaceDto,
  UpdateMemberRoleDto,
  UpdateWorkspaceDto,
} from './dto/workspace.dto';
import { WorkspacesService } from './workspaces.service';
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly service: WorkspacesService) {}
  @Post() create(
    @CurrentUser('sub') id: string,
    @Body() dto: CreateWorkspaceDto,
  ) {
    return this.service.create(id, dto);
  }
  @Get() list(@CurrentUser('sub') id: string, @Query() dto: ListWorkspaceDto) {
    return this.service.list(id, dto);
  }
  @Get(':workspaceId') @UseGuards(WorkspaceMemberGuard) get(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') id: string,
  ) {
    return this.service.get(wid, id);
  }
  @Patch(':workspaceId')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @Roles(WorkspaceRole.ADMIN)
  update(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') id: string,
    @Body() dto: UpdateWorkspaceDto,
  ) {
    return this.service.update(wid, id, dto);
  }
  @Delete(':workspaceId')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @Roles(WorkspaceRole.ADMIN)
  remove(@Param('workspaceId') wid: string, @CurrentUser('sub') id: string) {
    return this.service.remove(wid, id);
  }
  @Get(':workspaceId/members') @UseGuards(WorkspaceMemberGuard) members(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') id: string,
  ) {
    return this.service.members(wid, id);
  }
  @Patch(':workspaceId/members/:memberId/role')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @Roles(WorkspaceRole.ADMIN)
  role(
    @Param('workspaceId') wid: string,
    @Param('memberId') mid: string,
    @CurrentUser('sub') id: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.service.role(wid, mid, id, dto);
  }
  @Delete(':workspaceId/members/:memberId')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @Roles(WorkspaceRole.ADMIN)
  removeMember(
    @Param('workspaceId') wid: string,
    @Param('memberId') mid: string,
    @CurrentUser('sub') id: string,
  ) {
    return this.service.removeMember(wid, mid, id);
  }
  @Post(':workspaceId/leave') @UseGuards(WorkspaceMemberGuard) leave(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') id: string,
  ) {
    return this.service.leave(wid, id);
  }
  @Post(':workspaceId/invitations')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @Roles(WorkspaceRole.ADMIN)
  invite(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') id: string,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.service.invite(wid, id, dto);
  }
  @Get(':workspaceId/invitations') @UseGuards(WorkspaceMemberGuard) invitations(
    @Param('workspaceId') wid: string,
    @CurrentUser('sub') id: string,
  ) {
    return this.service.invitations(wid, id);
  }
  @Delete(':workspaceId/invitations/:invitationId')
  @UseGuards(WorkspaceMemberGuard, WorkspaceRoleGuard)
  @Roles(WorkspaceRole.ADMIN)
  revoke(
    @Param('workspaceId') wid: string,
    @Param('invitationId') iid: string,
    @CurrentUser('sub') id: string,
  ) {
    return this.service.revoke(wid, iid, id);
  }
}
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly service: WorkspacesService) {}
  @Post('accept') accept(
    @CurrentUser('sub') id: string,
    @Body() dto: AcceptInvitationDto,
  ) {
    return this.service.accept(id, dto);
  }
  @Post(':invitationId/accept') acceptForAccount(
    @CurrentUser('sub') id: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
  ) {
    return this.service.acceptForAccount(id, invitationId);
  }
}
