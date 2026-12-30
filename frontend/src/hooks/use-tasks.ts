'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { taskService } from '@/services/task.service';
import { useAuth } from '@/hooks/use-auth';
import {
  previewTaskChange,
  reconcileTask,
  removeCachedTask,
  rollbackTaskChange,
} from './task-cache';
import type { Task, TaskQuery } from '@/types/task';

export const taskKeys = {
  all: (workspaceId: string) => ['tasks', workspaceId] as const,
  list: (workspaceId: string, query?: TaskQuery) =>
    ['tasks', workspaceId, query] as const,
  detail: (workspaceId: string, taskId: string) =>
    ['tasks', workspaceId, taskId] as const,
  stats: (workspaceId: string) => ['tasks', workspaceId, 'stats'] as const,
  mine: (query?: TaskQuery) => ['tasks', 'mine', query] as const,
};

export function useAllTasks(workspaceId: string, query?: TaskQuery) {
  return useQuery({
    queryKey: [...taskKeys.all(workspaceId), 'all', query],
    queryFn: async ({ signal }) => {
      const first = (
        await taskService.list(
          workspaceId,
          { ...query, page: 1, limit: 100 },
          signal,
        )
      ).data;
      if (first.totalPages <= 1) return first.items;
      const pages = await Promise.all(
        Array.from({ length: first.totalPages - 1 }, (_, index) =>
          taskService.list(
            workspaceId,
            { ...query, page: index + 2, limit: 100 },
            signal,
          ),
        ),
      );
      return [
        ...first.items,
        ...pages.flatMap((response) => response.data.items),
      ];
    },
    enabled: !!workspaceId,
  });
}

export function useTasks(workspaceId: string, query?: TaskQuery) {
  return useQuery({
    queryKey: taskKeys.list(workspaceId, query),
    queryFn: async ({ signal }) =>
      (await taskService.list(workspaceId, query, signal)).data,
    enabled: !!workspaceId,
  });
}

export function useTask(workspaceId: string, taskId: string) {
  return useQuery({
    queryKey: taskKeys.detail(workspaceId, taskId),
    queryFn: async ({ signal }) =>
      (await taskService.get(workspaceId, taskId, signal)).data,
    enabled: !!workspaceId && !!taskId,
  });
}

export function useTaskStats(workspaceId: string) {
  return useQuery({
    queryKey: taskKeys.stats(workspaceId),
    queryFn: async () => (await taskService.stats(workspaceId)).data,
    enabled: !!workspaceId,
  });
}

export function useMyTasks(query?: TaskQuery) {
  const { user } = useAuth();
  return useQuery({
    queryKey: [...taskKeys.mine(query), user?.id],
    queryFn: async ({ signal }) =>
      (await taskService.myTasks(query, signal)).data,
    enabled: !!user,
  });
}

type Update = {
  taskId: string;
  data: Parameters<typeof taskService.update>[2];
};
type Move = { taskId: string; data: Parameters<typeof taskService.move>[2] };
type Removal = { taskId: string; version?: number };
type Assignment = {
  taskId: string;
  assigneeId: string | null;
  version: number;
};

