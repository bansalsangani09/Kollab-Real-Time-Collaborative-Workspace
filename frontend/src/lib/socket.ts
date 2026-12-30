import { io, type Socket } from 'socket.io-client';
import { tokenStore } from './api';
export function createSocket() {
  return io(process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:5000', {
    autoConnect: false,
    withCredentials: true,
    auth: (callback) => callback({ token: tokenStore.access ?? undefined }),
    reconnection: true,
    reconnectionAttempts: 10,
    reconnectionDelay: 500,
  });
}
export type KollabSocket = Socket;
