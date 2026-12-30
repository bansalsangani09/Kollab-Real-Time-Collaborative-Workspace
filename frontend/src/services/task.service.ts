import { api } from '@/lib/api';
import type { PaginatedTasks, Task, TaskQuery, TaskStats } from '@/types/task';
export const taskService = {
  list: (workspaceId: string, query?: TaskQuery, signal?: AbortSignal) =>
    api.get<PaginatedTasks>(`/workspaces/${workspaceId}/tasks`, {
      params: query,
      signal,
    }),
  get: (workspaceId: string, taskId: string, signal?: AbortSignal) =>
    api.get<Task>(`/workspaces/${workspaceId}/tasks/${taskId}`, { signal }),
  stats: (workspaceId: string) =>
    api.get<TaskStats>(`/workspaces/${workspaceId}/tasks/stats`),
  myTasks: (query?: TaskQuery, signal?: AbortSignal) =>
    api.get<PaginatedTasks>('/tasks/my-tasks', { params: query, signal }),
  create: (workspaceId: string, data: Partial<Task> & { title: string }) =>
    api.post<Task>(`/workspaces/${workspaceId}/tasks`, data),
  update: (
    workspaceId: string,
    taskId: string,
    data: Partial<Task> & { version: number },
  ) => api.patch<Task>(`/workspaces/${workspaceId}/tasks/${taskId}`, data),
  remove: (workspaceId: string, taskId: string, version?: number) =>
    api.delete(`/workspaces/${workspaceId}/tasks/${taskId}`, {
      params: version ? { version } : undefined,
    }),
  assign: (
    workspaceId: string,
    taskId: string,
    assigneeId: string,
    version: number,
  ) =>
    api.patch<Task>(`/workspaces/${workspaceId}/tasks/${taskId}/assign`, {
      assigneeId,
      version,
    }),
  unassign: (workspaceId: string, taskId: string, version: number) =>
    api.patch<Task>(`/workspaces/${workspaceId}/tasks/${taskId}/unassign`, {
      version,
    }),
  move: (
    workspaceId: string,
    taskId: string,
    data: { status: Task['status']; position: number; version: number },
  ) => api.patch<Task>(`/workspaces/${workspaceId}/tasks/${taskId}/move`, data),
  reorder: (
    workspaceId: string,
    items: Array<{ id: string; version: number; position: number }>,
  ) => api.patch<Task[]>(`/workspaces/${workspaceId}/tasks/reorder`, { items }),
};
