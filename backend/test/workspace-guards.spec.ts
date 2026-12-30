/* eslint-disable @typescript-eslint/no-explicit-any */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { WorkspaceRole } from '@prisma/client';
import { WorkspaceMemberGuard } from '../src/common/guards/workspace-member.guard';
import { WorkspaceRoleGuard } from '../src/common/guards/workspace-role.guard';

const contextFor = (request: any) => ({ switchToHttp: () => ({ getRequest: () => request }), getHandler: () => undefined, getClass: () => undefined }) as unknown as ExecutionContext;

describe('workspace authorization', () => {
  it('requires membership for a workspace route', async () => {
    const prisma = { workspaceMember: { findUnique: jest.fn().mockResolvedValue(null) } } as any;
    await expect(new WorkspaceMemberGuard(prisma).canActivate(contextFor({ params: { workspaceId: 'workspace-1' }, user: { sub: 'user-1' } }))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('attaches a member and accepts the declared role', async () => {
    const membership = { workspaceId: 'workspace-1', userId: 'user-1', role: WorkspaceRole.ADMIN };
    const prisma = { workspaceMember: { findUnique: jest.fn().mockResolvedValue(membership) } } as any;
    const request: any = { params: { workspaceId: 'workspace-1' }, user: { sub: 'user-1' } };
    await expect(new WorkspaceMemberGuard(prisma).canActivate(contextFor(request))).resolves.toBe(true);
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue([WorkspaceRole.ADMIN]) } as any;
    expect(new WorkspaceRoleGuard(reflector).canActivate(contextFor({ workspaceMember: membership }))).toBe(true);
  });
});
