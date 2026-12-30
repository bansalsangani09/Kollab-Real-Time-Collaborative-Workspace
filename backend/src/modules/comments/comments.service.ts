import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateCommentDto, UpdateCommentDto } from './dto/comment.dto';

const author = { select: { id: true, name: true, avatarUrl: true } } as const;

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(
    workspaceId: string,
    taskId: string,
    userId: string,
    page = 1,
    limit = 30,
  ) {
    await this.member(workspaceId, userId);
    const where = { taskId, task: { workspaceId } };
    const [items, total] = await Promise.all([
      this.prisma.comment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { author },
      }),
      this.prisma.comment.count({ where }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async create(
    workspaceId: string,
    taskId: string,
    userId: string,
    dto: CreateCommentDto,
  ) {
    await this.member(workspaceId, userId);
    const task = await this.task(workspaceId, taskId);
    const mentionIds = await this.mentions(workspaceId, dto);
    const { comment, recipients } = await this.prisma.$transaction(
      async (tx) => {
        const created = await tx.comment.create({
          data: {
            taskId,
            authorId: userId,
            content: dto.content.trim(),
            mentionIds,
          },
          include: { author },
        });
        await this.activity.record(
          {
            workspaceId,
            userId,
            action: 'Commented on task',
            entityType: 'COMMENT',
            entityId: created.id,
            metadata: { taskId, title: task.title },
          },
          tx,
        );
        const recipients = await this.notify(
          tx,
          workspaceId,
          userId,
          task,
          mentionIds,
          true,
        );
        return { comment: created, recipients };
      },
    );
    this.activity.publish(workspaceId, userId);
    recipients.forEach((id) => this.notifications.changed(id));
    return comment;
  }

  async update(
    workspaceId: string,
    taskId: string,
    commentId: string,
    userId: string,
    dto: UpdateCommentDto,
  ) {
    await this.member(workspaceId, userId);
    const original = await this.comment(workspaceId, taskId, commentId);
    if (original.authorId !== userId)
      throw new ForbiddenException('Only the comment author can edit');
    const mentionIds = dto.mentionIds
      ? await this.mentions(workspaceId, dto)
      : original.mentionIds;
    const { comment, recipients } = await this.prisma.$transaction(
      async (tx) => {
        const updated = await tx.comment.update({
          where: { id: commentId },
          data: { content: dto.content.trim(), mentionIds },
          include: { author },
        });
        await this.activity.record(
          {
            workspaceId,
            userId,
            action: 'Edited comment',
            entityType: 'COMMENT',
            entityId: commentId,
            metadata: { taskId, title: original.task.title },
          },
          tx,
        );
        const recipients = await this.notify(
          tx,
          workspaceId,
          userId,
          original.task,
          mentionIds.filter((id) => !original.mentionIds.includes(id)),
          false,
        );
        return { comment: updated, recipients };
      },
    );
    this.activity.publish(workspaceId, userId);
    recipients.forEach((id) => this.notifications.changed(id));
    return comment;
  }

  async remove(
    workspaceId: string,
    taskId: string,
    commentId: string,
    userId: string,
  ) {
    const comment = await this.comment(workspaceId, taskId, commentId);
    const membership = await this.member(workspaceId, userId);
    if (comment.authorId !== userId && membership.role !== 'ADMIN')
      throw new ForbiddenException('Only the author or an ADMIN can delete');
    await this.prisma.$transaction(async (tx) => {
      await tx.comment.delete({ where: { id: commentId } });
      await this.activity.record(
        {
          workspaceId,
          userId,
          action: 'Deleted comment',
          entityType: 'COMMENT',
          entityId: commentId,
          metadata: { taskId, title: comment.task.title },
        },
        tx,
      );
    });
    this.activity.publish(workspaceId, userId);
    return { success: true };
  }

  private async notify(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
    task: {
      id: string;
      title: string;
      assigneeId: string | null;
      createdById: string;
    },
    mentions: string[],
    created: boolean,
  ) {
    const targets = [
      ...new Set([
        ...mentions,
        ...(created ? [task.assigneeId, task.createdById] : []),
      ]),
    ].filter((id): id is string => Boolean(id) && id !== userId);
    if (!targets.length) return [];
    const members = await tx.workspaceMember.findMany({
      where: { workspaceId, userId: { in: targets } },
      select: { userId: true },
    });
    await Promise.all(
      members.map(({ userId: recipient }) => {
        const mentioned = mentions.includes(recipient);
        return this.notifications.create(
          {
            userId: recipient,
            workspaceId,
            type: mentioned ? 'MENTION' : 'TASK_COMMENT',
            title: mentioned ? 'You were mentioned' : 'New task comment',
            message: task.title,
            href: `/dashboard/workspaces/${workspaceId}/board?task=${task.id}`,
          },
          tx,
        );
      }),
    );
    return members.map((member) => member.userId);
  }

  private async mentions(workspaceId: string, dto: CreateCommentDto) {
    const members = await this.prisma.workspaceMember.findMany({
      where: { workspaceId, userId: { in: dto.mentionIds ?? [] } },
      select: { user: { select: { id: true, name: true } } },
    });
    return members
      .filter(({ user }) => dto.content.includes(`@${user.name}`))
      .map(({ user }) => user.id);
  }

  private async member(workspaceId: string, userId: string) {
    const member = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!member) throw new ForbiddenException('Workspace membership required');
    return member;
  }

  private async task(workspaceId: string, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
    });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  private async comment(
    workspaceId: string,
    taskId: string,
    commentId: string,
  ) {
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, taskId, task: { workspaceId } },
      include: { task: true },
    });
    if (!comment) throw new NotFoundException('Comment not found');
    return comment;
  }
}
