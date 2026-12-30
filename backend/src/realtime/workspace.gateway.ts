import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import { Server, Socket } from 'socket.io';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeService } from './realtime.service';

@WebSocketGateway()
export class WorkspaceGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer() server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(server: Server) {
    this.realtime.setServer(server);
    server.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth?.token;
        if (typeof token !== 'string') throw new Error('Missing token');
        const { sub } = await this.jwt.verifyAsync<{ sub: string }>(token, {
          secret: this.config.getOrThrow<string>('jwtAccessSecret'),
        });
        if (!isUUID(sub)) throw new Error('Invalid subject');
        socket.data.userId = sub;
        socket.data.workspaceIntents = new Set<string>();
        next();
      } catch {
        next(new Error('Unauthorized socket connection'));
      }
    });
  }

  async handleConnection(socket: Socket) {
    socket.on('disconnecting', () => {
      const rooms = [...socket.rooms].filter((room) =>
        room.startsWith('workspace:'),
      );
      for (const room of rooms) {
        void socket.leave(room);
        this.realtime.publishPresence(room.slice('workspace:'.length));
      }
    });
    await socket.join(`user:${socket.data.userId}`);
    socket.emit('connection:ready');
  }

  @SubscribeMessage('workspace:join')
  async join(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: { workspaceId?: string },
  ) {
    const workspaceId = body?.workspaceId;
    if (!workspaceId || !isUUID(workspaceId))
      throw new WsException('Invalid workspace');
    const membership = () =>
      this.prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: { workspaceId, userId: socket.data.userId },
        },
        select: { id: true },
      });
    const intents: Set<string> = socket.data.workspaceIntents;
    intents.add(workspaceId);
    const member = await membership();
    if (!member || !intents.has(workspaceId) || !socket.connected)
      return { joined: false };
    const room = `workspace:${workspaceId}`;
    await socket.join(room);
    // Check again after joining so a concurrent revocation cannot leave this connection subscribed.
    if ((await membership())?.id !== member.id || !intents.has(workspaceId)) {
      await socket.leave(room);
      this.realtime.publishPresence(workspaceId);
      return { joined: false };
    }
    this.realtime.publishPresence(workspaceId);
    return { joined: true };
  }

  @SubscribeMessage('workspace:leave')
  async leave(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: { workspaceId?: string },
  ) {
    const workspaceId = body?.workspaceId;
    if (!workspaceId || !isUUID(workspaceId)) return;
    socket.data.workspaceIntents.delete(workspaceId);
    await socket.leave(`workspace:${workspaceId}`);
    this.realtime.publishPresence(workspaceId);
  }
}
