import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../../realtime/realtime.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ActivityService } from '../activity/activity.service';
import {
  DependencyService,
  lockWorkspaceSchedule,
  mapTaskToSchedulable,
  runWithTxRetry,
} from './dependency.service';
import {
  computeWorkspaceSchedule,
  simulateScheduleChanges,
} from './algorithms/schedule-calculator';
import { normalizeUtcDay } from './algorithms/graph-builder';
import {
  ApplySimulationDto,
  CreateDependencyDto,
  SimulateScheduleDto,
  UpdateSchedulingConfigDto,
} from './dto/scheduling.dto';
import { ComputedScheduleResult } from './interfaces/scheduling.interfaces';

export interface WorkspaceSchedulePayload {
  workspaceId: string;
  scheduleRevision: number;
  schedule: ComputedScheduleResult;
}

@Injectable()
export class SchedulingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dependencies: DependencyService,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    private readonly activity: ActivityService,
  ) {}

  /**
   * Validates that a task transitioning into IN_PROGRESS, IN_REVIEW, or DONE
   * has all required predecessors completed (status === DONE).
   */
  async assertPredecessorsComplete(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    taskId: string,
    targetStatus: TaskStatus,
  ): Promise<void> {
    if (targetStatus === TaskStatus.TODO) return;

    const incomplete = await tx.taskDependency.findMany({
      where: {
        workspaceId,
        successorId: taskId,
        predecessor: { status: { not: TaskStatus.DONE } },
      },
      include: {
        predecessor: { select: { id: true, title: true, status: true } },
      },
    });

    if (incomplete.length > 0) {
      const titles = incomplete
        .map((d) => `"${d.predecessor.title}" (${d.predecessor.status})`)
        .join(', ');
      throw new BadRequestException({
        message: `Cannot move task to ${targetStatus.replace('_', ' ')} because required predecessor(s) are incomplete: ${titles}.`,
        blockingTaskIds: incomplete.map((d) => d.predecessor.id),
      });
    }
  }

  async getSchedule(workspaceId: string): Promise<WorkspaceSchedulePayload> {
    const [workspace, tasks, deps] = await Promise.all([
      this.prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: {
          id: true,
          projectStartDate: true,
          targetCompletionDate: true,
          scheduleRevision: true,
        },
      }),
      this.prisma.task.findMany({
        where: { workspaceId },
        include: { assignee: { select: { name: true } } },
      }),
      this.prisma.taskDependency.findMany({
        where: { workspaceId },
        select: { id: true, predecessorId: true, successorId: true },
      }),
    ]);
    if (!workspace) throw new NotFoundException('Workspace not found');

    const schedule = computeWorkspaceSchedule(
      tasks.map(mapTaskToSchedulable),
      deps,
      workspace.projectStartDate,
      workspace.targetCompletionDate,
    );

    return {
      workspaceId,
      scheduleRevision: workspace.scheduleRevision,
      schedule,
    };
  }

  async getGraph(workspaceId: string) {
    const [{ scheduleRevision, schedule }, deps] = await Promise.all([
      this.getSchedule(workspaceId),
      this.dependencies.list(workspaceId),
    ]);

    const criticalEdgeSet = new Set(
      schedule.criticalEdges.map((e) => `${e.predecessorId}::${e.successorId}`),
    );

    return {
      workspaceId,
      scheduleRevision,
      nodes: schedule.tasks,
      edges: deps.map((d) => ({
        id: d.id,
        predecessorId: d.predecessorId,
        successorId: d.successorId,
        isCritical: criticalEdgeSet.has(`${d.predecessorId}::${d.successorId}`),
      })),
      executionLevels: schedule.executionLevels,
      criticalTaskIds: schedule.criticalTaskIds,
      representativeCriticalPaths: schedule.representativeCriticalPaths,
    };
  }

  async getCriticalPath(workspaceId: string) {
    const { scheduleRevision, schedule } = await this.getSchedule(workspaceId);
    const taskMap = new Map(schedule.tasks.map((t) => [t.taskId, t]));
    return {
      workspaceId,
      scheduleRevision,
      projectStartDate: schedule.projectStartDate,
      targetCompletionDate: schedule.targetCompletionDate,
      estimatedCompletionDate: schedule.estimatedCompletionDate,
      projectDurationDays: schedule.projectDurationDays,
      projectDeadlineVarianceDays: schedule.projectDeadlineVarianceDays,
      criticalTaskIds: schedule.criticalTaskIds,
      criticalEdges: schedule.criticalEdges,
      representativePaths: schedule.representativeCriticalPaths.map((path) =>
        path.map((id) => taskMap.get(id)).filter(Boolean),
      ),
      criticalTasks: schedule.tasks.filter((t) => t.isCritical),
    };
  }

  async getBlockedTasks(workspaceId: string) {
    const { scheduleRevision, schedule } = await this.getSchedule(workspaceId);
    return {
      workspaceId,
      scheduleRevision,
      blockedTasks: schedule.tasks.filter((t) => t.blockingStatus.isBlocked),
      readyTasks: schedule.tasks.filter((t) => t.blockingStatus.isReady),
      deadlineRiskTasks: schedule.tasks.filter(
        (t) => t.blockingStatus.exceedsDeadline,
      ),
      conflictTasks: schedule.tasks.filter(
        (t) => t.blockingStatus.hasReopenedPredecessorConflict,
      ),
    };
  }

  async getRiskAnalysis(workspaceId: string) {
    const { scheduleRevision, schedule } = await this.getSchedule(workspaceId);
    return {
      workspaceId,
      scheduleRevision,
      ...schedule.riskSummary,
      assumptions: schedule.assumptions,
    };
  }

  async listDependencies(workspaceId: string) {
    return this.dependencies.list(workspaceId);
  }

  async getTaskNeighbors(workspaceId: string, taskId: string) {
    return this.dependencies.getTaskNeighbors(workspaceId, taskId);
  }

  async createDependency(
    workspaceId: string,
    userId: string,
    dto: CreateDependencyDto,
  ) {
    const { created, payload, notifyUsers } = await runWithTxRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const createdDep = await this.dependencies.createInTransaction(
            tx,
            workspaceId,
            dto.predecessorId,
            dto.successorId,
            userId,
            dto.expectedScheduleRevision,
          );

          await this.activity.record(
            {
              workspaceId,
              userId,
              action: 'Added task dependency',
              entityType: 'TASK_DEPENDENCY',
              entityId: createdDep.id,
              metadata: {
                predecessorId: createdDep.predecessorId,
                predecessorTitle: createdDep.predecessor.title,
                successorId: createdDep.successorId,
                successorTitle: createdDep.successor.title,
              },
            },
            tx,
          );

          const { payload: nextPayload, notifyUsers: recipients } =
            await this.persistScheduleInTx(tx, workspaceId, userId, true);

          return { created: createdDep, payload: nextPayload, notifyUsers: recipients };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );

    this.broadcastAfterCommit(workspaceId, userId, 'dependency:created', {
      workspaceId,
      scheduleRevision: payload.scheduleRevision,
      dependency: created,
    }, payload, notifyUsers);

    return { dependency: created, ...payload };
  }

  async removeDependency(
    workspaceId: string,
    dependencyId: string,
    userId: string,
  ) {
    const { removed, payload, notifyUsers } = await runWithTxRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          const removedDep = await this.dependencies.removeInTransaction(
            tx,
            workspaceId,
            dependencyId,
          );

          await this.activity.record(
            {
              workspaceId,
              userId,
              action: 'Removed task dependency',
              entityType: 'TASK_DEPENDENCY',
              entityId: removedDep.id,
              metadata: {
                predecessorId: removedDep.predecessorId,
                predecessorTitle: removedDep.predecessor.title,
                successorId: removedDep.successorId,
                successorTitle: removedDep.successor.title,
              },
            },
            tx,
          );

          const { payload: nextPayload, notifyUsers: recipients } =
            await this.persistScheduleInTx(tx, workspaceId, userId, true);

          return { removed: removedDep, payload: nextPayload, notifyUsers: recipients };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );

    this.broadcastAfterCommit(workspaceId, userId, 'dependency:deleted', {
      workspaceId,
      scheduleRevision: payload.scheduleRevision,
      dependencyId: removed.id,
    }, payload, notifyUsers);

    return { success: true, ...payload };
  }

  async updateTaskDuration(
    workspaceId: string,
    taskId: string,
    userId: string,
    estimatedDuration: number,
    version?: number,
  ) {
    const { updatedTask, payload, notifyUsers } = await runWithTxRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          await lockWorkspaceSchedule(tx, workspaceId);

          const task = await tx.task.findFirst({
            where: { id: taskId, workspaceId },
          });
          if (!task) throw new NotFoundException('Task not found');
          if (version !== undefined && task.version !== version) {
            throw new ConflictException(
              `Stale task version ${version}. Please refresh.`,
            );
          }

          const updated = await tx.task.update({
            where: { id: taskId },
            data: {
              estimatedDuration: Math.max(1, Math.trunc(estimatedDuration)),
              version: { increment: 1 },
            },
            select: { id: true, title: true, estimatedDuration: true, version: true },
          });

          await this.activity.record(
            {
              workspaceId,
              userId,
              action: 'Updated task duration',
              entityType: 'TASK',
              entityId: taskId,
              metadata: {
                title: updated.title,
                previousDuration: task.estimatedDuration,
                estimatedDuration: updated.estimatedDuration,
              },
            },
            tx,
          );

          const { payload: nextPayload, notifyUsers: recipients } =
            await this.persistScheduleInTx(tx, workspaceId, userId, true);

          return { updatedTask: updated, payload: nextPayload, notifyUsers: recipients };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );

    this.broadcastAfterCommit(workspaceId, userId, 'schedule:recalculated', payload, payload, notifyUsers);
    return { task: updatedTask, ...payload };
  }

  async updateConfig(
    workspaceId: string,
    userId: string,
    dto: UpdateSchedulingConfigDto,
  ) {
    const { config, payload, notifyUsers } = await runWithTxRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          await lockWorkspaceSchedule(tx, workspaceId);

          const workspace = await tx.workspace.findUnique({
            where: { id: workspaceId },
            select: {
              id: true,
              projectStartDate: true,
              targetCompletionDate: true,
              scheduleRevision: true,
            },
          });
          if (!workspace) throw new NotFoundException('Workspace not found');

          if (
            dto.expectedScheduleRevision !== undefined &&
            workspace.scheduleRevision !== dto.expectedScheduleRevision
          ) {
            throw new ConflictException(
              `Schedule revision mismatch (expected ${dto.expectedScheduleRevision}, current ${workspace.scheduleRevision}).`,
            );
          }

          const updated = await tx.workspace.update({
            where: { id: workspaceId },
            data: {
              ...(dto.projectStartDate !== undefined
                ? {
                    projectStartDate: dto.projectStartDate
                      ? normalizeUtcDay(new Date(dto.projectStartDate))
                      : null,
                  }
                : {}),
              ...(dto.targetCompletionDate !== undefined
                ? {
                    targetCompletionDate: dto.targetCompletionDate
                      ? normalizeUtcDay(new Date(dto.targetCompletionDate))
                      : null,
                  }
                : {}),
            },
            select: {
              id: true,
              projectStartDate: true,
              targetCompletionDate: true,
              scheduleRevision: true,
            },
          });

          await this.activity.record(
            {
              workspaceId,
              userId,
              action: 'Updated scheduling configuration',
              entityType: 'WORKSPACE',
              entityId: workspaceId,
              metadata: {
                projectStartDate: updated.projectStartDate?.toISOString() ?? null,
                targetCompletionDate:
                  updated.targetCompletionDate?.toISOString() ?? null,
              },
            },
            tx,
          );

          const { payload: nextPayload, notifyUsers: recipients } =
            await this.persistScheduleInTx(tx, workspaceId, userId, true);

          return { config: updated, payload: nextPayload, notifyUsers: recipients };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );

    this.broadcastAfterCommit(
      workspaceId,
      userId,
      'schedule:configuration-updated',
      {
        workspaceId,
        projectStartDate: config.projectStartDate?.toISOString() ?? null,
        targetCompletionDate: config.targetCompletionDate?.toISOString() ?? null,
        scheduleRevision: payload.scheduleRevision,
      },
      payload,
      notifyUsers,
    );

    return payload;
  }

  async recalculate(
    workspaceId: string,
    userId: string,
    expectedScheduleRevision?: number,
    reason = 'Manual schedule recalculation',
  ) {
    const { payload, notifyUsers } = await runWithTxRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          await lockWorkspaceSchedule(tx, workspaceId);

          if (expectedScheduleRevision !== undefined) {
            const ws = await tx.workspace.findUnique({
              where: { id: workspaceId },
              select: { scheduleRevision: true },
            });
            if (!ws) throw new NotFoundException('Workspace not found');
            if (ws.scheduleRevision !== expectedScheduleRevision) {
              throw new ConflictException(
                `Schedule revision mismatch (expected ${expectedScheduleRevision}, current ${ws.scheduleRevision}).`,
              );
            }
          }

          await this.activity.record(
            {
              workspaceId,
              userId,
              action: reason,
              entityType: 'WORKSPACE',
              entityId: workspaceId,
              metadata: {},
            },
            tx,
          );

          return this.persistScheduleInTx(tx, workspaceId, userId, true);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );

    this.broadcastAfterCommit(
      workspaceId,
      userId,
      'schedule:recalculated',
      payload,
      payload,
      notifyUsers,
    );
    return payload;
  }

  /**
   * Called by TasksService after a task create/update/move/delete commit.
   * Recomputes the workspace CPM schedule and broadcasts real-time updates.
   */
  async recalculateAndBroadcast(workspaceId: string, userId: string) {
    try {
      const { payload, notifyUsers } = await runWithTxRetry(() =>
        this.prisma.$transaction(
          async (tx) => {
            await lockWorkspaceSchedule(tx, workspaceId);
            return this.persistScheduleInTx(tx, workspaceId, userId, true);
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        ),
      );
      this.broadcastAfterCommit(
        workspaceId,
        userId,
        'schedule:recalculated',
        payload,
        payload,
        notifyUsers,
      );
      return payload;
    } catch {
      // Do not break existing task mutations if scheduling recalculation fails
      return null;
    }
  }

  async simulate(workspaceId: string, dto: SimulateScheduleDto) {
    const [workspace, tasks, deps] = await Promise.all([
      this.prisma.workspace.findUnique({
        where: { id: workspaceId },
        select: {
          projectStartDate: true,
          targetCompletionDate: true,
          scheduleRevision: true,
        },
      }),
      this.prisma.task.findMany({
        where: { workspaceId },
        include: { assignee: { select: { name: true } } },
      }),
      this.prisma.taskDependency.findMany({
        where: { workspaceId },
        select: { id: true, predecessorId: true, successorId: true },
      }),
    ]);
    if (!workspace) throw new NotFoundException('Workspace not found');

    const result = simulateScheduleChanges(
      tasks.map(mapTaskToSchedulable),
      deps,
      workspace.projectStartDate,
      workspace.targetCompletionDate,
      {
        durationOverrides: dto.durationOverrides,
        delayDays: dto.delayDays,
        addDependencies: dto.addDependencies,
        removeDependencies: dto.removeDependencies,
        projectStartDate: dto.projectStartDate,
      },
    );

    return {
      workspaceId,
      scheduleRevision: workspace.scheduleRevision,
      ...result,
    };
  }

  async applySimulation(
    workspaceId: string,
    userId: string,
    dto: ApplySimulationDto,
  ) {
    const { payload, notifyUsers } = await runWithTxRetry(() =>
      this.prisma.$transaction(
        async (tx) => {
          await lockWorkspaceSchedule(tx, workspaceId);

          const workspace = await tx.workspace.findUnique({
            where: { id: workspaceId },
            select: { id: true, scheduleRevision: true },
          });
          if (!workspace) throw new NotFoundException('Workspace not found');

          if (workspace.scheduleRevision !== dto.expectedScheduleRevision) {
            throw new ConflictException(
              `Schedule revision mismatch (expected ${dto.expectedScheduleRevision}, current ${workspace.scheduleRevision}). Refresh before applying simulation.`,
            );
          }

          // 1. Update project start date if provided
          if (dto.projectStartDate !== undefined) {
            await tx.workspace.update({
              where: { id: workspaceId },
              data: {
                projectStartDate: dto.projectStartDate
                  ? normalizeUtcDay(new Date(dto.projectStartDate))
                  : null,
              },
            });
          }

          // 2. Apply duration overrides & delays
          const touchedTaskIds = new Set([
            ...Object.keys(dto.durationOverrides ?? {}),
            ...Object.keys(dto.delayDays ?? {}),
          ]);
          for (const taskId of touchedTaskIds) {
            const task = await tx.task.findFirst({
              where: { id: taskId, workspaceId },
              select: { id: true, estimatedDuration: true },
            });
            if (!task) continue;
            const override = dto.durationOverrides?.[taskId];
            const delay = dto.delayDays?.[taskId] ?? 0;
            const base =
              override !== undefined
                ? Math.max(1, Math.trunc(override))
                : task.estimatedDuration;
            const nextDuration = Math.max(1, base + Math.max(0, Math.trunc(delay)));
            if (nextDuration !== task.estimatedDuration) {
              await tx.task.update({
                where: { id: taskId },
                data: {
                  estimatedDuration: nextDuration,
                  version: { increment: 1 },
                },
              });
            }
          }

          // 3. Remove hypothetical dependencies
          for (const edge of dto.removeDependencies ?? []) {
            await tx.taskDependency.deleteMany({
              where: {
                workspaceId,
                predecessorId: edge.predecessorId,
                successorId: edge.successorId,
              },
            });
          }

          // 4. Add hypothetical dependencies (validating cycles inside tx)
          for (const edge of dto.addDependencies ?? []) {
            await this.dependencies.createInTransaction(
              tx,
              workspaceId,
              edge.predecessorId,
              edge.successorId,
              userId,
            );
          }

          await this.activity.record(
            {
              workspaceId,
              userId,
              action: 'Applied schedule simulation',
              entityType: 'WORKSPACE',
              entityId: workspaceId,
              metadata: {
                durationOverridesCount: touchedTaskIds.size,
                addedDependenciesCount: dto.addDependencies?.length ?? 0,
                removedDependenciesCount: dto.removeDependencies?.length ?? 0,
              },
            },
            tx,
          );

          return this.persistScheduleInTx(tx, workspaceId, userId, true);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );

    this.broadcastAfterCommit(
      workspaceId,
      userId,
      'schedule:recalculated',
      payload,
      payload,
      notifyUsers,
    );
    return payload;
  }

  /**
   * Computes CPM inside the transaction, writes ONLY changed planned dates
   * (minimizing DB writes & incrementing Task.version only when changed),
   * increments workspace.scheduleRevision, and emits deduplicated notifications.
   */
  private async persistScheduleInTx(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    actorId: string,
    bumpRevision: boolean,
  ): Promise<{ payload: WorkspaceSchedulePayload; notifyUsers: string[] }> {
    const [workspace, tasks, deps] = await Promise.all([
      tx.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: {
          id: true,
          projectStartDate: true,
          targetCompletionDate: true,
          scheduleRevision: true,
        },
      }),
      tx.task.findMany({
        where: { workspaceId },
        include: { assignee: { select: { name: true } } },
      }),
      tx.taskDependency.findMany({
        where: { workspaceId },
        select: { id: true, predecessorId: true, successorId: true },
      }),
    ]);

    const schedule = computeWorkspaceSchedule(
      tasks.map(mapTaskToSchedulable),
      deps,
      workspace.projectStartDate,
      workspace.targetCompletionDate,
    );

    const taskById = new Map(tasks.map((t) => [t.id, t]));
    const notifyUsers = new Set<string>();

    for (const computed of schedule.tasks) {
      const existing = taskById.get(computed.taskId);
      if (!existing) continue;

      const nextStart = new Date(computed.forecastStartDate);
      const nextEnd = new Date(computed.forecastEndDate);

      const startChanged =
        existing.plannedStartDate?.getTime() !== nextStart.getTime();
      const endChanged =
        existing.plannedEndDate?.getTime() !== nextEnd.getTime();

      if (startChanged || endChanged) {
        await tx.task.update({
          where: { id: existing.id },
          data: {
            plannedStartDate: nextStart,
            plannedEndDate: nextEnd,
            version: { increment: 1 },
          },
        });
        computed.plannedStartDate = nextStart.toISOString();
        computed.plannedEndDate = nextEnd.toISOString();
        computed.version = existing.version + 1;
      }

      // Deduplicated notifications for assignees
      if (existing.assigneeId && existing.assigneeId !== actorId) {
        if (computed.blockingStatus.isBlocked) {
          const created = await this.safeCreateNotification(tx, {
            userId: existing.assigneeId,
            workspaceId,
            type: 'TASK_BLOCKED',
            title: 'Task blocked by dependencies',
            message: `${existing.title} is waiting for ${computed.blockingStatus.blockingPredecessors.length} predecessor(s).`,
            href: `/dashboard/workspaces/${workspaceId}/planner`,
            dedupeKey: `blocked:${workspaceId}:${existing.id}:${computed.blockingStatus.blockingPredecessors.map((b) => b.taskId).sort().join(',')}`,
          });
          if (created) notifyUsers.add(existing.assigneeId);
        } else if (computed.blockingStatus.isReady && computed.predecessorIds.length > 0) {
          const created = await this.safeCreateNotification(tx, {
            userId: existing.assigneeId,
            workspaceId,
            type: 'TASK_READY',
            title: 'Task ready to start',
            message: `All predecessors for "${existing.title}" are complete.`,
            href: `/dashboard/workspaces/${workspaceId}/board?task=${existing.id}`,
            dedupeKey: `ready:${workspaceId}:${existing.id}:${workspace.scheduleRevision}`,
          });
          if (created) notifyUsers.add(existing.assigneeId);
        }

        if (computed.isCritical && computed.blockingStatus.exceedsDeadline) {
          const created = await this.safeCreateNotification(tx, {
            userId: existing.assigneeId,
            workspaceId,
            type: 'CRITICAL_DEADLINE_RISK',
            title: 'Critical task deadline at risk',
            message: `"${existing.title}" is on the critical path and forecast to exceed its deadline.`,
            href: `/dashboard/workspaces/${workspaceId}/planner`,
            dedupeKey: `crit-risk:${workspaceId}:${existing.id}:${computed.forecastEndDate.slice(0, 10)}`,
          });
          if (created) notifyUsers.add(existing.assigneeId);
        }
      }
    }

    const updatedWs = bumpRevision
      ? await tx.workspace.update({
          where: { id: workspaceId },
          data: { scheduleRevision: { increment: 1 } },
          select: { scheduleRevision: true },
        })
      : { scheduleRevision: workspace.scheduleRevision };

    return {
      payload: {
        workspaceId,
        scheduleRevision: updatedWs.scheduleRevision,
        schedule,
      },
      notifyUsers: [...notifyUsers],
    };
  }

  private async safeCreateNotification(
    tx: Prisma.TransactionClient,
    data: Prisma.NotificationUncheckedCreateInput,
  ): Promise<boolean> {
    if (!data.dedupeKey) {
      await tx.notification.create({ data });
      return true;
    }
    const existing = await tx.notification.findUnique({
      where: { dedupeKey: data.dedupeKey },
      select: { id: true },
    });
    if (existing) return false;
    await tx.notification.create({ data });
    return true;
  }

  private broadcastAfterCommit(
    workspaceId: string,
    actorId: string,
    primaryEvent: string,
    primaryPayload: unknown,
    schedulePayload: WorkspaceSchedulePayload,
    notifyUsers: string[],
  ) {
    this.realtime.emitWorkspace(workspaceId, primaryEvent, primaryPayload);
    if (primaryEvent !== 'schedule:recalculated') {
      this.realtime.emitWorkspace(
        workspaceId,
        'schedule:recalculated',
        schedulePayload,
      );
    }
    this.realtime.emitWorkspace(workspaceId, 'task:risk-updated', {
      workspaceId,
      scheduleRevision: schedulePayload.scheduleRevision,
      riskSummary: schedulePayload.schedule.riskSummary,
    });
    this.activity.publish(workspaceId, actorId);
    for (const userId of notifyUsers) {
      this.notifications.changed(userId);
    }
  }
}
