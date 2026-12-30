'use client';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, Calendar, GripVertical, Lock, MoreHorizontal } from 'lucide-react';
import type { Task } from '@/types/task';
import type { ComputedTaskSchedule } from '@/types/scheduling';
import { MemberAvatar } from '@/components/workspaces/member-avatar';
export function TaskCard({
  task,
  scheduleInfo,
  onClick,
}: {
  task: Task;
  scheduleInfo?: ComputedTaskSchedule;
  onClick: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: task.version === 0 });
  const overdue =
    task.dueDate &&
    new Date(task.dueDate) < new Date() &&
    task.status !== 'DONE';
  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`card cursor-pointer p-4 ${isDragging ? 'opacity-30' : ''}`}
      onClick={onClick}
    >
      <div className="flex items-start gap-2">
        <button
          aria-label="Drag task"
          className="mt-0.5 text-muted-foreground"
          {...attributes}
          {...listeners}
          onClick={(event) => event.stopPropagation()}
        >
          <GripVertical size={16} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-medium">
              <button
                type="button"
                className="text-left"
                disabled={!task.version}
                onClick={(event) => {
                  event.stopPropagation();
                  onClick();
                }}
              >
                {task.title}
              </button>
            </h3>
            <MoreHorizontal
              size={16}
              className="shrink-0 text-muted-foreground"
            />
          </div>
          {task.description && (
            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
              {task.description}
            </p>
          )}
          {scheduleInfo && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              {scheduleInfo.isCritical && task.status !== 'DONE' && (
                <span className="inline-flex items-center gap-0.5 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                  <AlertTriangle size={10} /> Critical
                </span>
              )}
              {scheduleInfo.blockingStatus.isBlocked && (
                <span
                  title={scheduleInfo.blockingStatus.reasons.join(' | ')}
                  className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300"
                >
                  <Lock size={10} /> Blocked
                </span>
              )}
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {scheduleInfo.effectiveDuration}d
              </span>
              {scheduleInfo.blockingStatus.exceedsDeadline && (
                <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                  Deadline risk
                </span>
              )}
            </div>
          )}
          <div className="mt-3 flex items-center justify-between gap-2">
            <span
              className={`rounded px-2 py-0.5 text-[10px] font-semibold ${task.priority === 'URGENT' ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary'}`}
            >
              {task.priority}
            </span>
            {task.assignee ? (
              <MemberAvatar
                member={task.assignee}
                workspaceId={task.workspaceId}
              />
            ) : (
              <span className="text-xs text-muted-foreground">Unassigned</span>
            )}
          </div>
          {task.dueDate && (
            <p
              className={`mt-2 flex items-center gap-1 text-xs ${overdue ? 'font-medium text-destructive' : 'text-muted-foreground'}`}
            >
              <Calendar size={12} />
              {overdue ? 'Overdue · ' : ''}
              {new Date(task.dueDate).toLocaleDateString()}
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
