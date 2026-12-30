'use client';

import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import Link from 'next/link';
import { useAuth } from '@/hooks/use-auth';
import { useTask, useTaskMutations } from '@/hooks/use-tasks';
import { useSchedule, useSchedulingMutations } from '@/hooks/use-scheduling';
import { taskService } from '@/services/task.service';
import type { Task, TaskStatus } from '@/types/task';
import type { WorkspaceMember } from '@/types/workspace';
import { CommentsPanel } from './comments-panel';
import { TaskForm, type TaskFormData } from './task-form';

type Change = Partial<Task>;
type Operation = { kind: 'update'; patch: Change } | { kind: 'delete' };
const label = (value: unknown) =>
  value == null || value === '' ? 'None' : String(value);

export function TaskDialog({
  workspaceId,
  taskId,
  status,
  members,
  admin,
  close,
}: {
  workspaceId: string;
  taskId?: string;
  status?: TaskStatus;
  members: WorkspaceMember[];
  admin: boolean;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { user } = useAuth();
  const {
    data: current,
    isPending,
    isError,
  } = useTask(workspaceId, taskId ?? '');
  const [base, setBase] = useState<Task>();
  const [formKey, setFormKey] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<{
    latest: Task;
    operation: Operation;
  }>();
  const [busy, setBusy] = useState(false);
  const mutations = useTaskMutations(workspaceId);
  const { data: schedulePayload } = useSchedule(workspaceId);
  const schedMutations = useSchedulingMutations(workspaceId);
  const [newPredId, setNewPredId] = useState('');
  const scheduleInfo = taskId
    ? schedulePayload?.schedule.tasks.find((t) => t.taskId === taskId)
    : undefined;

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!base && current) setBase(current);
  }, [base, current]);
  const execute = async (operation: Operation, version: number) => {
    if (!taskId) return;
    setBusy(true);
    setError('');
    try {
      if (operation.kind === 'delete')
        await mutations.remove.mutateAsync({ taskId, version });
      else
        await mutations.update.mutateAsync({
          taskId,
          data: { ...operation.patch, version },
        });
      close();
    } catch (failure) {
      if (isAxiosError(failure) && failure.response?.status === 409) {
        try {
          const { data: latest } = await taskService.get(workspaceId, taskId);
          setConflict({ latest, operation });
          setConfirm(false);
        } catch {
          setError(
            'Unable to load the latest version. The task may have been deleted.',
          );
        }
      } else {
        const message = isAxiosError(failure)
          ? failure.response?.data?.message
          : null;
        setError(
          Array.isArray(message)
            ? message.join(' ')
            : message || 'Unable to save the task change.',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = async (data: TaskFormData) => {
    if (!taskId) {
      setBusy(true);
      setError('');
      try {
        await mutations.create.mutateAsync({
          ...data,
          assigneeId: data.assigneeId || undefined,
          dueDate: data.dueDate || undefined,
        });
        close();
      } catch (failure) {
        const message = isAxiosError(failure)
          ? failure.response?.data?.message
          : null;
        setError(
          Array.isArray(message)
            ? message.join(' ')
            : message || 'Unable to create the task.',
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!base) return;
    const baseline = {
      title: base.title,
      description: base.description ?? '',
      status: base.status,
      priority: base.priority,
      assigneeId: base.assigneeId ?? '',
      dueDate: base.dueDate?.slice(0, 10) ?? '',
      estimatedDuration: base.estimatedDuration ?? 1,
    };
    const patch = Object.fromEntries(
      (Object.keys(baseline) as Array<keyof typeof baseline>)
        .filter((key) => (data[key] ?? '') !== baseline[key])
        .map((key) => [
          key,
          key === 'assigneeId' || key === 'dueDate'
            ? data[key] || null
            : key === 'estimatedDuration'
              ? Math.max(1, Number(data[key]) || 1)
              : data[key],
        ]),
    ) as Change;
    if (!Object.keys(patch).length) {
      close();
      return;
    }
    await execute({ kind: 'update', patch }, base.version);
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="task-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      className="card max-h-[90vh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto text-foreground backdrop:bg-black/40"
    >
      <div className="mb-5 flex items-center justify-between gap-2">
        <h2 id="task-dialog-title" className="text-xl font-semibold">
          {taskId ? 'Task details' : 'Create task'}
        </h2>
        <button className="btn-ghost" onClick={close} disabled={busy}>
          Close
        </button>
      </div>
      {taskId && isPending && !base && <p>Loading task...</p>}
      {taskId && isError && (
        <p role="alert">
          This task could not be loaded. It may have been deleted or you no
          longer have access.
        </p>
      )}
      {error && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error}
        </p>
      )}
      {conflict && (
        <section
          className="mb-4 rounded border p-4"
          aria-label="Review conflict"
        >
          <h3 className="font-semibold">
            This task changed while you were editing
          </h3>
          <p className="mt-2 text-sm">
            Latest version: {conflict.latest.title},{' '}
            {conflict.latest.status.replaceAll('_', ' ')}.
          </p>
          {conflict.operation.kind === 'update' && (
            <table className="mt-2 w-full table-fixed text-left text-sm">
              <thead>
                <tr>
                  <th>Field</th>
                  <th>Latest</th>
                  <th>Your change</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(conflict.operation.patch).map(
                  ([field, value]) => {
                    const display = (input: unknown) =>
                      field === 'assigneeId'
                        ? (members.find(
                            ({ user: member }) => member.id === input,
                          )?.user.name ?? label(input))
                        : field === 'dueDate' && typeof input === 'string'
                          ? input.slice(0, 10)
                          : label(input);
                    return (
                      <tr key={field}>
                        <td>{field}</td>
                        <td className="break-words">
                          {display(conflict.latest[field as keyof Task])}
                        </td>
                        <td className="break-words">{display(value)}</td>
                      </tr>
                    );
                  },
                )}
              </tbody>
            </table>
          )}
          <div className="mt-3 flex gap-2">
            <button
              className="btn-ghost"
              disabled={busy}
              onClick={() => {
                setBase(conflict.latest);
                setConflict(undefined);
                setFormKey(formKey + 1);
              }}
            >
              Use latest
            </button>
            <button
              className="btn-primary"
              disabled={busy}
              onClick={() =>
                void execute(conflict.operation, conflict.latest.version)
              }
            >
              {conflict.operation.kind === 'delete'
                ? 'Delete latest version'
                : 'Reapply my changes'}
            </button>
          </div>
        </section>
      )}
      {(!taskId || base) && (
        <fieldset disabled={busy || !!conflict || isError}>
          <TaskForm
            key={formKey}
            task={base}
            initialStatus={status}
            members={members}
            onCancel={close}
            onSubmit={submit}
          />
        </fieldset>
      )}
      {base &&
        !isError &&
        (admin || base.createdById === user?.id) &&
        !conflict && (
          <div className="mt-4">
            {confirm ? (
              <div className="flex flex-wrap items-center gap-2 rounded border border-destructive p-3">
                <p className="text-sm">Delete this task and its comments?</p>
                <button
                  className="btn-ghost"
                  disabled={busy}
                  onClick={() => setConfirm(false)}
                >
                  Keep task
                </button>
                <button
                  className="btn-ghost text-destructive"
                  disabled={busy}
                  onClick={() => void execute({ kind: 'delete' }, base.version)}
                >
                  Confirm deletion
                </button>
              </div>
            ) : (
              <button
                className="btn-ghost text-destructive"
                disabled={busy}
                onClick={() => setConfirm(true)}
              >
                Delete task
              </button>
            )}
          </div>
        )}
      {taskId && base && !isError && scheduleInfo && (
        <section className="mt-5 rounded-lg border bg-muted/30 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Scheduling & Dependencies</h3>
            <Link
              href={`/dashboard/workspaces/${workspaceId}/planner`}
              className="font-medium text-primary hover:underline"
            >
              Open Project Planner
            </Link>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div>
              <span className="text-muted-foreground">Forecast Start</span>
              <p className="font-medium">{scheduleInfo.forecastStartDate.slice(0, 10)}</p>
            </div>
            <div>
              <span className="text-muted-foreground">Forecast End</span>
              <p className="font-medium">{scheduleInfo.forecastEndDate.slice(0, 10)}</p>
            </div>
            <div>
              <span className="text-muted-foreground">Slack</span>
              <p className="font-medium">
                {scheduleInfo.totalSlack}d {scheduleInfo.isCritical ? '(Critical)' : ''}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">Risk Score</span>
              <p className="font-medium">
                {scheduleInfo.risk.score}/100 ({scheduleInfo.risk.category})
              </p>
            </div>
          </div>
          {scheduleInfo.blockingStatus.isBlocked && (
            <p className="mt-2 rounded bg-amber-500/15 px-2 py-1 text-amber-800 dark:text-amber-200">
              Blocked: {scheduleInfo.blockingStatus.reasons.join(' · ')}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select
              className="input w-auto flex-1 py-1 text-xs"
              value={newPredId}
              onChange={(e) => setNewPredId(e.target.value)}
            >
              <option value="">Add predecessor task...</option>
              {(schedulePayload?.schedule.tasks ?? [])
                .filter(
                  (t) =>
                    t.taskId !== taskId &&
                    !scheduleInfo.predecessorIds.includes(t.taskId),
                )
                .map((t) => (
                  <option key={t.taskId} value={t.taskId}>
                    {t.title}
                  </option>
                ))}
            </select>
            <button
              type="button"
              disabled={!newPredId || schedMutations.createDependency.isPending}
              className="btn-primary py-1 text-xs"
              onClick={async () => {
                setError('');
                try {
                  await schedMutations.createDependency.mutateAsync({
                    predecessorId: newPredId,
                    successorId: taskId,
                    expectedScheduleRevision: schedulePayload?.scheduleRevision,
                  });
                  setNewPredId('');
                } catch (err) {
                  const msg = isAxiosError(err) ? err.response?.data?.message : null;
                  setError(
                    Array.isArray(msg)
                      ? msg.join(' ')
                      : msg || 'Could not add dependency.',
                  );
                }
              }}
            >
              Add Predecessor
            </button>
          </div>
        </section>
      )}
      {taskId && base && !isError && (
        <CommentsPanel
          workspaceId={workspaceId}
          taskId={taskId}
          members={members}
          admin={admin}
        />
      )}
    </dialog>
  );
}
