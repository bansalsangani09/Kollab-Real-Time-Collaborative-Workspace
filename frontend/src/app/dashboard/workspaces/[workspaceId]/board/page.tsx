'use client';

import { Suspense, useEffect, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { isAxiosError } from 'axios';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { GitBranch, Plus, Wifi, WifiOff } from 'lucide-react';
import { useAllTasks, useTaskMutations } from '@/hooks/use-tasks';
import { useMembers, useWorkspace } from '@/hooks/use-workspaces';
import { useSchedule } from '@/hooks/use-scheduling';
import { useSocket } from '@/hooks/use-socket';
import { TaskCard } from '@/components/kanban/task-card-v2';
import { TaskDialog } from '@/components/tasks/task-dialog';
import { OnlineMembers } from '@/components/workspaces/member-avatar';
import { taskService } from '@/services/task.service';
import type { Task, TaskStatus } from '@/types/task';
import type { ComputedTaskSchedule } from '@/types/scheduling';

const columns: { id: TaskStatus; label: string }[] = [
  { id: 'TODO', label: 'To do' },
  { id: 'IN_PROGRESS', label: 'In progress' },
  { id: 'IN_REVIEW', label: 'In review' },
  { id: 'DONE', label: 'Done' },
];

function Column({
  column,
  tasks,
  scheduleMap,
  open,
  create,
}: {
  column: (typeof columns)[number];
  tasks: Task[];
  scheduleMap: Map<string, ComputedTaskSchedule>;
  open: (id: string) => void;
  create: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  return (
    <section
      ref={setNodeRef}
      className={`min-h-40 min-w-[250px] rounded-xl bg-muted/50 p-3 ${isOver ? 'ring-1 ring-primary' : ''}`}
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">
          {column.label}{' '}
          <span className="ml-1 text-xs text-muted-foreground">
            {tasks.length}
          </span>
        </h2>
        <button
          aria-label={`Add task to ${column.label}`}
          className="btn-ghost p-1.5"
          onClick={create}
        >
          <Plus size={16} />
        </button>
      </div>
      <SortableContext
        items={tasks.map((task) => task.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="min-h-28 space-y-3">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              scheduleInfo={scheduleMap.get(task.id)}
              onClick={() => {
                if (task.version) open(task.id);
              }}
            />
          ))}
        </div>
      </SortableContext>
    </section>
  );
}

function Board() {
  const workspaceId = String(useParams().workspaceId);
  const router = useRouter();
  const taskParam = useSearchParams().get('task');
  const { data: workspace } = useWorkspace(workspaceId);
  const { data: members = [] } = useMembers(workspaceId);
  const { data: schedulePayload } = useSchedule(workspaceId);
  const scheduleMap = new Map(
    (schedulePayload?.schedule.tasks ?? []).map((t) => [t.taskId, t]),
  );
  const {
    data: tasks = [],
    isLoading,
    isError,
    refetch,
  } = useAllTasks(workspaceId);
  const { move } = useTaskMutations(workspaceId);
  const { connected } = useSocket();
  const [active, setActive] = useState<Task>();
  const [dialog, setDialog] = useState<{
    taskId?: string;
    status?: TaskStatus;
  } | null>(null);
  const [conflict, setConflict] = useState<{
    latest: Task;
    status: TaskStatus;
    position: number;
  }>();
  const [error, setError] = useState('');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  useEffect(() => {
    setDialog(taskParam ? { taskId: taskParam } : null);
  }, [taskParam, workspaceId]);
  const columnTasks = (status: TaskStatus) =>
    tasks
      .filter((task) => task.status === status)
      .sort((a, b) => a.position - b.position);

  async function moveTask(task: Task, status: TaskStatus, position: number) {
    setError('');
    try {
      await move.mutateAsync({
        taskId: task.id,
        data: { status, position, version: task.version },
      });
      setConflict(undefined);
    } catch (failure) {
      if (isAxiosError(failure) && failure.response?.status === 409) {
        try {
          const { data: latest } = await taskService.get(workspaceId, task.id);
          setConflict({ latest, status, position });
          return;
        } catch {
          setConflict(undefined);
        }
      }
      if (isAxiosError(failure) && failure.response?.status === 400) {
        const msg = failure.response.data?.message;
        setError(
          Array.isArray(msg)
            ? msg.join(' ')
            : msg || 'Cannot move task because of incomplete predecessors.',
        );
        return;
      }
      setError('Could not move this task. Reload the board and try again.');
    }
  }

  function onDragEnd({ active: dragged, over }: DragEndEvent) {
    setActive(undefined);
    if (!over || dragged.id === over.id || move.isPending || conflict) return;
    const task = tasks.find(({ id }) => id === dragged.id);
    const destination = tasks.find(({ id }) => id === over.id);
    const status =
      columns.find(({ id }) => id === over.id)?.id ?? destination?.status;
    if (!task?.version || !status) return;
    const target = columnTasks(status);
    const index = destination
      ? target.findIndex(({ id }) => id === destination.id)
      : target.filter(({ id }) => id !== task.id).length;
    if (index >= 0) void moveTask(task, status, index * 1000);
  }

  if (isLoading) return <div className="card">Loading board...</div>;
  if (isError)
    return (
      <div className="card">
        Unable to load tasks.{' '}
        <button className="text-primary" onClick={() => void refetch()}>
          Retry
        </button>
      </div>
    );
  return (
    <div className="mx-auto max-w-[1600px]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{workspace?.name ?? 'Workspace'}</p>
          <h1 className="mt-2 text-3xl font-bold">Kanban board</h1>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href={`/dashboard/workspaces/${workspaceId}/planner`}
            className="btn-ghost text-xs"
          >
            <GitBranch size={14} /> Project Planner
          </Link>
          <OnlineMembers members={members} workspaceId={workspaceId} />
        </div>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {connected ? (
            <>
              <Wifi size={14} /> Live
            </>
          ) : (
            <>
              <WifiOff size={14} /> Offline
            </>
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="mb-2 text-destructive">
          {error}
        </p>
      )}
      {conflict && (
        <section className="card mb-4">
          <p className="font-semibold">Review concurrent move</p>
          <p>
            {conflict.latest.title} is now in{' '}
            {
              columns.find((column) => column.id === conflict.latest.status)
                ?.label
            }
            , position {Math.floor(conflict.latest.position / 1000) + 1}.
          </p>
          <p>
            Your move:{' '}
            {columns.find((column) => column.id === conflict.status)?.label},
            position {Math.floor(conflict.position / 1000) + 1}.
          </p>
          <button
            className="btn-ghost"
            disabled={move.isPending}
            onClick={() => setConflict(undefined)}
          >
            Keep latest
          </button>
          <button
            className="btn-primary"
            disabled={move.isPending}
            onClick={() =>
              void moveTask(conflict.latest, conflict.status, conflict.position)
            }
          >
            Reapply move
          </button>
        </section>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active: task }) =>
          setActive(tasks.find(({ id }) => id === task.id))
        }
        onDragEnd={onDragEnd}
        onDragCancel={() => setActive(undefined)}
      >
        <div className="grid gap-4 overflow-x-auto pb-4 lg:grid-cols-4">
          {columns.map((column) => (
            <Column
              key={column.id}
              column={column}
              tasks={columnTasks(column.id)}
              scheduleMap={scheduleMap}
              open={(id) => setDialog({ taskId: id })}
              create={() => setDialog({ status: column.id })}
            />
          ))}
        </div>
        <DragOverlay>
          {active && <div className="card p-4">{active.title}</div>}
        </DragOverlay>
      </DndContext>
      {dialog && (
        <TaskDialog
          key={dialog.taskId ?? 'new'}
          workspaceId={workspaceId}
          {...dialog}
          members={members}
          admin={workspace?.currentUserRole === 'ADMIN'}
          close={() => {
            setDialog(null);
            if (taskParam)
              router.replace(`/dashboard/workspaces/${workspaceId}/board`, {
                scroll: false,
              });
          }}
        />
      )}
    </div>
  );
}

export default function BoardPage() {
  return (
    <Suspense fallback={<div className="card">Loading board...</div>}>
      <Board />
    </Suspense>
  );
}
