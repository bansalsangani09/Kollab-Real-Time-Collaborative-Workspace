import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class WorkspaceMemberGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<{ params: Record<string, string>; user?: { sub: string }; workspaceMember?: unknown }>();
    const workspaceId = request.params.workspaceId ?? request.params.id;
    if (!workspaceId || !request.user?.sub) throw new ForbiddenException('Workspace membership required');
    const membership = await this.prisma.workspaceMember.findUnique({ where: { workspaceId_userId: { workspaceId, userId: request.user.sub } } });
    if (!membership) throw new ForbiddenException('Workspace membership required');
    request.workspaceMember = membership;
    return true;
  }
}
