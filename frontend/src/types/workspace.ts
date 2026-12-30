export type Workspace = { id: string; name: string; description?: string | null; memberCount: number; currentUserRole: 'ADMIN' | 'MEMBER'; taskStats: Record<string, number> };
export type WorkspaceMember = { id: string; role: 'ADMIN' | 'MEMBER'; user: { id: string; name: string; email: string; avatarUrl?: string | null } };
export type Invitation = { id: string; email: string; status: string; expiresAt: string; createdAt: string };
