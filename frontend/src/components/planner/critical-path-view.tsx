'use client';

import { ArrowRight } from 'lucide-react';
import type { ComputedScheduleResult } from '@/types/scheduling';

export function CriticalPathView({
  schedule,
}: {
  schedule: ComputedScheduleResult;
}) {
  const taskMap = new Map(schedule.tasks.map((t) => [t.taskId, t]));
  const criticalTasks = schedule.tasks.filter((t) => t.isCritical);

  return (
    <div className="space-y-6">
      <div className="card">
        <h2 className="text-lg font-semibold">Representative Critical Path(s)</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Tasks with zero total slack determine the minimum project duration of{' '}
          <span className="font-semibold text-foreground">
            {schedule.projectDurationDays} day(s)
          </span>
          . Estimated completion:{' '}
          <span className="font-semibold text-foreground">
            {schedule.estimatedCompletionDate.slice(0, 10)}
          </span>
          .
        </p>

        {schedule.representativeCriticalPaths.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No critical paths identified yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {schedule.representativeCriticalPaths.map((path, pIdx) => (
              <div
                key={pIdx}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/5 p-3"
              >
                <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  Path {pIdx + 1}
                </span>
                {path.map((taskId, i) => {
                  const task = taskMap.get(taskId);
                  return (
                    <div key={taskId} className="flex items-center gap-2">
                      <span className="rounded-md border border-red-500/40 bg-white px-2.5 py-1 text-xs font-medium dark:bg-slate-900">
                        {task?.title ?? taskId}{' '}
                        <span className="text-muted-foreground">
                          ({task?.effectiveDuration ?? 1}d)
                        </span>
                      </span>
                      {i < path.length - 1 && (
                        <ArrowRight size={14} className="text-red-500" />
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card overflow-x-auto p-0">
        <div className="border-b px-6 py-4">
          <h3 className="font-semibold">
            Critical Path Method (CPM) Schedule Table
          </h3>
          <p className="text-xs text-muted-foreground">
            {criticalTasks.length} critical task(s) out of {schedule.tasks.length} total.
          </p>
        </div>
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b bg-muted/40 text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Task</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Duration</th>
              <th className="px-3 py-3">ES</th>
              <th className="px-3 py-3">EF</th>
              <th className="px-3 py-3">LS</th>
              <th className="px-3 py-3">LF</th>
              <th className="px-3 py-3">Total Slack</th>
              <th className="px-3 py-3">Forecast End</th>
              <th className="px-3 py-3">Deadline Variance</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {schedule.tasks.map((task) => (
              <tr
                key={task.taskId}
                className={task.isCritical ? 'bg-red-500/5' : undefined}
              >
                <td className="px-4 py-2.5 font-medium">
                  {task.title}
                  {task.isCritical && (
                    <span className="ml-2 rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
                      CRITICAL
                    </span>
                  )}
                </td>
                <td className="px-3 py-2.5">{task.status.replace('_', ' ')}</td>
                <td className="px-3 py-2.5">{task.effectiveDuration}d</td>
                <td className="px-3 py-2.5">D{task.earliestStart}</td>
                <td className="px-3 py-2.5">D{task.earliestFinish}</td>
                <td className="px-3 py-2.5">D{task.latestStart}</td>
                <td className="px-3 py-2.5">D{task.latestFinish}</td>
                <td className={`px-3 py-2.5 font-semibold ${task.totalSlack === 0 ? 'text-red-600 dark:text-red-400' : ''}`}>
                  {task.totalSlack}d
                </td>
                <td className="px-3 py-2.5">
                  {task.forecastEndDate.slice(0, 10)}
                </td>
                <td className="px-3 py-2.5">
                  {task.deadlineVarianceDays === null ? (
                    <span className="text-muted-foreground">—</span>
                  ) : task.deadlineVarianceDays < 0 ? (
                    <span className="font-semibold text-red-600 dark:text-red-400">
                      {task.deadlineVarianceDays}d late
                    </span>
                  ) : (
                    <span className="text-emerald-600 dark:text-emerald-400">
                      +{task.deadlineVarianceDays}d buffer
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
