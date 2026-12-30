import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeService } from '../../realtime/realtime.service';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  async create(
    data: Prisma.NotificationUncheckedCreateInput,
    tx?: Prisma.TransactionClient,
  ) {
    try {
      const item = await (tx ?? this.prisma).notification.create({ data });
      if (!tx) this.changed(data.userId);
      return item;
    } catch (error) {
      if (
        !tx &&
        data.dedupeKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        return;
      throw error;
    }
  }

  async list(userId: string, unread?: boolean, page = 1, limit = 30) {
    const where = {
      userId,
      dismissedAt: null,
      ...(unread === undefined ? {} : { isRead: !unread }),
    };
    const [items, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async unreadCount(userId: string) {
    return {
      count: await this.prisma.notification.count({
        where: { userId, isRead: false, dismissedAt: null },
      }),
    };
  }

  async markRead(userId: string, id: string) {
    const result = await this.prisma.notification.updateMany({
      where: { id, userId, isRead: false },
      data: { isRead: true },
    });
    this.changed(userId);
    return result;
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    this.changed(userId);
    return result;
  }

  async remove(userId: string, id: string) {
    // Retain the deduplication record for deadline notifications.
    const result = await this.prisma.notification.updateMany({
      where: { id, userId },
      data: { dismissedAt: new Date(), isRead: true },
    });
    this.changed(userId);
    return result;
  }

  changed(userId: string) {
    this.realtime.emitUser(userId, 'notifications:changed', {});
  }
}
