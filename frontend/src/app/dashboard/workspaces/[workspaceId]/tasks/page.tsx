'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { isAxiosError } from 'axios';
import { Trello } from 'lucide-react';
import { useTasks, useTaskMutations } from '@/hooks/use-tasks';
import { taskService } from '@/services/task.service';
import type { Task, TaskPriority, TaskStatus } from '@/types/task';

export default function TasksPage() {
  const id = String(useParams().workspaceId);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [priority, setPriority] = useState<TaskPriority | ''>('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<{
    latest: Task;
    desired: TaskStatus;
  }>();
  const query = useTasks(id, {
    search: search || undefined,
    status: status || undefined,
    priority: priority || undefined,
    limit: 20,
    page,
  });
  const { update } = useTaskMutations(id);
  const board = `/dashboard/workspaces/${id}/board`;

  async function changeStatus(task: Task, desired: TaskStatus) {
    setError('');
    try {
      await update.mutateAsync({
        taskId: task.id,
        data: { status: desired, version: task.version },
      });
      setConflict(undefined);
    } catch (failure) {
      if (isAxiosError(failure) && failure.response?.status === 409) {
        try {
          const { data: latest } = await taskService.get(id, task.id);
          setConflict({ latest, desired });
          return;
        } catch {
          setConflict(undefined);
        }
      }
      setError('Could not update the task. Reload the list and try again.');
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold">Task list</h1>
        <Link className="btn-ghost" href={board}>
          <Trello size={16} />
          Board view
        </Link>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <input
          className="input sm:w-auto"
          placeholder="Search tasks"
          aria-label="Search tasks"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
        <select
          className="input w-auto"
          aria-label="Status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as TaskStatus);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          <option>TODO</option>
          <option>IN_PROGRESS</option>
          <option>IN_REVIEW</option>
          <option>DONE</option>
        </select>
        <select
          className="input w-auto"
          aria-label="Priority"
          value={priority}
          onChange={(event) => {
            setPriority(event.target.value as TaskPriority);
            setPage(1);
          }}
        >
          <option value="">All priorities</option>
          <option>LOW</option>
          <option>MEDIUM</option>
          <option>HIGH</option>
          <option>URGENT</option>
        </select>
      </div>
      {error && (
        <p className="mt-2 text-destructive" role="alert">
          {error}
        </p>
      )}
      {conflict && (
        <section className="card mt-4">
          <h2 className="font-semibold">Review concurrent change</h2>
          <p>
            {conflict.latest.title}: latest status is {conflict.latest.status};
            your change is {conflict.desired}.
          </p>
          <button
            className="btn-ghost"
            disabled={update.isPending}
            onClick={() => setConflict(undefined)}
          >
            Keep latest
          </button>
          <button
            className="btn-primary"
            disabled={update.isPending}
            onClick={() => void changeStatus(conflict.latest, conflict.desired)}
          >
            Reapply status
          </button>
        </section>
      )}
      <div className="card mt-6 overflow-x-auto">
        {query.isError ? (
          <button onClick={() => void query.refetch()}>
            Could not load tasks. Retry
          </button>
        ) : query.isPending ? (
          <p>Loading tasks...</p>
        ) : (
          <>
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="border-b text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="pb-3">Task</th>
                  <th>Status</th>
                  <th>Priority</th>
                  <th>Assignee</th>
                  <th>Due date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {query.data.items.map((task) => (
                  <tr key={task.id}>
                    <td className="py-4 font-medium">
                      <Link
                        className="hover:text-primary"
                        href={`${board}?task=${task.id}`}
                      >
                        {task.title}
                      </Link>
                    </td>
                    <td>{task.status}</td>
                    <td>{task.priority}</td>
                    <td>{task.assignee?.name ?? 'Unassigned'}</td>
                    <td>
                      {task.dueDate
                        ? new Date(task.dueDate).toLocaleDateString()
                        : 'None'}
                    </td>
                    <td>
                      <button
                        className="text-primary"
                        disabled={update.isPending || !!conflict}
                        onClick={() =>
                          void changeStatus(
                            task,
                            task.status === 'DONE' ? 'TODO' : 'DONE',
                          )
                        }
                      >
                        {task.status === 'DONE' ? 'Reopen' : 'Complete'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!query.data.items.length && (
              <p className="py-4 text-sm text-muted-foreground">
                No tasks on this page.
              </p>
            )}
            <div className="mt-3 flex gap-3 text-sm">
              {page > 1 && (
                <button onClick={() => setPage(page - 1)}>Previous</button>
              )}
              {page < query.data.totalPages && (
                <button onClick={() => setPage(page + 1)}>Next</button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
