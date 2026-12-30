import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../../realtime/realtime.service';

const user = { select: { id: true, name: true, avatarUrl: true } } as const;

@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  listWorkspace(workspaceId: string, userId: string, page = 1) {
    return this.list(
      { workspaceId, workspace: { members: { some: { userId } } } },
      page,
    );
  }

  listPersonal(userId: string, page = 1) {
    return this.list({ userId }, page);
  }

  async record(
    data: Omit<Prisma.ActivityLogUncheckedCreateInput, 'metadata'> & {
      metadata?: Prisma.InputJsonObject;
    },
    tx?: Prisma.TransactionClient,
  ) {
    const item = await (tx ?? this.prisma).activityLog.create({
      data: { ...data, metadata: data.metadata ?? {} },
    });
    if (!tx) this.publish(data.workspaceId, data.userId);
    return item;
  }

  publish(workspaceId: string | null | undefined, userId: string) {
    if (workspaceId)
      this.realtime.emitWorkspace(workspaceId, 'activity:changed', {
        workspaceId,
      });
    this.realtime.emitUser(userId, 'activity:personal', {});
  }

  private async list(where: Prisma.ActivityLogWhereInput, page: number) {
    const limit = 30;
    const [items, total] = await Promise.all([
      this.prisma.activityLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { user, workspace: { select: { id: true, name: true } } },
      }),
      this.prisma.activityLog.count({ where }),
    ]);
    return { items, total, totalPages: Math.ceil(total / limit) };
  }
}
