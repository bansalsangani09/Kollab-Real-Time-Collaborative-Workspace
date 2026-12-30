import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

@Injectable()
export class RealtimeService {
  private server?: Server;

  setServer(server: Server) {
    this.server = server;
  }

  emitWorkspace(workspaceId: string, event: string, payload: unknown) {
    this.server?.to(`workspace:${workspaceId}`).emit(event, payload);
  }

  emitUser(userId: string, event: string, payload: unknown) {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  removeUserFromWorkspace(userId: string, workspaceId: string) {
    const sockets = this.server?.sockets;
    for (const id of sockets?.adapter.rooms.get(`user:${userId}`) ?? []) {
      sockets?.sockets.get(id)?.data.workspaceIntents?.delete(workspaceId);
    }
    this.server?.in(`user:${userId}`).socketsLeave(`workspace:${workspaceId}`);
    this.emitUser(userId, 'workspace:revoked', { workspaceId });
    this.emitWorkspace(workspaceId, 'member:removed', { workspaceId, userId });
    this.publishPresence(workspaceId);
  }

  removeWorkspace(workspaceId: string, userIds: string[]) {
    this.server
      ?.in(`workspace:${workspaceId}`)
      .socketsLeave(`workspace:${workspaceId}`);
    for (const userId of userIds)
      this.emitUser(userId, 'workspace:revoked', { workspaceId });
  }

  publishPresence(workspaceId: string) {
    const room = `workspace:${workspaceId}`;
    const sockets = this.server?.sockets;
    if (!sockets) return;
    const users = [
      ...new Set(
        [...(sockets.adapter.rooms.get(room) ?? [])]
          .map(
            (socketId) =>
              sockets.sockets.get(socketId)?.data.userId as string | undefined,
          )
          .filter((id): id is string => !!id),
      ),
    ];
    this.emitWorkspace(workspaceId, 'presence:updated', { workspaceId, users });
  }
}
