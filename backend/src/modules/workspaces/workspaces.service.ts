import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InvitationStatus, Prisma, WorkspaceRole } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AcceptInvitationDto,
  CreateInvitationDto,
  CreateWorkspaceDto,
  ListWorkspaceDto,
  UpdateMemberRoleDto,
  UpdateWorkspaceDto,
} from './dto/workspace.dto';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeService } from '../../realtime/realtime.service';

const memberSelect = {
  id: true,
  role: true,
  joinedAt: true,
  user: { select: { id: true, name: true, email: true, avatarUrl: true } },
} as const;
@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
  ) {}
  async create(userId: string, dto: CreateWorkspaceDto) {
    const result = await this.prisma.$transaction(async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
          createdById: userId,
        },
      });
      await tx.workspaceMember.create({
        data: { workspaceId: workspace.id, userId, role: WorkspaceRole.ADMIN },
      });
      await this.activity.record(
        {
          workspaceId: workspace.id,
          userId,
          action: 'Created workspace',
          entityType: 'WORKSPACE',
          entityId: workspace.id,
          metadata: { title: workspace.name },
        },
        tx,
      );
      return this.getSummary(workspace.id, userId, tx);
    });
    this.activity.publish(result.id, userId);
    this.realtime.emitUser(userId, 'workspace:changed', {
      workspaceId: result.id,
    });
    return result;
  }
  async list(userId: string, dto: ListWorkspaceDto) {
    const page = dto.page ?? 1,
      limit = dto.limit ?? 20;
    const where: Prisma.WorkspaceWhereInput = {
      members: { some: { userId } },
      ...(dto.search
        ? { name: { contains: dto.search.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.workspace.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true },
      }),
      this.prisma.workspace.count({ where }),
    ]);
    return {
      items: await Promise.all(items.map((x) => this.getSummary(x.id, userId))),
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    };
  }
  async get(workspaceId: string, userId: string) {
    await this.requireMember(workspaceId, userId);
    return this.getSummary(workspaceId, userId);
  }
  async update(workspaceId: string, userId: string, dto: UpdateWorkspaceDto) {
    await this.requireRole(workspaceId, userId, WorkspaceRole.ADMIN);
    const workspace = await this.prisma.workspace.update({
      where: { id: workspaceId },
      data: {
        ...(dto.name !== undefined && { name: dto.name.trim() }),
        ...(dto.description !== undefined && {
          description: dto.description.trim() || null,
        }),
      },
    });
    await this.activity.record({
      workspaceId,
      userId,
      action: 'Updated workspace',
      entityType: 'WORKSPACE',
      entityId: workspaceId,
      metadata: { title: workspace.name },
    });
    this.realtime.emitWorkspace(workspaceId, 'workspace:changed', {
      workspaceId,
    });
    return workspace;
  }
  async remove(workspaceId: string, userId: string) {
    await this.requireRole(workspaceId, userId, WorkspaceRole.ADMIN);
    const members = await this.prisma.$transaction(async (tx) => {
      const members = await tx.workspaceMember.findMany({
        where: { workspaceId },
        select: { userId: true },
      });
      const deleted = await tx.workspace.delete({ where: { id: workspaceId } });
      await this.activity.record(
        {
          userId,
          action: 'Deleted workspace',
          entityType: 'WORKSPACE',
          entityId: workspaceId,
          metadata: { title: deleted.name },
        },
        tx,
      );
      return members;
    });
    this.realtime.removeWorkspace(
      workspaceId,
      members.map((member) => member.userId),
    );
    this.activity.publish(null, userId);
    return { success: true };
  }
  async members(workspaceId: string, userId: string) {
    await this.requireMember(workspaceId, userId);
    return this.prisma.workspaceMember.findMany({
      where: { workspaceId },
      orderBy: { joinedAt: 'asc' },
      select: memberSelect,
    });
  }
  async role(
    workspaceId: string,
    memberId: string,
    userId: string,
    dto: UpdateMemberRoleDto,
  ) {
    await this.requireRole(workspaceId, userId, WorkspaceRole.ADMIN);
    const member = await this.prisma.$transaction(
      async (tx) => {
        const target = await tx.workspaceMember.findUnique({
          where: { id: memberId },
        });
        if (!target || target.workspaceId !== workspaceId)
          throw new NotFoundException('Member not found');
        if (
          target.role === WorkspaceRole.ADMIN &&
          dto.role === WorkspaceRole.MEMBER
        )
          await this.assertAdminCount(tx, workspaceId);
        return tx.workspaceMember.update({
          where: { id: memberId },
          data: { role: dto.role },
          select: memberSelect,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    this.memberChanged(workspaceId, member.user.id, 'member:updated');
    await this.activity.record({
      workspaceId,
      userId,
      action: 'Changed member role',
      entityType: 'MEMBER',
      entityId: memberId,
      metadata: { title: member.user.name, role: member.role },
    });
    if (member.user.id !== userId)
      await this.notifications.create({
        userId: member.user.id,
        workspaceId,
        type: 'MEMBER_ROLE',
        title: 'Workspace role changed',
        message: `Your role is now ${member.role}.`,
        href: `/dashboard/workspaces/${workspaceId}/members`,
      });
    return member;
  }
  async removeMember(workspaceId: string, memberId: string, userId: string) {
    await this.requireRole(workspaceId, userId, WorkspaceRole.ADMIN);
    const target = await this.prisma.$transaction(
      async (tx) => {
        const target = await tx.workspaceMember.findUnique({
          where: { id: memberId },
        });
        if (!target || target.workspaceId !== workspaceId)
          throw new NotFoundException('Member not found');
        if (target.role === WorkspaceRole.ADMIN)
          await this.assertAdminCount(tx, workspaceId);
        await tx.workspaceMember.delete({ where: { id: memberId } });
        await this.clearAssignments(tx, workspaceId, target.userId);
        return target;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    this.realtime.removeUserFromWorkspace(target.userId, workspaceId);
    await this.activity.record({
      workspaceId,
      userId,
      action: 'Removed member',
      entityType: 'MEMBER',
      entityId: memberId,
    });
    if (target.userId !== userId)
      await this.notifications.create({
        userId: target.userId,
        workspaceId,
        type: 'MEMBER_REMOVED',
        title: 'Workspace access removed',
        message: 'An administrator removed your membership.',
      });
    return { success: true };
  }
  async leave(workspaceId: string, userId: string) {
    const memberId = await this.prisma.$transaction(
      async (tx) => {
        const target = await tx.workspaceMember.findUnique({
          where: { workspaceId_userId: { workspaceId, userId } },
        });
        if (!target) throw new NotFoundException('Membership not found');
        if (target.role === WorkspaceRole.ADMIN)
          await this.assertAdminCount(tx, workspaceId);
        await tx.workspaceMember.delete({ where: { id: target.id } });
        await this.clearAssignments(tx, workspaceId, userId);
        return target.id;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    this.realtime.removeUserFromWorkspace(userId, workspaceId);
    await this.activity.record({
      workspaceId,
      userId,
      action: 'Left workspace',
      entityType: 'MEMBER',
      entityId: memberId,
    });
    return { success: true };
  }
  async invite(workspaceId: string, userId: string, dto: CreateInvitationDto) {
    await this.requireRole(workspaceId, userId, WorkspaceRole.ADMIN);
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.workspaceMember.findFirst({
      where: { workspaceId, user: { email } },
    });
    if (existing) throw new ConflictException('User is already a member');
    const pending = await this.prisma.workspaceInvitation.findFirst({
      where: {
        workspaceId,
        email,
        status: InvitationStatus.PENDING,
        expiresAt: { gt: new Date() },
      },
    });
    if (pending)
      throw new ConflictException('An active invitation already exists');
    const raw = randomBytes(32).toString('hex');
    const invitation = await this.prisma.workspaceInvitation.create({
      data: {
        workspaceId,
        email,
        invitedById: userId,
        tokenHash: this.hash(raw),
        expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
      },
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
    });
    const workspace = await this.prisma.workspace.findUniqueOrThrow({
      where: { id: workspaceId },
    });
    const recipient = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (recipient)
      await this.notifications.create({
        userId: recipient.id,
        workspaceId,
        type: 'WORKSPACE_INVITATION',
        title: 'Workspace invitation',
        message: workspace.name,
        href: `/invite/account-${invitation.id}`,
      });
    await this.activity.record({
      workspaceId,
      userId,
      action: 'Invited member',
      entityType: 'INVITATION',
      entityId: invitation.id,
    });
    this.realtime.emitWorkspace(workspaceId, 'workspace:changed', {
      workspaceId,
    });
    return { ...invitation, token: raw };
  }
  async invitations(workspaceId: string, userId: string) {
    await this.requireMember(workspaceId, userId);
    return this.prisma.workspaceInvitation.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  }
  async revoke(workspaceId: string, invitationId: string, userId: string) {
    await this.requireRole(workspaceId, userId, WorkspaceRole.ADMIN);
    const invitation = await this.prisma.workspaceInvitation.findFirst({
      where: { id: invitationId, workspaceId },
      select: { email: true },
    });
    const result = await this.prisma.workspaceInvitation.updateMany({
      where: {
        id: invitationId,
        workspaceId,
        status: InvitationStatus.PENDING,
      },
      data: { status: InvitationStatus.REVOKED },
    });
    if (!result.count) throw new NotFoundException('Invitation not found');
    await this.activity.record({
      workspaceId,
      userId,
      action: 'Revoked invitation',
      entityType: 'INVITATION',
      entityId: invitationId,
    });
    if (invitation) {
      const recipient = await this.prisma.user.findUnique({
        where: { email: invitation.email },
        select: { id: true },
      });
      if (recipient)
        await this.notifications.create({
          userId: recipient.id,
          workspaceId,
          type: 'INVITATION_REVOKED',
          title: 'Workspace invitation revoked',
          message: 'The invitation is no longer available.',
        });
    }
    this.realtime.emitWorkspace(workspaceId, 'workspace:changed', {
      workspaceId,
    });
    return { success: true };
  }
  accept(userId: string, dto: AcceptInvitationDto) {
    return this.acceptInvitation(userId, { tokenHash: this.hash(dto.token) });
  }
  acceptForAccount(userId: string, invitationId: string) {
    return this.acceptInvitation(userId, { id: invitationId });
  }
  private async acceptInvitation(
    userId: string,
    where: Prisma.WorkspaceInvitationWhereUniqueInput,
  ) {
    const invitation = await this.prisma.$transaction(
      async (tx) => {
        const invitation = await tx.workspaceInvitation.findUnique({ where });
        if (!invitation) throw new NotFoundException('Invitation not found');
        if (
          invitation.status !== InvitationStatus.PENDING ||
          invitation.expiresAt <= new Date()
        )
          throw new ConflictException('Invitation is no longer valid');
        const user = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: { email: true },
        });
        if (user.email.toLowerCase() !== invitation.email.toLowerCase())
          throw new ForbiddenException(
            'Invitation email does not match your account',
          );
        await tx.workspaceMember.create({
          data: {
            workspaceId: invitation.workspaceId,
            userId,
            role: WorkspaceRole.MEMBER,
          },
        });
        await tx.workspaceInvitation.update({
          where: { id: invitation.id },
          data: { status: InvitationStatus.ACCEPTED },
        });
        await this.activity.record(
          {
            workspaceId: invitation.workspaceId,
            userId,
            action: 'Joined workspace',
            entityType: 'MEMBER',
            entityId: userId,
          },
          tx,
        );
        return invitation;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    const { workspaceId } = invitation;
    this.memberChanged(workspaceId, userId, 'member:joined');
    this.activity.publish(workspaceId, userId);
    await this.notifications.create({
      userId: invitation.invitedById,
      workspaceId,
      type: 'INVITATION_ACCEPTED',
      title: 'Invitation accepted',
      message: `${invitation.email} joined your workspace.`,
      href: `/dashboard/workspaces/${workspaceId}/members`,
    });
    return { success: true, workspaceId };
  }
  private memberChanged(workspaceId: string, userId: string, event: string) {
    this.realtime.emitWorkspace(workspaceId, event, { workspaceId, userId });
    this.realtime.emitUser(userId, 'workspace:changed', { workspaceId });
  }
  private clearAssignments(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
  ) {
    return tx.task.updateMany({
      where: { workspaceId, assigneeId: userId },
      data: { assigneeId: null, version: { increment: 1 } },
    });
  }
  private async getSummary(
    workspaceId: string,
    userId: string,
    client: PrismaService | Prisma.TransactionClient = this.prisma,
  ) {
    const workspace = await client.workspace.findUnique({
      where: { id: workspaceId },
      select: {
        id: true,
        name: true,
        description: true,
        createdById: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { members: true } },
        members: { where: { userId }, select: { role: true } },
        tasks: { select: { status: true } },
      },
    });
    if (!workspace || !workspace.members[0])
      throw new NotFoundException('Workspace not found');
    const stats = workspace.tasks.reduce(
      (a, task) => ({ ...a, [task.status]: (a[task.status] ?? 0) + 1 }),
      {} as Record<string, number>,
    );
    const { members, tasks, ...rest } = workspace;
    return {
      ...rest,
      memberCount: workspace._count.members,
      currentUserRole: members[0].role,
      taskStats: stats,
    };
  }
  private async requireMember(workspaceId: string, userId: string) {
    const membership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!membership)
      throw new ForbiddenException('Workspace membership required');
    return membership;
  }
  private async requireRole(
    workspaceId: string,
    userId: string,
    role: WorkspaceRole,
  ) {
    const membership = await this.requireMember(workspaceId, userId);
    if (membership.role !== role)
      throw new ForbiddenException('Insufficient workspace permissions');
    return membership;
  }
  private async assertAdminCount(
    tx: Prisma.TransactionClient,
    workspaceId: string,
  ) {
    const count = await tx.workspaceMember.count({
      where: { workspaceId, role: WorkspaceRole.ADMIN },
    });
    if (count <= 1)
      throw new ConflictException(
        'The last ADMIN cannot be removed or demoted',
      );
  }
  private hash(value: string) {
    return createHash('sha256').update(value).digest('hex');
  }
}