export function useTaskMutations(workspaceId: string) {
  const client = useQueryClient();
  const { user } = useAuth();
  const mutationKey = ['task-mutation', workspaceId];
  const invalidate = () => {
    if (client.isMutating({ mutationKey }) > 1) return;
    void client.invalidateQueries({ queryKey: taskKeys.all(workspaceId) });
    void client.invalidateQueries({ queryKey: ['tasks', 'mine'] });
    void client.invalidateQueries({
      queryKey: ['workspaces', workspaceId],
      exact: true,
    });
  };
  const preview = (
    id: string,
    patch: Partial<Task> | null,
    expectedVersion?: number,
  ) => previewTaskChange(client, workspaceId, id, patch, expectedVersion);
  const rollback = (
    _error: unknown,
    _variables: unknown,
    context?: Awaited<ReturnType<typeof preview>>,
  ) => rollbackTaskChange(client, context);
  const reconcile = ({ data }: { data: Task }) => reconcileTask(client, data);

  const create = useMutation({
    mutationKey,
    mutationFn: (data: Parameters<typeof taskService.create>[1]) =>
      taskService.create(workspaceId, data),
    onMutate: async (data) => {
      const key = [...taskKeys.all(workspaceId), 'all', undefined] as const;
      await client.cancelQueries({ queryKey: key, exact: true });
      const id = `pending-${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      if (client.getQueryData(key))
        client.setQueryData<Task[]>(key, (tasks) => [
          ...(tasks ?? []),
          {
            ...data,
            id,
            workspaceId,
            title: data.title,
            status: data.status ?? 'TODO',
            priority: data.priority ?? 'MEDIUM',
            position: Number.MAX_SAFE_INTEGER,
            version: 0,
            createdAt: now,
            updatedAt: now,
            createdById: user?.id ?? '',
          },
        ]);
      return { id };
    },
    onError: (_error, _data, context) => {
      if (context) removeCachedTask(client, workspaceId, context.id);
    },
    onSuccess: (response, _data, context) => {
      if (context) removeCachedTask(client, workspaceId, context.id);
      const key = [...taskKeys.all(workspaceId), 'all', undefined] as const;
      client.setQueryData<Task[]>(
        key,
        (tasks) =>
          tasks &&
          (tasks.some((task) => task.id === response.data.id)
            ? tasks
            : [...tasks, response.data]),
      );
      reconcile(response);
    },
    onSettled: invalidate,
  });

  return {
    create,
    update: useMutation({
      mutationKey,
      mutationFn: ({ taskId, data }: Update) =>
        taskService.update(workspaceId, taskId, data),
      onMutate: ({ taskId, data }) =>
        preview(
          taskId,
          { ...data, ...(data.assigneeId === null ? { assignee: null } : {}) },
          data.version,
        ),
      onError: rollback,
      onSuccess: reconcile,
      onSettled: invalidate,
    }),
    remove: useMutation({
      mutationKey,
      mutationFn: ({ taskId, version }: Removal) =>
        taskService.remove(workspaceId, taskId, version),
      onMutate: ({ taskId, version }) => preview(taskId, null, version),
      onError: rollback,
      onSuccess: (_data, { taskId }) =>
        removeCachedTask(client, workspaceId, taskId),
      onSettled: invalidate,
    }),
    assign: useMutation({
      mutationKey,
      mutationFn: ({ taskId, assigneeId, version }: Assignment) =>
        assigneeId
          ? taskService.assign(workspaceId, taskId, assigneeId, version)
          : taskService.unassign(workspaceId, taskId, version),
      onMutate: ({ taskId, assigneeId, version }) =>
        preview(taskId, { assigneeId, assignee: null }, version),
      onError: rollback,
      onSuccess: reconcile,
      onSettled: invalidate,
    }),
    move: useMutation({
      mutationKey,
      mutationFn: ({ taskId, data }: Move) =>
        taskService.move(workspaceId, taskId, data),
      onMutate: ({ taskId, data }) =>
        preview(
          taskId,
          { status: data.status, position: data.position - 0.5 },
          data.version,
        ),
      onError: rollback,
      onSuccess: reconcile,
      onSettled: invalidate,
    }),
    reorder: useMutation({
      mutationKey,
      mutationFn: (items: Parameters<typeof taskService.reorder>[1]) =>
        taskService.reorder(workspaceId, items),
      onMutate: (items) =>
        Promise.all(
          items.map((item) =>
            preview(item.id, { position: item.position }, item.version),
          ),
        ),
      onError: (_error, _items, snapshots) =>
        snapshots?.forEach((snapshot) => rollbackTaskChange(client, snapshot)),
      onSuccess: ({ data }) =>
        data.forEach((task) => reconcileTask(client, task)),
      onSettled: invalidate,
    }),
  };
}
