'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { api } from '@/lib/api';
import type { Invitation, Workspace, WorkspaceMember } from '@/types/workspace';
export const workspaceKeys = {
  all: ['workspaces'] as const,
  detail: (id: string) => ['workspaces', id] as const,
  members: (id: string) => ['workspaces', id, 'members'] as const,
  invitations: (id: string) => ['workspaces', id, 'invitations'] as const,
};
export function useWorkspaces(search = '') {
  return useQuery({
    queryKey: [...workspaceKeys.all, 'list', search],
    queryFn: async () =>
      (
        await api.get<{ items: Workspace[]; total: number; pages: number }>(
          '/workspaces',
          { params: { search } },
        )
      ).data,
  });
}
export function useWorkspace(id: string) {
  return useQuery({
    queryKey: workspaceKeys.detail(id),
    queryFn: async () => (await api.get<Workspace>(`/workspaces/${id}`)).data,
    enabled: Boolean(id),
  });
}
export function useMembers(id: string) {
  return useQuery({
    queryKey: workspaceKeys.members(id),
    queryFn: async () =>
      (await api.get<WorkspaceMember[]>(`/workspaces/${id}/members`)).data,
    enabled: Boolean(id),
  });
}
export function useInvitations(id: string, allowed = true) {
  return useQuery({
    queryKey: workspaceKeys.invitations(id),
    queryFn: async () =>
      (await api.get<Invitation[]>(`/workspaces/${id}/invitations`)).data,
    enabled: Boolean(id) && allowed,
  });
}
export function useWorkspaceMutation(id?: string) {
  const qc = useQueryClient();
  const invalidate = () =>
    qc.invalidateQueries({ queryKey: workspaceKeys.all });
  const memberAction = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (error) {
      const message = isAxiosError(error)
        ? error.response?.data?.message
        : undefined;
      throw new Error(
        Array.isArray(message)
          ? message.join(' ')
          : message || 'Could not update workspace membership.',
      );
    }
  };
  return {
    role: useMutation({
      mutationFn: ({
        memberId,
        role,
      }: {
        memberId: string;
        role: WorkspaceMember['role'];
      }) =>
        memberAction(() =>
          api.patch(`/workspaces/${id}/members/${memberId}/role`, { role }),
        ),
      onSuccess: invalidate,
    }),
    removeMember: useMutation({
      mutationFn: (memberId: string) =>
        memberAction(() => api.delete(`/workspaces/${id}/members/${memberId}`)),
      onSuccess: invalidate,
    }),
    leave: useMutation({
      mutationFn: () => memberAction(() => api.post(`/workspaces/${id}/leave`)),
      onSuccess: invalidate,
    }),
    create: useMutation({
      mutationFn: (data: { name: string; description?: string }) =>
        api.post('/workspaces', data),
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: (data: { name?: string; description?: string }) =>
        api.patch(`/workspaces/${id}`, data),
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: workspaceKeys.detail(id!) });
        invalidate();
      },
    }),
    remove: useMutation({
      mutationFn: () => api.delete(`/workspaces/${id}`),
      onSuccess: invalidate,
    }),
    invite: useMutation({
      mutationFn: (email: string) =>
        api.post<Invitation & { token: string }>(
          `/workspaces/${id}/invitations`,
          { email },
        ),
      onSuccess: () =>
        void qc.invalidateQueries({ queryKey: workspaceKeys.invitations(id!) }),
    }),
    revoke: useMutation({
      mutationFn: (invitationId: string) =>
        api.delete(`/workspaces/${id}/invitations/${invitationId}`),
      onSuccess: () =>
        void qc.invalidateQueries({ queryKey: workspaceKeys.invitations(id!) }),
    }),
  };
}
