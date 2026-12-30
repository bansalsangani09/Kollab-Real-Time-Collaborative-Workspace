import { PrismaClient, TaskPriority, TaskStatus, WorkspaceRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Seed data is disabled in production');
  const passwordHash = await bcrypt.hash('KollabDemo123!', 12);
  const [admin, member] = await Promise.all([
    prisma.user.upsert({ where: { email: 'admin@kollab.local' }, update: {}, create: { name: 'Kollab Admin', email: 'admin@kollab.local', passwordHash } }),
    prisma.user.upsert({ where: { email: 'member@kollab.local' }, update: {}, create: { name: 'Kollab Member', email: 'member@kollab.local', passwordHash } }),
  ]);
  const workspace = await prisma.workspace.upsert({ where: { id: '00000000-0000-0000-0000-000000000001' }, update: {}, create: { id: '00000000-0000-0000-0000-000000000001', name: 'Kollab Demo Workspace', description: 'Development-only sample workspace', createdById: admin.id } });
  await prisma.workspaceMember.createMany({ data: [{ workspaceId: workspace.id, userId: admin.id, role: WorkspaceRole.ADMIN }, { workspaceId: workspace.id, userId: member.id, role: WorkspaceRole.MEMBER }], skipDuplicates: true });
  await prisma.task.upsert({ where: { id: '00000000-0000-0000-0000-000000000002' }, update: {}, create: { id: '00000000-0000-0000-0000-000000000002', workspaceId: workspace.id, title: 'Explore Kollab', description: 'Sample development task', status: TaskStatus.TODO, priority: TaskPriority.MEDIUM, position: 1, createdById: admin.id, assigneeId: member.id } });
}

main().finally(() => prisma.$disconnect());
