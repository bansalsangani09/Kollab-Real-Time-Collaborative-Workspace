import { api } from '@/lib/api';
import type {
  DependencyEdgeItem,
  GraphPayload,
  SimulationAdjustment,
  SimulationResponse,
  TaskNeighborsResponse,
  WorkspaceSchedulePayload,
} from '@/types/scheduling';

export const schedulingService = {
  getSchedule: (workspaceId: string) =>
    api.get<WorkspaceSchedulePayload>(
      `/workspaces/${workspaceId}/scheduling/schedule`,
    ),
  getGraph: (workspaceId: string) =>
    api.get<GraphPayload>(`/workspaces/${workspaceId}/scheduling/graph`),
  listDependencies: (workspaceId: string) =>
    api.get<DependencyEdgeItem[]>(
      `/workspaces/${workspaceId}/scheduling/dependencies`,
    ),
  getTaskDependencies: (workspaceId: string, taskId: string) =>
    api.get<TaskNeighborsResponse>(
      `/workspaces/${workspaceId}/scheduling/tasks/${taskId}/dependencies`,
    ),
  createDependency: (
    workspaceId: string,
    data: {
      predecessorId: string;
      successorId: string;
      expectedScheduleRevision?: number;
    },
  ) =>
    api.post(`/workspaces/${workspaceId}/scheduling/dependencies`, data),
  removeDependency: (workspaceId: string, dependencyId: string) =>
    api.delete(
      `/workspaces/${workspaceId}/scheduling/dependencies/${dependencyId}`,
    ),
  updateDuration: (
    workspaceId: string,
    taskId: string,
    data: { estimatedDuration: number; version?: number },
  ) =>
    api.patch(
      `/workspaces/${workspaceId}/scheduling/tasks/${taskId}/duration`,
      data,
    ),
  updateConfig: (
    workspaceId: string,
    data: {
      projectStartDate?: string | null;
      targetCompletionDate?: string | null;
      expectedScheduleRevision?: number;
    },
  ) =>
    api.patch<WorkspaceSchedulePayload>(
      `/workspaces/${workspaceId}/scheduling/config`,
      data,
    ),
  recalculate: (workspaceId: string, expectedScheduleRevision?: number) =>
    api.post<WorkspaceSchedulePayload>(
      `/workspaces/${workspaceId}/scheduling/recalculate`,
      { expectedScheduleRevision },
    ),
  simulate: (workspaceId: string, data: SimulationAdjustment) =>
    api.post<SimulationResponse>(
      `/workspaces/${workspaceId}/scheduling/simulate`,
      data,
    ),
  applySimulation: (
    workspaceId: string,
    data: SimulationAdjustment & { expectedScheduleRevision: number },
  ) =>
    api.post<WorkspaceSchedulePayload>(
      `/workspaces/${workspaceId}/scheduling/simulate/apply`,
      data,
    ),
};
