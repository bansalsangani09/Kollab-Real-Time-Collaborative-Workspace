import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { buildTaskGraph } from './algorithms/graph-builder';
import { wouldCreateCycle } from './algorithms/cycle-detection';
import { SchedulableTask } from './interfaces/scheduling.interfaces';

const MAX_TX_RETRIES = 3;

export async function runWithTxRetry<T>(
  operation: () => Promise<T>,
  retries = MAX_TX_RETRIES,
): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (error) {
      const isSerializationConflict =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2034' || error.code === 'P2028');
      if (isSerializationConflict && attempt < retries) {
        attempt++;
        continue;
      }
      if (isSerializationConflict) {
        throw new ConflictException(
          'Schedule changed concurrently. Please refresh and retry.',
        );
      }
      throw error;
    }
  }
}

/**
 * Acquires a PostgreSQL transaction-scoped advisory lock per workspace so
 * concurrent dependency mutations cannot race to introduce a circular dependency.
 */
export async function lockWorkspaceSchedule(
  tx: Prisma.TransactionClient,
  workspaceId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`;
}

export function mapTaskToSchedulable(task: {
  id: string;
  title: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  estimatedDuration: number;
  dueDate: Date | null;
  plannedStartDate: Date | null;
  plannedEndDate: Date | null;
  actualStartDate: Date | null;
  actualEndDate: Date | null;
  assigneeId: string | null;
  assignee?: { name: string } | null;
  version: number;
}): SchedulableTask {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    estimatedDuration: task.estimatedDuration,
    dueDate: task.dueDate,
    plannedStartDate: task.plannedStartDate,
    plannedEndDate: task.plannedEndDate,
    actualStartDate: task.actualStartDate,
    actualEndDate: task.actualEndDate,
    assigneeId: task.assigneeId,
    assigneeName: task.assignee?.name ?? null,
    version: task.version,
  };
}

@Injectable()
export class DependencyService {
  constructor(private readonly prisma: PrismaService) {}

  async list(workspaceId: string) {
    return this.prisma.taskDependency.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'asc' },
      include: {
        predecessor: { select: { id: true, title: true, status: true } },
        successor: { select: { id: true, title: true, status: true } },
        createdBy: { select: { id: true, name: true } },
      },
    });
  }

  async getTaskNeighbors(workspaceId: string, taskId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, workspaceId },
      select: { id: true, title: true },
    });
    if (!task) throw new NotFoundException('Task not found in this workspace');

    const [predecessors, successors] = await Promise.all([
      this.prisma.taskDependency.findMany({
        where: { workspaceId, successorId: taskId },
        include: {
          predecessor: {
            select: {
              id: true,
              title: true,
              status: true,
              priority: true,
              estimatedDuration: true,
              dueDate: true,
            },
          },
        },
      }),
      this.prisma.taskDependency.findMany({
        where: { workspaceId, predecessorId: taskId },
        include: {
          successor: {
            select: {
              id: true,
              title: true,
              status: true,
              priority: true,
              estimatedDuration: true,
              dueDate: true,
            },
          },
        },
      }),
    ]);

    return {
      taskId,
      predecessors: predecessors.map((d) => ({
        dependencyId: d.id,
        ...d.predecessor,
      })),
      successors: successors.map((d) => ({
        dependencyId: d.id,
        ...d.successor,
      })),
    };
  }

  async createInTransaction(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    predecessorId: string,
    successorId: string,
    userId: string,
    expectedScheduleRevision?: number,
  ) {
    if (predecessorId === successorId) {
      throw new BadRequestException('A task cannot depend on itself.');
    }

    await lockWorkspaceSchedule(tx, workspaceId);

    const workspace = await tx.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, scheduleRevision: true },
    });
    if (!workspace) throw new NotFoundException('Workspace not found');

    if (
      expectedScheduleRevision !== undefined &&
      workspace.scheduleRevision !== expectedScheduleRevision
    ) {
      throw new ConflictException(
        `Schedule revision mismatch (expected ${expectedScheduleRevision}, current ${workspace.scheduleRevision}). Please refresh.`,
      );
    }

    const [tasks, deps] = await Promise.all([
      tx.task.findMany({
        where: { workspaceId },
        include: { assignee: { select: { name: true } } },
      }),
      tx.taskDependency.findMany({
        where: { workspaceId },
        select: { id: true, predecessorId: true, successorId: true },
      }),
    ]);

    const predTask = tasks.find((t) => t.id === predecessorId);
    const succTask = tasks.find((t) => t.id === successorId);
    if (!predTask || !succTask) {
      throw new NotFoundException(
        'Both predecessor and successor tasks must belong to this workspace.',
      );
    }

    const duplicate = deps.find(
      (d) => d.predecessorId === predecessorId && d.successorId === successorId,
    );
    if (duplicate) {
      throw new ConflictException('This task dependency already exists.');
    }

    const graph = buildTaskGraph(tasks.map(mapTaskToSchedulable), deps);
    const cycleCheck = wouldCreateCycle(graph, predecessorId, successorId);
    if (cycleCheck.hasCycle) {
      throw new BadRequestException({
        message: cycleCheck.message ?? 'Circular dependency detected.',
        cyclePathIds: cycleCheck.cyclePathIds,
        cyclePathTitles: cycleCheck.cyclePathTitles,
      });
    }

    const created = await tx.taskDependency.create({
      data: {
        workspaceId,
        predecessorId,
        successorId,
        createdById: userId,
      },
      include: {
        predecessor: { select: { id: true, title: true, status: true } },
        successor: { select: { id: true, title: true, status: true } },
      },
    });

    return created;
  }

  async removeInTransaction(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    dependencyId: string,
  ) {
    await lockWorkspaceSchedule(tx, workspaceId);

    const existing = await tx.taskDependency.findFirst({
      where: { id: dependencyId, workspaceId },
      include: {
        predecessor: { select: { id: true, title: true } },
        successor: { select: { id: true, title: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Dependency not found in this workspace.');
    }

    await tx.taskDependency.delete({ where: { id: dependencyId } });
    return existing;
  }
}
