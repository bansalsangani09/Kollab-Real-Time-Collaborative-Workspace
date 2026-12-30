'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  GitBranch,
  GanttChart,
  Info,
  Lock,
  RefreshCw,
  SlidersHorizontal,
  Settings2,
} from 'lucide-react';
import { useWorkspace } from '@/hooks/use-workspaces';
import {
  useSchedule,
  useScheduleGraph,
  useSchedulingMutations,
} from '@/hooks/use-scheduling';
import { DependencyGraphView } from '@/components/planner/dependency-graph';
import { GanttChartView } from '@/components/planner/gantt-chart';
import { CriticalPathView } from '@/components/planner/critical-path-view';
import { RiskDashboardView } from '@/components/planner/risk-dashboard';
import { WhatIfSimulatorView } from '@/components/planner/what-if-simulator';

type PlannerTab = 'GRAPH' | 'GANTT' | 'CRITICAL' | 'RISK' | 'SIMULATE';

export default function ProjectPlannerPage() {
  const workspaceId = String(useParams().workspaceId);
  const { data: workspace } = useWorkspace(workspaceId);
  const isAdmin = workspace?.currentUserRole === 'ADMIN';

  const {
    data: schedulePayload,
    isLoading,
    isError,
    refetch,
  } = useSchedule(workspaceId);
  const { data: graphPayload } = useScheduleGraph(workspaceId);
  const mutations = useSchedulingMutations(workspaceId);

  const [tab, setTab] = useState<PlannerTab>('GRAPH');
  const [showConfig, setShowConfig] = useState(false);
  const [startDateInput, setStartDateInput] = useState('');
  const [targetDateInput, setTargetDateInput] = useState('');
  const [configMessage, setConfigMessage] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-64 animate-pulse rounded-lg bg-muted" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
        <div className="h-96 animate-pulse rounded-xl bg-muted" />
      </div>
    );
  }

  if (isError || !schedulePayload) {
    return (
      <div className="card">
        <p className="font-semibold text-destructive">
          Unable to load the project schedule.
        </p>
        <button className="btn-primary mt-3" onClick={() => void refetch()}>
          Retry
        </button>
      </div>
    );
  }

  const { schedule, scheduleRevision } = schedulePayload;
  const highRiskCount = schedule.riskSummary.tasks.filter(
    (t) => t.category === 'HIGH' || t.category === 'CRITICAL',
  ).length;

  const tabs: Array<{ id: PlannerTab; label: string; icon: typeof GitBranch }> = [
    { id: 'GRAPH', label: 'Dependency Graph', icon: GitBranch },
    { id: 'GANTT', label: 'Gantt Timeline', icon: GanttChart },
    { id: 'CRITICAL', label: 'Critical Path', icon: CalendarClock },
    { id: 'RISK', label: 'Risk Analysis', icon: Activity },
    { id: 'SIMULATE', label: 'What-if Simulation', icon: SlidersHorizontal },
  ];

  async function saveConfig() {
    setConfigMessage(null);
    await mutations.updateConfig.mutateAsync({
      projectStartDate: startDateInput || null,
      targetCompletionDate: targetDateInput || null,
      expectedScheduleRevision: scheduleRevision,
    });
    setConfigMessage('Scheduling configuration updated and recalculated.');
    setShowConfig(false);
  }

  return (
    <div className="mx-auto max-w-[1600px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{workspace?.name ?? 'Workspace'}</p>
          <h1 className="mt-1 text-3xl font-bold">Project Planner</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            DAG-based dependency scheduling, Critical Path Method (CPM), risk analysis, and what-if simulation · Revision #{scheduleRevision}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/dashboard/workspaces/${workspaceId}/board`}
            className="btn-ghost text-xs"
          >
            Kanban Board
          </Link>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setStartDateInput(schedule.projectStartDate.slice(0, 10));
                setTargetDateInput(
                  schedule.targetCompletionDate?.slice(0, 10) ?? '',
                );
                setShowConfig((prev) => !prev);
              }}
              className="btn-ghost text-xs"
            >
              <Settings2 size={14} /> Schedule Config
            </button>
          )}
          <button
            type="button"
            disabled={mutations.recalculate.isPending}
            onClick={() => void mutations.recalculate.mutateAsync(scheduleRevision)}
            className="btn-primary text-xs"
          >
            <RefreshCw
              size={14}
              className={mutations.recalculate.isPending ? 'animate-spin' : ''}
            />
            Recalculate
          </button>
        </div>
      </div>

      {configMessage && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {configMessage}
        </div>
      )}

      {showConfig && isAdmin && (
        <div className="card flex flex-wrap items-end gap-4">
          <label className="text-xs font-medium">
            Project Start Date (UTC)
            <input
              type="date"
              className="input mt-1"
              value={startDateInput}
              onChange={(e) => setStartDateInput(e.target.value)}
            />
          </label>
          <label className="text-xs font-medium">
            Target Completion Date (UTC)
            <input
              type="date"
              className="input mt-1"
              value={targetDateInput}
              onChange={(e) => setTargetDateInput(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={mutations.updateConfig.isPending}
            onClick={() => void saveConfig()}
            className="btn-primary text-xs"
          >
            Save & Recalculate
          </button>
          <button
            type="button"
            onClick={() => setShowConfig(false)}
            className="btn-ghost text-xs"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div className="card p-4">
          <p className="text-xs text-muted-foreground">Total Duration</p>
          <p className="mt-1 text-2xl font-bold">{schedule.projectDurationDays}d</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-muted-foreground">Est. Completion</p>
          <p className="mt-1 text-lg font-bold">
            {schedule.estimatedCompletionDate.slice(0, 10)}
          </p>
        </div>
        <div className="card p-4">
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <AlertTriangle size={12} className="text-red-500" /> Critical Tasks
          </p>
          <p className="mt-1 text-2xl font-bold text-red-600 dark:text-red-400">
            {schedule.criticalTaskIds.length}
          </p>
        </div>
        <div className="card p-4">
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Lock size={12} className="text-amber-500" /> Blocked Tasks
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400">
            {schedule.blockedTaskIds.length}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-muted-foreground">High-Risk Tasks</p>
          <p className="mt-1 text-2xl font-bold text-orange-600 dark:text-orange-400">
            {highRiskCount}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-muted-foreground">Deadline Variance</p>
          <p
            className={`mt-1 text-2xl font-bold ${
              schedule.projectDeadlineVarianceDays === null
                ? 'text-muted-foreground'
                : schedule.projectDeadlineVarianceDays < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {schedule.projectDeadlineVarianceDays === null
              ? '—'
              : schedule.projectDeadlineVarianceDays < 0
                ? `${schedule.projectDeadlineVarianceDays}d`
                : `+${schedule.projectDeadlineVarianceDays}d`}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                active
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon size={15} />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Active View */}
      <div>
        {tab === 'GRAPH' && (
          <DependencyGraphView
            tasks={schedule.tasks}
            edges={graphPayload?.edges ?? []}
            executionLevels={schedule.executionLevels}
            scheduleRevision={scheduleRevision}
            onCreateDependency={async (predecessorId, successorId, expectedScheduleRevision) => {
              await mutations.createDependency.mutateAsync({
                predecessorId,
                successorId,
                expectedScheduleRevision,
              });
            }}
            onDeleteDependency={async (dependencyId) => {
              await mutations.removeDependency.mutateAsync(dependencyId);
            }}
          />
        )}

        {tab === 'GANTT' && (
          <GanttChartView
            tasks={schedule.tasks}
            projectStartDate={schedule.projectStartDate}
            projectDurationDays={schedule.projectDurationDays}
            targetCompletionDate={schedule.targetCompletionDate}
            onUpdateDuration={async (taskId, estimatedDuration, version) => {
              await mutations.updateDuration.mutateAsync({
                taskId,
                estimatedDuration,
                version,
              });
            }}
          />
        )}

        {tab === 'CRITICAL' && <CriticalPathView schedule={schedule} />}

        {tab === 'RISK' && <RiskDashboardView schedule={schedule} />}

        {tab === 'SIMULATE' && (
          <WhatIfSimulatorView
            tasks={schedule.tasks}
            edges={graphPayload?.edges ?? []}
            projectStartDate={schedule.projectStartDate}
            scheduleRevision={scheduleRevision}
            onSimulate={async (adj) =>
              (await mutations.simulate.mutateAsync(adj)).data
            }
            onApply={async (adj) => {
              await mutations.applySimulation.mutateAsync(adj);
            }}
          />
        )}
      </div>

      {/* Scheduling Assumptions Footer */}
      <footer className="flex items-start gap-2 rounded-xl border bg-muted/30 p-4 text-xs text-muted-foreground">
        <Info size={14} className="mt-0.5 shrink-0 text-primary" />
        <div>
          <span className="font-semibold text-foreground">
            Scheduling Assumptions:{' '}
          </span>
          {schedule.assumptions.join(' · ')}
        </div>
      </footer>
    </div>
  );
}
