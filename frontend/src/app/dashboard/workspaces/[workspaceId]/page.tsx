'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { UsersRound, Settings, ClipboardList, GitBranch } from 'lucide-react';
import { useWorkspace } from '@/hooks/use-workspaces';
import { ActivityTimeline } from '@/components/workspaces/activity-timeline';
export default function WorkspacePage() {
  const id = String(useParams().workspaceId);
  const { data, isLoading, error } = useWorkspace(id);
  if (isLoading)
    return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  if (error || !data)
    return (
      <div className="card">Workspace not found or you do not have access.</div>
    );
  return (
    <div className="mx-auto max-w-6xl">
      <p className="eyebrow">Workspace</p>
      <div className="mt-2 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold">{data.name}</h1>
          <p className="mt-2 text-muted-foreground">
            {data.description || 'No description yet.'}
          </p>
        </div>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          {data.currentUserRole}
        </span>
      </div>
      <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Link
          href={`/dashboard/workspaces/${id}/members`}
          className="card hover:border-primary"
        >
          <UsersRound className="text-primary" />
          <h2 className="mt-4 font-semibold">Team members</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.memberCount} member{data.memberCount === 1 ? '' : 's'}
          </p>
        </Link>
        <Link
          href={`/dashboard/workspaces/${id}/board`}
          className="card hover:border-primary"
        >
          <ClipboardList className="text-primary" />
          <h2 className="mt-4 font-semibold">Tasks</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {Object.values(data.taskStats).reduce(
              (total, count) => total + count,
              0,
            )}{' '}
            tasks
          </p>
        </Link>
        <Link
          href={`/dashboard/workspaces/${id}/planner`}
          className="card hover:border-primary"
        >
          <GitBranch className="text-primary" />
          <h2 className="mt-4 font-semibold">Project Planner</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Dependencies, Gantt, CPM & risk.
          </p>
        </Link>
        <Link
          href={`/dashboard/workspaces/${id}/settings`}
          className="card hover:border-primary"
        >
          <Settings className="text-primary" />
          <h2 className="mt-4 font-semibold">Settings</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage workspace details.
          </p>
        </Link>
      </div>
      <Link
        className="btn-ghost mt-3"
        href={`/dashboard/workspaces/${id}/tasks`}
      >
        View task list
      </Link>
      <ActivityTimeline key={id} workspaceId={id} />
    </div>
  );
}
