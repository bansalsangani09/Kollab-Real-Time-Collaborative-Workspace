'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  Clock3,
  FolderKanban,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useWorkspaces } from '@/hooks/use-workspaces';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { WorkspaceAnalytics } from '@/components/workspaces/workspace-analytics';
import { useMyTasks } from '@/hooks/use-tasks';
export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const { data } = useWorkspaces();
  const tasks = useMyTasks({ limit: 1 });
  const activity = useQuery({
    queryKey: ['activity', 'personal', 1],
    queryFn: async () => (await api.get<{ total: number }>('/activity')).data,
    enabled: !!user,
  });
  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);
  if (loading || !user)
    return (
      <div className="space-y-4">
        <div className="h-8 w-48 animate-pulse rounded bg-muted" />
        <div className="h-32 animate-pulse rounded-xl bg-muted" />
      </div>
    );
  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">Overview</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            Good morning, {user.name.split(' ')[0]}.
          </h1>
          <p className="mt-2 text-muted-foreground">
            Here’s what’s happening across your workspaces.
          </p>
        </div>
        <Link href="/dashboard/workspaces" className="btn-primary">
          <Plus size={17} /> New workspace
        </Link>
      </div>
      <Link href="/dashboard/analytics" className="btn-ghost mt-4">
        Workspace analytics
      </Link>
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        {[
          [FolderKanban, 'Workspaces', data ? String(data.total) : '—'],
          [
            CheckCircle2,
            'My tasks',
            tasks.data ? String(tasks.data.total) : '—',
          ],
          [
            Clock3,
            'Activity',
            activity.data ? String(activity.data.total) : '—',
          ],
        ].map(([Icon, label, value]) => (
          <div className="card" key={label as string}>
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                {label as string}
              </span>
              <Icon size={18} className="text-primary" />
            </div>
            <p className="mt-4 text-2xl font-bold">{value as string}</p>
          </div>
        ))}
      </div>
      {data?.items.length ? (
        <section className="mt-6">
          <h2 className="mb-4 font-semibold">Your workspaces</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {data.items.slice(0, 3).map((workspace) => (
              <Link
                href={`/dashboard/workspaces/${workspace.id}`}
                className="card hover:border-primary"
                key={workspace.id}
              >
                <h3 className="font-semibold">{workspace.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {workspace.memberCount} members · {workspace.currentUserRole}
                </p>
              </Link>
            ))}
          </div>
        </section>
      ) : (
        <section className="card mt-6 flex min-h-64 flex-col items-center justify-center text-center">
          <div className="grid h-12 w-12 place-items-center rounded-full bg-primary/10 text-primary">
            <Sparkles size={22} />
          </div>
          <h2 className="mt-4 font-semibold">Your workspace starts here</h2>
          <p className="mt-2 max-w-sm text-sm text-muted-foreground">
            Create a workspace to bring your team and projects together.
          </p>
          <Link href="/dashboard/workspaces" className="btn-primary mt-5">
            <Plus size={16} /> Create workspace
          </Link>
        </section>
      )}
      <WorkspaceAnalytics />
    </div>
  );
}
