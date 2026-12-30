'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

type Item = {
  id: string;
  action: string;
  entityId: string;
  entityType: string;
  workspaceId: string | null;
  createdAt: string;
  metadata: { taskId?: string; title?: string };
  user: { name: string };
  workspace: { id: string; name: string } | null;
};

export function ActivityTimeline({ workspaceId }: { workspaceId?: string }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['activity', workspaceId ?? 'personal', page],
    queryFn: async () =>
      (
        await api.get<{ items: Item[]; totalPages: number }>(
          workspaceId ? `/workspaces/${workspaceId}/activity` : '/activity',
          { params: { page } },
        )
      ).data,
  });
  return (
    <section className="card mt-6">
      <h2 className="font-semibold">
        {workspaceId ? 'Workspace activity' : 'Your activity'}
      </h2>
      {query.isPending && <p>Loading activity...</p>}
      {query.isError && (
        <button onClick={() => void query.refetch()}>
          Could not load activity. Retry
        </button>
      )}
      {query.data?.items.length === 0 && (
        <p className="py-4 text-sm text-muted-foreground">No activity yet.</p>
      )}
      <ol className="mt-2 divide-y">
        {query.data?.items.map((item) => {
          const taskId =
            item.metadata.taskId ??
            (item.entityType === 'TASK' ? item.entityId : undefined);
          const canLink =
            workspaceId && taskId && item.action !== 'Deleted task';
          return (
            <li className="py-3" key={item.id}>
              <p>
                <strong>{item.user.name}</strong> {item.action.toLowerCase()}
                {item.metadata.title ? ': ' : ''}
                {canLink ? (
                  <Link
                    className="text-primary"
                    href={`/dashboard/workspaces/${workspaceId}/board?task=${taskId}`}
                  >
                    {item.metadata.title}
                  </Link>
                ) : (
                  item.metadata.title
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {!workspaceId && item.workspace
                  ? `${item.workspace.name} · `
                  : ''}
                {new Date(item.createdAt).toLocaleString()}
              </p>
            </li>
          );
        })}
      </ol>
      <div className="mt-2 flex gap-3 text-sm">
        {page > 1 && (
          <button onClick={() => setPage(page - 1)}>Previous</button>
        )}
        {page < (query.data?.totalPages ?? 0) && (
          <button onClick={() => setPage(page + 1)}>Next</button>
        )}
      </div>
    </section>
  );
}
