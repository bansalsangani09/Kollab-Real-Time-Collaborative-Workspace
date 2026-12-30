import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  TaskPriority,
  TaskStatus,
  WorkspaceRole,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../../realtime/realtime.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { MoveTaskDto, ReorderTasksDto } from './dto/move-task.dto';
import { TaskQueryDto } from './dto/task-query.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { ActivityService } from '../activity/activity.service';
import { SchedulingService } from '../scheduling/scheduling.service';
const taskSelect = {
  id: true,
  workspaceId: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  position: true,
  assigneeId: true,
  createdById: true,
  dueDate: true,
  estimatedDuration: true,
  plannedStartDate: true,
  plannedEndDate: true,
  actualStartDate: true,
  actualEndDate: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  assignee: { select: { id: true, name: true, avatarUrl: true } },
  createdBy: { select: { id: true, name: true, avatarUrl: true } },
} as const;
@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly activity: ActivityService,
    private readonly scheduling: SchedulingService,
  ) {}
  async create(workspaceId: string, userId: string, dto: CreateTaskDto) {
    const status = dto.status ?? TaskStatus.TODO;
    const position =
      dto.position ?? (await this.nextPosition(workspaceId, status));
    const { task, recipient } = await this.prisma.$transaction(async (tx) => {
      if (dto.assigneeId)
        await this.assertAssignee(workspaceId, dto.assigneeId, tx);
      const created = await tx.task.create({
        data: {
          workspaceId,
          createdById: userId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          status,
          priority: dto.priority ?? TaskPriority.MEDIUM,
          assigneeId: dto.assigneeId,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          estimatedDuration: dto.estimatedDuration ?? 1,
          position,
        },
        select: taskSelect,
      });
      await this.record(created, userId, 'Created task', tx);
      const recipient = await this.notifyAssignment(created, userId, tx);
      return { task: created, recipient };
    });
    this.activity.publish(workspaceId, userId);
    if (recipient) this.notifications.changed(recipient);
    void this.scheduling.recalculateAndBroadcast(workspaceId, userId);
    return task;
  }
  async list(workspaceId: string, query: TaskQueryDto) {
    const page = query.page ?? 1,
      limit = query.limit ?? 20;
    const now = new Date();
    const where: Prisma.TaskWhereInput = {
      workspaceId,
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
      ...(query.creatorId ? { createdById: query.creatorId } : {}),
      ...(query.unassigned ? { assigneeId: null } : {}),
      ...(query.overdue
        ? { dueDate: { lt: now }, status: { not: TaskStatus.DONE } }
        : {}),
      ...(query.dueFrom || query.dueTo
        ? {
            dueDate: {
              ...(query.dueFrom ? { gte: new Date(query.dueFrom) } : {}),
              ...(query.dueTo ? { lte: new Date(query.dueTo) } : {}),
            },
          }
        : {}),
    };
    const allowedSort = [
      'position',
      'createdAt',
      'updatedAt',
      'dueDate',
      'title',
      'priority',
      'status',
    ];
    const sort = allowedSort.includes(query.sort ?? '')
      ? query.sort!
      : 'position';
    const order = query.order === 'desc' ? 'desc' : 'asc';
    const [items, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { [sort]: order },
        select: taskSelect,
      }),
      this.prisma.task.count({ where }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
  async get(workspaceId: string, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      select: taskSelect,
    });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }
  async update(
    workspaceId: string,
    taskId: string,
    userId: string,
    dto: UpdateTaskDto,
  ) {
    const { task, recipient } = await this.prisma.$transaction(async (tx) => {
      const previous = await this.findTask(workspaceId, taskId, tx);
      if (dto.status && dto.status !== previous.status) {
        await this.scheduling.assertPredecessorsComplete(
          tx,
          workspaceId,
          taskId,
          dto.status,
        );
      }
      if (dto.assigneeId)
        await this.assertAssignee(workspaceId, dto.assigneeId, tx);
      const now = new Date();
      const data: Prisma.TaskUpdateManyMutationInput = {
        ...(dto.title !== undefined && { title: dto.title.trim() }),
        ...(dto.description !== undefined && {
          description: dto.description?.trim() || null,
        }),
        ...(dto.status &&
          dto.status !== previous.status && {
            status: dto.status,
            position: await this.nextPosition(workspaceId, dto.status, tx),
            ...(dto.status === TaskStatus.IN_PROGRESS &&
              !previous.actualStartDate && { actualStartDate: now }),
            ...(dto.status === TaskStatus.DONE && { actualEndDate: now }),
          }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.assigneeId !== undefined && { assigneeId: dto.assigneeId }),
        ...(dto.dueDate !== undefined && {
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        }),
        ...(dto.estimatedDuration !== undefined && {
          estimatedDuration: Math.max(1, Math.trunc(dto.estimatedDuration)),
        }),
        version: { increment: 1 },
      };
      const result = await tx.task.updateMany({
        where: { id: taskId, workspaceId, version: dto.version },
        data,
      });
      if (!result.count)
        await this.assertTaskOrConflict(workspaceId, taskId, dto.version, tx);
      const task = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: taskSelect,
      });
      await this.record(task, userId, 'Updated task', tx);
      const recipient =
        previous.assigneeId !== task.assigneeId
          ? await this.notifyAssignment(task, userId, tx)
          : undefined;
      return { task, recipient };
    });
    this.activity.publish(workspaceId, userId);
    if (recipient) this.notifications.changed(recipient);
    if (
      dto.status !== undefined ||
      dto.estimatedDuration !== undefined ||
      dto.dueDate !== undefined
    ) {
      void this.scheduling.recalculateAndBroadcast(workspaceId, userId);
    }
    return task;
  }
  async remove(
    workspaceId: string,
    taskId: string,
    userId: string,
    version?: number,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const task = await this.findTask(workspaceId, taskId, tx);
      const membership = await tx.workspaceMember.findUniqueOrThrow({
        where: { workspaceId_userId: { workspaceId, userId } },
      });
      if (
        membership.role !== WorkspaceRole.ADMIN &&
        task.createdById !== userId
      )
        throw new ForbiddenException(
          'Only the task creator or an ADMIN can delete this task',
        );
      const result = await tx.task.deleteMany({
        where: {
          id: taskId,
          workspaceId,
          ...(version !== undefined ? { version } : {}),
        },
      });
      if (!result.count && version !== undefined)
        throw new ConflictException(
          'Task has changed; refresh before deleting',
        );
      await this.record(task, userId, 'Deleted task', tx);
    });
    this.activity.publish(workspaceId, userId);
    void this.scheduling.recalculateAndBroadcast(workspaceId, userId);
    return { success: true };
  }
  async assign(
    workspaceId: string,
    taskId: string,
    userId: string,
    assigneeId: string | null,
    version: number,
  ) {
    const { task, recipient } = await this.prisma.$transaction(async (tx) => {
      const previous = await this.findTask(workspaceId, taskId, tx);
      if (assigneeId) await this.assertAssignee(workspaceId, assigneeId, tx);
      const result = await tx.task.updateMany({
        where: { id: taskId, workspaceId, version },
        data: { assigneeId, version: { increment: 1 } },
      });
      if (!result.count)
        await this.assertTaskOrConflict(workspaceId, taskId, version, tx);
      const task = await tx.task.findUniqueOrThrow({
        where: { id: taskId },
        select: taskSelect,
      });
      if (userId)
        await this.record(
          task,
          userId,
          assigneeId ? 'Assigned task' : 'Unassigned task',
          tx,
        );
      const recipient =
        previous.assigneeId !== task.assigneeId
          ? await this.notifyAssignment(task, userId, tx)
          : undefined;
      return { task, recipient };
    });
    if (userId) this.activity.publish(workspaceId, userId);
    if (recipient) this.notifications.changed(recipient);
    return task;
  }
  async move(
    workspaceId: string,
    taskId: string,
    dto: MoveTaskDto,
    userId?: string,
  ) {
    const moved = await this.prisma
      .$transaction(
        async (tx) => {
          const task = await tx.task.findFirst({
            where: { id: taskId, workspaceId },
          });
          if (!task) throw new NotFoundException('Task not found');
          if (task.version !== dto.version)
            throw new ConflictException(
              'Task has changed; refresh before moving',
            );
          if (task.status !== dto.status) {
            await this.scheduling.assertPredecessorsComplete(
              tx,
              workspaceId,
              taskId,
              dto.status,
            );
          }
          const now = new Date();
          const target = await tx.task.findMany({
            where: { workspaceId, status: dto.status, id: { not: taskId } },
            orderBy: [{ position: 'asc' }, { id: 'asc' }],
            select: { id: true, position: true },
          });
          target.splice(
            Math.min(target.length, Math.floor(dto.position / 1000)),
            0,
            task,
          );
          for (const [index, item] of target.entries()) {
            const position = index * 1000;
            if (item.id === taskId || item.position !== position)
              await tx.task.update({
                where: { id: item.id },
                data: {
                  position,
                  status: dto.status,
                  ...(item.id === taskId &&
                    dto.status === TaskStatus.IN_PROGRESS &&
                    !task.actualStartDate && { actualStartDate: now }),
                  ...(item.id === taskId &&
                    dto.status === TaskStatus.DONE && { actualEndDate: now }),
                  version: { increment: 1 },
                },
              });
          }
          if (task.status !== dto.status)
            await this.normalizeColumn(tx, workspaceId, task.status);
          const updated = await tx.task.findUniqueOrThrow({
            where: { id: taskId },
            select: taskSelect,
          });
          if (userId) await this.record(updated, userId, 'Moved task', tx);
          return updated;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      )
      .catch((error: unknown) => this.writeConflict(error));
    if (userId) this.activity.publish(workspaceId, userId);
    if (userId) void this.scheduling.recalculateAndBroadcast(workspaceId, userId);
    return moved;
  }
  async reorder(workspaceId: string, dto: ReorderTasksDto, userId?: string) {
    const reordered = await this.prisma
      .$transaction(
        async (tx) => {
          const ids = dto.items.map((x) => x.id);
          const tasks = await tx.task.findMany({
            where: { workspaceId, id: { in: ids } },
          });
          if (tasks.length !== ids.length || new Set(ids).size !== ids.length)
            throw new NotFoundException(
              'One or more tasks were not found in this workspace',
            );
          for (const item of dto.items) {
            const task = tasks.find((x) => x.id === item.id)!;
            if (task.version !== item.version)
              throw new ConflictException(
                'One or more tasks have changed; refresh before reordering',
              );
          }
          for (const item of dto.items)
            await tx.task.update({
              where: { id: item.id },
              data: { position: item.position, version: { increment: 1 } },
            });
          const updated = await tx.task.findMany({
            where: { workspaceId, id: { in: ids } },
            select: taskSelect,
          });
          if (userId)
            await Promise.all(
              updated.map((task) =>
                this.record(task, userId, 'Reordered task', tx),
              ),
            );
          return updated;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      )
      .catch((error: unknown) => this.writeConflict(error));
    if (userId) this.activity.publish(workspaceId, userId);
    return reordered;
  }
  async stats(workspaceId: string) {
    const [
      total,
      completed,
      pending,
      inProgress,
      inReview,
      overdue,
      unassigned,
      byPriority,
      byStatus,
      members,
      assignments,
    ] = await Promise.all([
      this.prisma.task.count({ where: { workspaceId } }),
      this.prisma.task.count({
        where: { workspaceId, status: TaskStatus.DONE },
      }),
      this.prisma.task.count({
        where: { workspaceId, status: TaskStatus.TODO },
      }),
      this.prisma.task.count({
        where: { workspaceId, status: TaskStatus.IN_PROGRESS },
      }),
      this.prisma.task.count({
        where: { workspaceId, status: TaskStatus.IN_REVIEW },
      }),
      this.prisma.task.count({
        where: {
          workspaceId,
          dueDate: { lt: new Date() },
          status: { not: TaskStatus.DONE },
        },
      }),
      this.prisma.task.count({ where: { workspaceId, assigneeId: null } }),
      this.prisma.task.groupBy({
        by: ['priority'],
        where: { workspaceId },
        _count: { _all: true },
      }),
      this.prisma.task.groupBy({
        by: ['status'],
        where: { workspaceId },
        _count: { _all: true },
      }),
      this.prisma.workspaceMember.findMany({
        where: { workspaceId },
        orderBy: { user: { name: 'asc' } },
        select: { user: { select: { id: true, name: true } } },
      }),
      this.prisma.task.groupBy({
        by: ['assigneeId', 'status'],
        where: { workspaceId, assigneeId: { not: null } },
        _count: { _all: true },
      }),
    ]);
    const workload = members.map(({ user }) => {
      const rows = assignments.filter((row) => row.assigneeId === user.id);
      const done =
        rows.find((row) => row.status === TaskStatus.DONE)?._count._all ?? 0;
      return {
        id: user.id,
        name: user.name,
        completed: done,
        open: rows.reduce((sum, row) => sum + row._count._all, 0) - done,
      };
    });
    return {
      workload,
      total,
      completed,
      pending,
      inProgress,
      inReview,
      overdue,
      unassigned,
      completionPercentage: total ? Math.round((completed / total) * 100) : 0,
      byPriority,
      byStatus,
    };
  }
  async myTasks(userId: string, query: TaskQueryDto) {
    return this.listForUser(userId, query);
  }
  private async listForUser(userId: string, query: TaskQueryDto) {
    const page = query.page ?? 1,
      limit = query.limit ?? 20;
    const where: Prisma.TaskWhereInput = {
      assigneeId: userId,
      workspace: { members: { some: { userId } } },
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.task.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        select: taskSelect,
      }),
      this.prisma.task.count({ where }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }
  private writeConflict(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      throw new ConflictException(
        'The board changed concurrently. Review the latest task before reapplying.',
      );
    }
    throw error;
  }
  private record(
    task: { id: string; workspaceId: string; title: string },
    userId: string,
    action: string,
    tx: Prisma.TransactionClient,
  ) {
    return this.activity.record(
      {
        workspaceId: task.workspaceId,
        userId,
        action,
        entityType: 'TASK',
        entityId: task.id,
        metadata: { title: task.title },
      },
      tx,
    );
  }
  private async notifyAssignment(
    task: {
      id: string;
      workspaceId: string;
      title: string;
      assigneeId: string | null;
    },
    actorId: string,
    tx: Prisma.TransactionClient,
  ) {
    if (!task.assigneeId || task.assigneeId === actorId) return;
    await this.notifications.create(
      {
        userId: task.assigneeId,
        workspaceId: task.workspaceId,
        type: 'TASK_ASSIGNED',
        title: 'Task assigned',
        message: task.title,
        href: `/dashboard/workspaces/${task.workspaceId}/board?task=${task.id}`,
      },
      tx,
    );
    return task.assigneeId;
  }
  private async findTask(
    workspaceId: string,
    taskId: string,
    client: Prisma.TransactionClient,
  ) {
    const task = await client.task.findFirst({
      where: { id: taskId, workspaceId },
    });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }
  private async assertTaskOrConflict(
    workspaceId: string,
    taskId: string,
    version: number,
    client: Prisma.TransactionClient,
  ): Promise<never> {
    const task = await client.task.findFirst({
      where: { id: taskId, workspaceId },
      select: { id: true },
    });
    if (!task) throw new NotFoundException('Task not found');
    throw new ConflictException(`Stale task version ${version}`);
  }
  private async assertAssignee(
    workspaceId: string,
    userId: string,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    const member = await client.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!member)
      throw new ForbiddenException(
        'Assignee must be a member of this workspace',
      );
  }
  private async nextPosition(
    workspaceId: string,
    status: TaskStatus,
    client: Prisma.TransactionClient = this.prisma,
  ) {
    const last = await client.task.findFirst({
      where: { workspaceId, status },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return (last?.position ?? -1000) + 1000;
  }
  private async normalizeColumn(
    client: Prisma.TransactionClient,
    workspaceId: string,
    status: TaskStatus,
  ) {
    const tasks = await client.task.findMany({
      where: { workspaceId, status },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, position: true },
    });
    for (const [index, task] of tasks.entries())
      if (task.position !== index * 1000)
        await client.task.update({
          where: { id: task.id },
          data: { position: index * 1000, version: { increment: 1 } },
        });
  }
}
