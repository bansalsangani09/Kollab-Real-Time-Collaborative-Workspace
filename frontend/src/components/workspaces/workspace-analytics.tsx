'use client';

import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Legend,
} from 'recharts';
import { useWorkspaces } from '@/hooks/use-workspaces';
import { useTaskStats } from '@/hooks/use-tasks';
import { useSocket } from '@/hooks/use-socket';

const colors = ['#2563eb', '#8b5cf6', '#f59e0b', '#10b981'];

export function WorkspaceAnalytics() {
  const workspaces = useWorkspaces();
  const [selection, setSelection] = useState('');
  const workspaceId =
    workspaces.data?.items.find((workspace) => workspace.id === selection)
      ?.id ??
    workspaces.data?.items[0]?.id ??
    '';
  const { joinWorkspace, leaveWorkspace } = useSocket();
  const {
    data: stats,
    isError,
    isFetching,
    refetch,
  } = useTaskStats(workspaceId);
  useEffect(() => {
    if (!workspaceId) return;
    joinWorkspace(workspaceId);
    return () => leaveWorkspace(workspaceId);
  }, [workspaceId, joinWorkspace, leaveWorkspace]);

  const status =
    stats?.byStatus.map((row) => ({
      name: row.status.replaceAll('_', ' '),
      count: row._count._all,
    })) ?? [];
  const priority =
    stats?.byPriority.map((row) => ({
      name: row.priority,
      count: row._count._all,
    })) ?? [];

  return (
    <section className="mt-8" aria-label="Workspace statistics">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-xl font-semibold">Workspace statistics</h2>
        {workspaceId && (
          <select
            className="input w-auto"
            aria-label="Analytics workspace"
            value={workspaceId}
            onChange={(event) => setSelection(event.target.value)}
          >
            {workspaces.data?.items.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {workspaces.isError && (
        <button onClick={() => void workspaces.refetch()}>
          Could not load workspaces. Retry
        </button>
      )}
      {(workspaces.isPending || isFetching) && (
        <p className="mt-3 text-sm text-muted-foreground">
          Loading workspace statistics...
        </p>
      )}
      {isError && (
        <button onClick={() => void refetch()}>
          Could not load workspace statistics. Retry
        </button>
      )}
      {!workspaceId && workspaces.isSuccess && (
        <p className="mt-3 text-sm text-muted-foreground">
          Create or join a workspace to see its statistics.
        </p>
      )}
      {stats && (
        <>
          <dl className="mt-4 grid gap-4 sm:grid-cols-4">
            {[
              { label: 'Tasks', value: stats.total },
              { label: 'Completed', value: stats.completed },
              { label: 'Overdue', value: stats.overdue },
              { label: 'Completion', value: `${stats.completionPercentage}%` },
            ].map(({ label, value }) => (
              <div className="card" key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="mt-2 text-2xl font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="card">
              <h3 className="font-semibold">Task status</h3>
              {status.length ? (
                <div className="h-64 min-w-0">
                  <ResponsiveContainer>
                    <PieChart>
                      <Pie
                        data={status}
                        dataKey="count"
                        nameKey="name"
                        outerRadius={80}
                        label
                      >
                        {status.map((row, index) => (
                          <Cell
                            key={row.name}
                            fill={colors[index % colors.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">No tasks.</p>
              )}
            </div>
            <div className="card">
              <h3 className="font-semibold">Task priorities</h3>
              {priority.length ? (
                <div className="h-64 min-w-0">
                  <ResponsiveContainer>
                    <BarChart data={priority}>
                      <XAxis dataKey="name" />
                      <YAxis allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="count" name="Tasks" fill="#2563eb" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-3 text-sm text-muted-foreground">No tasks.</p>
              )}
            </div>
            <div className="card lg:col-span-2">
              <h3 className="font-semibold">Member workload</h3>
              <div
                className="min-w-0"
                style={{
                  height: Math.max(220, stats.workload.length * 34 + 65),
                }}
              >
                <ResponsiveContainer>
                  <BarChart data={stats.workload} layout="vertical">
                    <XAxis type="number" allowDecimals={false} />
                    <YAxis type="category" dataKey="name" width={125} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="open"
                      name="Open"
                      stackId="tasks"
                      fill="#2563eb"
                    />
                    <Bar
                      dataKey="completed"
                      name="Completed"
                      stackId="tasks"
                      fill="#10b981"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
