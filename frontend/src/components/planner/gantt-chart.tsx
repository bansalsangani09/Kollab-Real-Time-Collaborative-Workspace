'use client';

import { useMemo, useState } from 'react';
import type { ComputedTaskSchedule } from '@/types/scheduling';

function addDays(baseIso: string, days: number): Date {
  const d = new Date(baseIso);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

function diffDays(targetIso: string, baseIso: string): number {
  const a = new Date(targetIso);
  const b = new Date(baseIso);
  return Math.round(
    (Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()) -
      Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate())) /
      86_400_000,
  );
}

export function GanttChartView({
  tasks,
  projectStartDate,
  projectDurationDays,
  targetCompletionDate,
  onUpdateDuration,
  readOnly = false,
  highlights,
}: {
  tasks: ComputedTaskSchedule[];
  projectStartDate: string;
  projectDurationDays: number;
  targetCompletionDate: string | null;
  onUpdateDuration?: (taskId: string, duration: number, version: number) => Promise<void>;
  readOnly?: boolean;
  highlights?: {
    affectedTaskIds?: Set<string>;
    newlyCriticalTaskIds?: Set<string>;
    changedDurationTaskIds?: Set<string>;
  };
}) {
  const [scale, setScale] = useState<'DAY' | 'WEEK'>('DAY');
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState('ALL');
  const [editing, setEditing] = useState<{ taskId: string; value: string } | null>(null);

  const assignees = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks) {
      if (t.assigneeId && t.assigneeName) map.set(t.assigneeId, t.assigneeName);
    }
    return Array.from(map.entries());
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (onlyCritical && !t.isCritical) return false;
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (assigneeFilter !== 'ALL' && t.assigneeId !== assigneeFilter) return false;
      return true;
    });
  }, [tasks, onlyCritical, statusFilter, assigneeFilter]);

  const dayWidth = scale === 'DAY' ? 36 : 16;
  const totalDays = Math.max(projectDurationDays + 4, 14);
  const timelineWidth = totalDays * dayWidth;

  const todayOffset = diffDays(new Date().toISOString(), projectStartDate);
  const targetOffset = targetCompletionDate
    ? diffDays(targetCompletionDate, projectStartDate)
    : null;

  const headers = useMemo(() => {
    const list: Array<{ index: number; label: string }> = [];
    const step = scale === 'DAY' ? 1 : 7;
    for (let i = 0; i < totalDays; i += step) {
      const date = addDays(projectStartDate, i);
      list.push({
        index: i,
        label:
          scale === 'DAY'
            ? `D${i + 1}`
            : `W${Math.floor(i / 7) + 1} (${date.toISOString().slice(5, 10)})`,
      });
    }
    return list;
  }, [totalDays, scale, projectStartDate]);

  async function saveDuration(task: ComputedTaskSchedule) {
    if (readOnly || !onUpdateDuration) return;
    if (!editing || editing.taskId !== task.taskId) return;
    const parsed = parseInt(editing.value, 10);
    setEditing(null);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed === task.estimatedDuration) {
      return;
    }
    await onUpdateDuration(task.taskId, parsed, task.version);
  }

  if (tasks.length === 0) {
    return (
      <div className="card text-center text-muted-foreground">
        No tasks available to render on the Gantt timeline.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex overflow-hidden rounded-lg border">
            <button
              type="button"
              onClick={() => setScale('DAY')}
              className={`px-3 py-1.5 text-xs font-medium ${scale === 'DAY' ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'}`}
            >
              Daily
            </button>
            <button
              type="button"
              onClick={() => setScale('WEEK')}
              className={`px-3 py-1.5 text-xs font-medium ${scale === 'WEEK' ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground'}`}
            >
              Weekly
            </button>
          </div>
          <label className="flex items-center gap-1.5 text-xs">
            <input
              type="checkbox"
              checked={onlyCritical}
              onChange={(e) => setOnlyCritical(e.target.checked)}
            />
            Critical path only
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input w-auto py-1 text-xs"
          >
            <option value="ALL">All statuses</option>
            <option value="TODO">To do</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="IN_REVIEW">In review</option>
            <option value="DONE">Done</option>
          </select>
          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="input w-auto py-1 text-xs"
          >
            <option value="ALL">All assignees</option>
            {assignees.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-4 rounded bg-red-500" /> Critical
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-4 rounded bg-blue-500" /> Normal
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-4 rounded border border-dashed border-slate-400 bg-slate-200 dark:bg-slate-700" /> Slack
          </span>
          <span className="flex items-center gap-1">
            <span className="h-3 w-0.5 bg-red-600" /> Deadline
          </span>
          {highlights && (
            <>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-4 rounded bg-fuchsia-600" /> Newly critical
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-4 rounded bg-indigo-600" /> Duration changed
              </span>
            </>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-white dark:bg-slate-900">
        <div className="min-w-[820px]">
          <div className="flex border-b bg-muted/40 text-xs font-semibold">
            <div className="sticky left-0 z-10 flex w-72 shrink-0 items-center justify-between border-r bg-muted/95 px-3 py-2 backdrop-blur">
              <span>Task</span>
              <span>Dur.</span>
            </div>
            <div className="relative flex" style={{ width: timelineWidth }}>
              {headers.map((h) => (
                <div
                  key={h.index}
                  className="shrink-0 border-r px-1 py-2 text-[10px] text-muted-foreground"
                  style={{ width: (scale === 'DAY' ? 1 : 7) * dayWidth }}
                >
                  {h.label}
                </div>
              ))}
            </div>
          </div>

          <div className="divide-y">
            {filteredTasks.map((task) => {
              const barLeft = task.earliestStart * dayWidth;
              const barWidth = Math.max(task.effectiveDuration * dayWidth, dayWidth);
              const slackWidth = task.totalSlack * dayWidth;
              const dueOffset = task.dueDate
                ? diffDays(task.dueDate, projectStartDate)
                : null;
              const isAffected = highlights?.affectedTaskIds?.has(task.taskId) ?? false;
              const isNewlyCritical = highlights?.newlyCriticalTaskIds?.has(task.taskId) ?? false;
              const isDurationChanged = highlights?.changedDurationTaskIds?.has(task.taskId) ?? false;
              const barColor = isNewlyCritical
                ? 'bg-fuchsia-600 ring-2 ring-fuchsia-400/50'
                : task.status === 'DONE'
                  ? 'bg-emerald-500'
                  : task.blockingStatus.isBlocked
                    ? 'bg-amber-500'
                    : task.isCritical
                      ? 'bg-red-500'
                      : isDurationChanged
                        ? 'bg-indigo-600'
                        : 'bg-blue-500';

              return (
                <div
                  key={task.taskId}
                  className={`flex items-center text-xs hover:bg-muted/20 ${
                    isAffected ? 'bg-blue-500/5' : ''
                  }`}
                >
                  <div className="sticky left-0 z-10 flex w-72 shrink-0 items-center justify-between gap-2 border-r bg-white/95 px-3 py-2.5 backdrop-blur dark:bg-slate-900/95">
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {task.title}
                        {isNewlyCritical && (
                          <span className="ml-1.5 rounded bg-fuchsia-600 px-1 py-0.5 text-[9px] font-bold text-white">
                            NEW CRIT
                          </span>
                        )}
                        {!isNewlyCritical && isAffected && (
                          <span className="ml-1.5 rounded bg-blue-600 px-1 py-0.5 text-[9px] font-bold text-white">
                            AFFECTED
                          </span>
                        )}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {task.forecastStartDate.slice(5, 10)} → {task.forecastEndDate.slice(5, 10)}
                        {task.dueDate ? ` · Due ${task.dueDate.slice(5, 10)}` : ''}
                      </p>
                    </div>
                    {readOnly ? (
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 text-[11px] font-semibold ${
                          isDurationChanged
                            ? 'bg-indigo-500/20 text-indigo-700 dark:text-indigo-300'
                            : 'bg-muted'
                        }`}
                      >
                        {task.estimatedDuration}d
                      </span>
                    ) : editing?.taskId === task.taskId ? (
                      <input
                        autoFocus
                        type="number"
                        min={1}
                        className="input w-14 px-1.5 py-0.5 text-xs"
                        value={editing.value}
                        onChange={(e) =>
                          setEditing({ taskId: task.taskId, value: e.target.value })
                        }
                        onBlur={() => void saveDuration(task)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void saveDuration(task);
                          if (e.key === 'Escape') setEditing(null);
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            taskId: task.taskId,
                            value: String(task.estimatedDuration),
                          })
                        }
                        title="Click to edit duration (days)"
                        className="shrink-0 rounded bg-muted px-2 py-0.5 text-[11px] font-semibold hover:bg-primary/15 hover:text-primary"
                      >
                        {task.estimatedDuration}d
                      </button>
                    )}
                  </div>

                  <div
                    className="relative h-12 shrink-0"
                    style={{ width: timelineWidth }}
                  >
                    {/* Today marker */}
                    {todayOffset >= 0 && todayOffset <= totalDays && (
                      <div
                        className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-primary/60"
                        style={{ left: todayOffset * dayWidth }}
                        title="Today (UTC)"
                      />
                    )}
                    {/* Target project completion deadline marker */}
                    {targetOffset !== null && targetOffset >= 0 && targetOffset <= totalDays && (
                      <div
                        className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-red-600/80"
                        style={{ left: targetOffset * dayWidth }}
                        title={`Project deadline: ${targetCompletionDate?.slice(0, 10)}`}
                      />
                    )}
                    {/* Slack bar */}
                    {slackWidth > 0 && task.status !== 'DONE' && (
                      <div
                        className="absolute top-3.5 h-5 rounded-r border border-dashed border-slate-400/70 bg-slate-200/70 dark:bg-slate-700/50"
                        style={{ left: barLeft + barWidth, width: slackWidth }}
                        title={`Slack: ${task.totalSlack} day(s)`}
                      />
                    )}
                    {/* Task bar */}
                    <div
                      className={`absolute top-2.5 flex h-7 items-center overflow-hidden rounded px-2 text-[10px] font-semibold text-white shadow-sm ${barColor}`}
                      style={{ left: barLeft, width: barWidth }}
                      title={`${task.title} | ES: D${task.earliestStart} EF: D${task.earliestFinish} | Slack: ${task.totalSlack}d`}
                    >
                      <span className="truncate">
                        {task.effectiveDuration}d {task.isCritical && task.status !== 'DONE' ? '• Critical' : ''}
                      </span>
                    </div>
                    {/* Task manual due date diamond */}
                    {dueOffset !== null && dueOffset >= 0 && dueOffset <= totalDays && (
                      <div
                        className="absolute top-4 h-3 w-3 -translate-x-1/2 rotate-45 border border-white bg-purple-600 shadow"
                        style={{ left: dueOffset * dayWidth }}
                        title={`Manual deadline: ${task.dueDate?.slice(0, 10)}`}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
