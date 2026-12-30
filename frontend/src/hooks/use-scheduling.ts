'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { schedulingService } from '@/services/scheduling.service';
import type { SimulationAdjustment } from '@/types/scheduling';

export function useSchedule(workspaceId: string) {
  return useQuery({
    queryKey: ['scheduling', workspaceId, 'schedule'],
    queryFn: async () =>
      (await schedulingService.getSchedule(workspaceId)).data,
    enabled: Boolean(workspaceId),
    staleTime: 10_000,
  });
}

export function useScheduleGraph(workspaceId: string) {
  return useQuery({
    queryKey: ['scheduling', workspaceId, 'graph'],
    queryFn: async () => (await schedulingService.getGraph(workspaceId)).data,
    enabled: Boolean(workspaceId),
    staleTime: 10_000,
  });
}

export function useTaskNeighbors(workspaceId: string, taskId: string) {
  return useQuery({
    queryKey: ['scheduling', workspaceId, 'neighbors', taskId],
    queryFn: async () =>
      (await schedulingService.getTaskDependencies(workspaceId, taskId)).data,
    enabled: Boolean(workspaceId && taskId),
  });
}

export function useSchedulingMutations(workspaceId: string) {
  const queryClient = useQueryClient();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['scheduling', workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ['tasks', workspaceId] });
  };

  const createDependency = useMutation({
    mutationFn: (data: {
      predecessorId: string;
      successorId: string;
      expectedScheduleRevision?: number;
    }) => schedulingService.createDependency(workspaceId, data),
    onSuccess: invalidate,
  });

  const removeDependency = useMutation({
    mutationFn: (dependencyId: string) =>
      schedulingService.removeDependency(workspaceId, dependencyId),
    onSuccess: invalidate,
  });

  const updateDuration = useMutation({
    mutationFn: ({
      taskId,
      estimatedDuration,
      version,
    }: {
      taskId: string;
      estimatedDuration: number;
      version?: number;
    }) =>
      schedulingService.updateDuration(workspaceId, taskId, {
        estimatedDuration,
        version,
      }),
    onSuccess: invalidate,
  });

  const updateConfig = useMutation({
    mutationFn: (data: {
      projectStartDate?: string | null;
      targetCompletionDate?: string | null;
      expectedScheduleRevision?: number;
    }) => schedulingService.updateConfig(workspaceId, data),
    onSuccess: invalidate,
  });

  const recalculate = useMutation({
    mutationFn: (expectedScheduleRevision?: number) =>
      schedulingService.recalculate(workspaceId, expectedScheduleRevision),
    onSuccess: invalidate,
  });

  const simulate = useMutation({
    mutationFn: (data: SimulationAdjustment) =>
      schedulingService.simulate(workspaceId, data),
  });

  const applySimulation = useMutation({
    mutationFn: (
      data: SimulationAdjustment & { expectedScheduleRevision: number },
    ) => schedulingService.applySimulation(workspaceId, data),
    onSuccess: invalidate,
  });

  return {
    createDependency,
    removeDependency,
    updateDuration,
    updateConfig,
    recalculate,
    simulate,
    applySimulation,
  };
}
