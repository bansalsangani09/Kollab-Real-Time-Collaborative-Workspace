'use client';

import { AlertTriangle, Info, ShieldAlert } from 'lucide-react';
import type { ComputedScheduleResult } from '@/types/scheduling';

function categoryStyle(cat: string) {
  switch (cat) {
    case 'CRITICAL':
      return 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30';
    case 'HIGH':
      return 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30';
    case 'MEDIUM':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    default:
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  }
}

export function RiskDashboardView({
  schedule,
}: {
  schedule: ComputedScheduleResult;
}) {
  const { riskSummary } = schedule;
  const taskMap = new Map(schedule.tasks.map((t) => [t.taskId, t]));

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-xs text-muted-foreground">
        <Info size={16} className="mt-0.5 shrink-0 text-primary" />
        <p>{riskSummary.disclaimer}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <p className="text-xs font-medium text-muted-foreground">
            Overall Project Heuristic Risk
          </p>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-3xl font-bold">{riskSummary.overallScore}</span>
            <span className="text-sm text-muted-foreground">/ 100</span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${categoryStyle(riskSummary.overallCategory)}`}
            >
              {riskSummary.overallCategory}
            </span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {riskSummary.immediateAttentionTaskIds.length} task(s) need immediate attention ·{' '}
            {riskSummary.deadlineRiskTaskIds.length} forecast to exceed deadline.
          </p>
        </div>

        <div className="card">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert size={16} className="text-amber-600" />
            Major Bottlenecks (Downstream Impact)
          </h3>
          {riskSummary.bottlenecks.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              No active downstream bottlenecks detected.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-xs">
              {riskSummary.bottlenecks.map((b) => (
                <li
                  key={b.taskId}
                  className="flex items-center justify-between rounded bg-muted/50 px-3 py-1.5"
                >
                  <span className="font-medium">
                    {b.title}
                    {b.isCritical && (
                      <span className="ml-1.5 text-[10px] font-semibold text-red-600">
                        (Critical)
                      </span>
                    )}
                  </span>
                  <span className="text-muted-foreground">
                    Blocks {b.downstreamCount} downstream
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {riskSummary.tasks.map((r) => (
          <div key={r.taskId} className="card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {r.category === 'CRITICAL' || r.category === 'HIGH' ? (
                  <AlertTriangle size={16} className="text-red-500" />
                ) : null}
                <h4 className="font-semibold">{r.title}</h4>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${categoryStyle(r.category)}`}
                >
                  {r.category} · {r.score}/100
                </span>
              </div>
              <div className="text-xs text-muted-foreground">
                Slack: {r.totalSlack}d · Downstream impact: {r.downstreamImpactCount}
              </div>
            </div>

            <div className="mt-3 grid gap-3 text-xs md:grid-cols-2">
              <div>
                <p className="font-semibold text-foreground">Risk factors</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                  {r.factors.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
                {r.blockingPredecessorIds.length > 0 && (
                  <p className="mt-2 text-amber-700 dark:text-amber-300">
                    Blockers:{' '}
                    {r.blockingPredecessorIds
                      .map((id) => taskMap.get(id)?.title ?? id)
                      .join(', ')}
                  </p>
                )}
              </div>
              {r.recommendedActions.length > 0 && (
                <div>
                  <p className="font-semibold text-foreground">
                    Recommended actions
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                    {r.recommendedActions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
