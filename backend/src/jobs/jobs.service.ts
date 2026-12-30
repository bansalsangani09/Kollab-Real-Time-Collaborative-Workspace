import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InvitationStatus, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { RealtimeService } from '../realtime/realtime.service';

@Injectable()
export class JobsService {
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async maintenance() {
    if (this.running) return;
    this.running = true;
    try {
      const now = new Date();
      const expired = await this.prisma.workspaceInvitation.findMany({
        where: { status: InvitationStatus.PENDING, expiresAt: { lte: now } },
        select: { id: true, workspaceId: true, invitedById: true, email: true },
      });
      for (const invitation of expired) {
        const expiredNow = await this.prisma.$transaction(async (tx) => {
          const marked = await tx.workspaceInvitation.updateMany({
            where: { id: invitation.id, status: InvitationStatus.PENDING },
            data: { status: InvitationStatus.EXPIRED },
          });
          if (!marked.count) return false;
          await this.notifications.create(
            {
              userId: invitation.invitedById,
              workspaceId: invitation.workspaceId,
              type: 'INVITATION_EXPIRED',
              title: 'Invitation expired',
              message: invitation.email,
              href: `/dashboard/workspaces/${invitation.workspaceId}/members`,
            },
            tx,
          );
          return true;
        });
        if (expiredNow) {
          this.notifications.changed(invitation.invitedById);
          this.realtime.emitWorkspace(
            invitation.workspaceId,
            'workspace:changed',
            { workspaceId: invitation.workspaceId },
          );
        }
      }
      await this.prisma.refreshToken.deleteMany({
        where: { expiresAt: { lte: now } },
      });

      const tasks = await this.prisma.task.findMany({
        where: {
          dueDate: { lte: new Date(now.getTime() + 86_400_000) },
          status: { not: TaskStatus.DONE },
          assigneeId: { not: null },
        },
        select: {
          id: true,
          workspaceId: true,
          title: true,
          dueDate: true,
          assigneeId: true,
        },
      });
      for (const task of tasks) {
        if (!task.assigneeId || !task.dueDate) continue;
        const overdue = task.dueDate <= now;
        const type = overdue ? 'TASK_OVERDUE' : 'TASK_DEADLINE';
        const dedupeKey = [
          type,
          task.id,
          task.assigneeId,
          task.dueDate.toISOString(),
        ].join(':');
        if (
          await this.prisma.notification.findUnique({
            where: { dedupeKey },
            select: { id: true },
          })
        )
          continue;
        const member = await this.prisma.workspaceMember.findUnique({
          where: {
            workspaceId_userId: {
              workspaceId: task.workspaceId,
              userId: task.assigneeId,
            },
          },
          select: { id: true },
        });
        if (!member) continue;
        await this.notifications.create({
          userId: task.assigneeId,
          workspaceId: task.workspaceId,
          type,
          dedupeKey,
          title: overdue ? 'Task overdue' : 'Task due within 24 hours',
          message: task.title,
          href: `/dashboard/workspaces/${task.workspaceId}/board?task=${task.id}`,
        });
      }
    } finally {
      this.running = false;
    }
  }
}
