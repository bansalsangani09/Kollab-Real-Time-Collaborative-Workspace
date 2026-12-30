'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/use-auth';
import { createSocket, type KollabSocket } from '@/lib/socket';
import { refreshSession } from '@/lib/api';
import { reconcileTask, removeCachedTask } from '@/hooks/task-cache';
import type { Task } from '@/types/task';

type SocketContextValue = {
  socket: KollabSocket | null;
  connected: boolean;
  presence: Record<string, string[]>;
  joinWorkspace: (workspaceId: string) => void;
  leaveWorkspace: (workspaceId: string) => void;
};
const SocketContext = createContext<SocketContextValue>({
  socket: null,
  connected: false,
  presence: {},
  joinWorkspace: () => undefined,
  leaveWorkspace: () => undefined,
});

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const userId = useAuth().user?.id;
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [presence, setPresence] = useState<Record<string, string[]>>({});
  const rooms = useRef(new Map<string, number>());
  const ready = useRef(false);
  const socket = useMemo(() => (userId ? createSocket() : null), [userId]);

  const joinWorkspace = useCallback(
    (workspaceId: string) => {
      const count = rooms.current.get(workspaceId) ?? 0;
      rooms.current.set(workspaceId, count + 1);
      if (ready.current && !count)
        socket?.emit('workspace:join', { workspaceId });
    },
    [socket],
  );

  const leaveWorkspace = useCallback(
    (workspaceId: string) => {
      const count = rooms.current.get(workspaceId) ?? 0;
      if (count > 1) {
        rooms.current.set(workspaceId, count - 1);
        return;
      }
      rooms.current.delete(workspaceId);
      if (count && ready.current)
        socket?.emit('workspace:leave', { workspaceId });
    },
    [socket],
  );

  useEffect(() => {
    if (!socket) return;
    let stop = false;
    let refreshed = false;
    const invalidate = (queryKey: readonly unknown[]) =>
      void client.invalidateQueries({ queryKey });
    const workspaceChanged = ({ workspaceId }: { workspaceId: string }) => {
      invalidate(['workspaces']);
      invalidate(['global-search']);
      invalidate(['tasks', workspaceId]);
      invalidate(['tasks', 'mine']);
    };
    socket.on('connection:ready', () => {
      ready.current = true;
      refreshed = false;
      setConnected(true);
      rooms.current.forEach((_count, workspaceId) =>
        socket.emit('workspace:join', { workspaceId }),
      );
      for (const scope of [
        'tasks',
        'workspaces',
        'notifications',
        'activity',
        'comments',
        'global-search',
      ])
        invalidate([scope]);
    });
    socket.on('disconnect', () => {
      ready.current = false;
      setConnected(false);
      setPresence({});
    });
    socket.on('connect_error', (error) => {
      if (error.message !== 'Unauthorized socket connection' || refreshed)
        return;
      refreshed = true;
      void refreshSession()
        .then(() => {
          if (!stop) socket.connect();
        })
        .catch(() => undefined);
    });
    socket.on(
      'presence:updated',
      ({ workspaceId, users }: { workspaceId: string; users: string[] }) => {
        setPresence((current) => ({ ...current, [workspaceId]: users }));
      },
    );
    for (const event of [
      'member:joined',
      'member:updated',
      'member:removed',
      'workspace:changed',
    ])
      socket.on(event, workspaceChanged);
    socket.on(
      'workspace:revoked',
      ({ workspaceId }: { workspaceId: string }) => {
        rooms.current.delete(workspaceId);
        setPresence((current) => ({ ...current, [workspaceId]: [] }));
        client.removeQueries({ queryKey: ['workspaces', workspaceId] });
        client.removeQueries({ queryKey: ['tasks', workspaceId] });
        client.removeQueries({ queryKey: ['comments', workspaceId] });
        client.removeQueries({ queryKey: ['activity', workspaceId] });
        workspaceChanged({ workspaceId });
        window.dispatchEvent(
          new CustomEvent('workspace:revoked', { detail: workspaceId }),
        );
      },
    );
    socket.on('notifications:changed', () => {
      invalidate(['notifications']);
      invalidate(['tasks', 'mine']);
    });
    socket.on('activity:personal', () => invalidate(['activity', 'personal']));
    socket.on('activity:changed', ({ workspaceId }) =>
      invalidate(['activity', workspaceId]),
    );
    const invalidateTasks = (workspaceId: string) => {
      if (!client.isMutating({ mutationKey: ['task-mutation', workspaceId] }))
        invalidate(['tasks', workspaceId]);
      invalidate(['workspaces', workspaceId]);
      invalidate(['global-search']);
      if (!client.isMutating({ mutationKey: ['task-mutation'] }))
        invalidate(['tasks', 'mine']);
    };
    const update = (task: Task) => {
      reconcileTask(client, task);
      invalidateTasks(task.workspaceId);
    };
    for (const event of [
      'task:created',
      'task:updated',
      'task:moved',
      'task:assigned',
    ])
      socket.on(event, update);
    socket.on('tasks:reordered', (tasks: Task[]) => tasks.forEach(update));
    socket.on('task:deleted', ({ workspaceId, taskId }) => {
      removeCachedTask(client, workspaceId, taskId);
      invalidateTasks(workspaceId);
      invalidate(['scheduling', workspaceId]);
    });
    const lastRevision = new Map<string, number>();
    const onScheduleEvent = (payload: {
      workspaceId?: string;
      scheduleRevision?: number;
    }) => {
      const wid = payload?.workspaceId;
      if (!wid) return;
      if (typeof payload.scheduleRevision === 'number') {
        const prev = lastRevision.get(wid) ?? 0;
        if (payload.scheduleRevision < prev) return;
        lastRevision.set(wid, payload.scheduleRevision);
      }
      invalidate(['scheduling', wid]);
      invalidate(['tasks', wid]);
    };
    for (const event of [
      'dependency:created',
      'dependency:deleted',
      'schedule:recalculated',
      'schedule:configuration-updated',
      'task:risk-updated',
    ]) {
      socket.on(event, onScheduleEvent);
    }
    socket.connect();
    return () => {
      stop = true;
      ready.current = false;
      socket.removeAllListeners();
      socket.disconnect();
      setConnected(false);
      setPresence({});
    };
  }, [socket, client]);

  return (
    <SocketContext.Provider
      value={{ socket, connected, presence, joinWorkspace, leaveWorkspace }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export const useSocket = () => useContext(SocketContext);
