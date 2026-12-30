import { Controller, Get, Query } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@Controller('search')
export class SearchController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async search(@CurrentUser('sub') userId: string, @Query('q') query?: string) {
    const search = typeof query === 'string' ? query.trim().slice(0, 100) : '';
    if (!search) return { workspaces: [], tasks: [], members: [] };
    const matches = { contains: search, mode: Prisma.QueryMode.insensitive };
    const accessible = { members: { some: { userId } } };
    const [workspaces, tasks, members] = await Promise.all([
      this.prisma.workspace.findMany({
        where: {
          ...accessible,
          OR: [{ name: matches }, { description: matches }],
        },
        orderBy: { name: 'asc' },
        take: 10,
        select: { id: true, name: true },
      }),
      this.prisma.task.findMany({
        where: {
          workspace: accessible,
          OR: [{ title: matches }, { description: matches }],
        },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        select: {
          id: true,
          title: true,
          workspace: { select: { id: true, name: true } },
        },
      }),
      this.prisma.workspaceMember.findMany({
        where: {
          workspace: accessible,
          user: { OR: [{ name: matches }, { email: matches }] },
        },
        orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
        take: 10,
        select: {
          id: true,
          user: { select: { id: true, name: true, email: true } },
          workspace: { select: { id: true, name: true } },
        },
      }),
    ]);
    return { workspaces, tasks, members };
  }
}
