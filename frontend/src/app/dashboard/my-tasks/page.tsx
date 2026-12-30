'use client';
import Link from 'next/link';
import { useMyTasks } from '@/hooks/use-tasks';
import { ClipboardList } from 'lucide-react';
export default function MyTasksPage() {
  const { data, isLoading } = useMyTasks({ limit: 100 });
  return (
    <div className="mx-auto max-w-5xl">
      <p className="eyebrow">Personal queue</p>
      <h1 className="mt-2 text-3xl font-bold">My tasks</h1>
      <p className="mt-2 text-muted-foreground">
        Tasks assigned to you across your workspaces.
      </p>
      <div className="card mt-8">
        {isLoading ? (
          <div className="py-10 text-center text-muted-foreground">
            Loading tasks…
          </div>
        ) : data?.items.length ? (
          <div className="divide-y">
            {data.items.map((task) => (
              <Link
                href={`/dashboard/workspaces/${task.workspaceId}/board?task=${task.id}`}
                className="flex items-center justify-between gap-4 py-4 hover:text-primary"
                key={task.id}
              >
                <div>
                  <p className="font-medium">{task.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {task.status} · {task.priority}
                  </p>
                </div>
                <span className="text-sm text-muted-foreground">
                  {task.dueDate
                    ? new Date(task.dueDate).toLocaleDateString()
                    : 'No due date'}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center py-10 text-center">
            <ClipboardList className="text-muted-foreground" />
            <p className="mt-3 font-medium">No assigned tasks</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Tasks assigned to you will appear here.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
