'use client';

import { useMemo, useState } from 'react';
import { isAxiosError } from 'axios';
import { Play, RotateCcw, Check, Trash2, GitBranch, GanttChart } from 'lucide-react';
import type {
  ComputedTaskSchedule,
  DependencyEdgeItem,
  SimulationAdjustment,
  SimulationResponse,
} from '@/types/scheduling';
import { GanttChartView } from './gantt-chart';
import { DependencyGraphView } from './dependency-graph';

export function WhatIfSimulatorView({
  tasks,
  edges,
  projectStartDate,
  scheduleRevision,
  onSimulate,
  onApply,
}: {
  tasks: ComputedTaskSchedule[];
  edges: DependencyEdgeItem[];
  projectStartDate: string;
  scheduleRevision: number;
  onSimulate: (adj: SimulationAdjustment) => Promise<SimulationResponse>;
  onApply: (
    adj: SimulationAdjustment & { expectedScheduleRevision: number },
  ) => Promise<void>;
}) {
  const [selectedTaskId, setSelectedTaskId] = useState(tasks[0]?.taskId ?? '');
  const [durationOverrides, setDurationOverrides] = useState<Record<string, number>>({});
  const [delayDays, setDelayDays] = useState<Record<string, number>>({});
  const [simStartDate, setSimStartDate] = useState('');
  const [addPredId, setAddPredId] = useState('');
  const [addSuccId, setAddSuccId] = useState('');
  const [addDependencies, setAddDependencies] = useState<
    Array<{ predecessorId: string; successorId: string }>
  >([]);
  const [removeDependencies, setRemoveDependencies] = useState<
    Array<{ predecessorId: string; successorId: string }>
  >([]);
  const [result, setResult] = useState<SimulationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'SIMULATED' | 'CURRENT'>('SIMULATED');
  const [previewKind, setPreviewKind] = useState<'GANTT' | 'GRAPH'>('GANTT');

  const selectedTask = tasks.find((t) => t.taskId === selectedTaskId);
  const taskMap = useMemo(
    () => new Map(tasks.map((t) => [t.taskId, t])),
    [tasks],
  );

  const previewHighlights = useMemo(() => {
    if (!result || !result.valid) return undefined;
    const origDurMap = new Map(
      result.originalSchedule.tasks.map((t) => [t.taskId, t.effectiveDuration]),
    );
    const changedDurationTaskIds = new Set(
      result.simulatedSchedule.tasks
        .filter((t) => origDurMap.get(t.taskId) !== t.effectiveDuration)
        .map((t) => t.taskId),
    );
    const addedEdgeKeys = new Set(
      addDependencies.map((e) => `${e.predecessorId}::${e.successorId}`),
    );
    const removedEdgeKeys = new Set(
      removeDependencies.map((e) => `${e.predecessorId}::${e.successorId}`),
    );
    return {
      affectedTaskIds: new Set(result.affectedTaskIds),
      newlyCriticalTaskIds: new Set(result.newlyCriticalTaskIds),
      changedDurationTaskIds,
      addedEdgeKeys,
      removedEdgeKeys,
    };
  }, [result, addDependencies, removeDependencies]);

  const previewEdges = useMemo<DependencyEdgeItem[]>(() => {
    if (!result || !result.valid) return edges;
    const isSimulated = scheduleMode === 'SIMULATED';
    const activeSchedule = isSimulated
      ? result.simulatedSchedule
      : result.originalSchedule;
    const criticalEdgeKeys = new Set(
      activeSchedule.criticalEdges.map(
        (e) => `${e.predecessorId}::${e.successorId}`,
      ),
    );

    const list: DependencyEdgeItem[] = edges.map((e) => ({
      ...e,
      isCritical: criticalEdgeKeys.has(`${e.predecessorId}::${e.successorId}`),
    }));

    if (isSimulated) {
      const existingKeys = new Set(
        list.map((e) => `${e.predecessorId}::${e.successorId}`),
      );
      addDependencies.forEach((e, idx) => {
        const key = `${e.predecessorId}::${e.successorId}`;
        if (!existingKeys.has(key)) {
          list.push({
            id: `sim-add-${idx}-${key}`,
            predecessorId: e.predecessorId,
            successorId: e.successorId,
            isCritical: criticalEdgeKeys.has(key),
          });
        }
      });
    }
    return list;
  }, [result, edges, scheduleMode, addDependencies]);

  const buildAdjustment = (): SimulationAdjustment => ({
    durationOverrides,
    delayDays,
    addDependencies,
    removeDependencies,
    ...(simStartDate ? { projectStartDate: simStartDate } : {}),
  });

  async function runSimulation() {
    setError(null);
    setBusy(true);
    try {
      const res = await onSimulate(buildAdjustment());
      setResult(res);
    } catch {
      setError('Failed to run simulation.');
    } finally {
      setBusy(false);
    }
  }

  async function applyChanges() {
    setError(null);
    setBusy(true);
    try {
      await onApply({
        ...buildAdjustment(),
        expectedScheduleRevision: scheduleRevision,
      });
      reset();
    } catch (err) {
      if (isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
            'Failed to apply simulation. Refresh if schedule revision changed.',
        );
      } else {
        setError('Failed to apply simulation.');
      }
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setDurationOverrides({});
    setDelayDays({});
    setSimStartDate('');
    setAddDependencies([]);
    setRemoveDependencies([]);
    setResult(null);
    setError(null);
  }

  const hasChanges =
    Object.keys(durationOverrides).length > 0 ||
    Object.keys(delayDays).length > 0 ||
    addDependencies.length > 0 ||
    removeDependencies.length > 0 ||
    Boolean(simStartDate);

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <div className="card space-y-4">
        <h2 className="text-base font-semibold">What-If Simulation Controls</h2>
        <p className="text-xs text-muted-foreground">
          Changes here are non-persistent until you click Apply Changes.
        </p>

        <label className="block text-xs font-medium">
          Simulated Project Start Date
          <input
            type="date"
            className="input mt-1"
            value={simStartDate || projectStartDate.slice(0, 10)}
            onChange={(e) => setSimStartDate(e.target.value)}
          />
        </label>

        <div className="space-y-2 rounded-lg border p-3">
          <label className="block text-xs font-medium">
            Select Task
            <select
              className="input mt-1"
              value={selectedTaskId}
              onChange={(e) => setSelectedTaskId(e.target.value)}
            >
              {tasks.map((t) => (
                <option key={t.taskId} value={t.taskId}>
                  {t.title} ({t.estimatedDuration}d)
                </option>
              ))}
            </select>
          </label>
          {selectedTask && (
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs">
                New duration (d)
                <input
                  type="number"
                  min={1}
                  className="input mt-1"
                  value={
                    durationOverrides[selectedTask.taskId] ??
                    selectedTask.estimatedDuration
                  }
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (v >= 1)
                      setDurationOverrides((prev) => ({
                        ...prev,
                        [selectedTask.taskId]: v,
                      }));
                  }}
                />
              </label>
              <label className="text-xs">
                Add delay (d)
                <input
                  type="number"
                  min={0}
                  className="input mt-1"
                  value={delayDays[selectedTask.taskId] ?? 0}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    setDelayDays((prev) => ({
                      ...prev,
                      [selectedTask.taskId]: Math.max(0, v || 0),
                    }));
                  }}
                />
              </label>
            </div>
          )}
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-xs font-medium">Add hypothetical dependency</p>
          <select
            className="input text-xs"
            value={addPredId}
            onChange={(e) => setAddPredId(e.target.value)}
          >
            <option value="">Predecessor...</option>
            {tasks.map((t) => (
              <option key={t.taskId} value={t.taskId}>
                {t.title}
              </option>
            ))}
          </select>
          <select
            className="input text-xs"
            value={addSuccId}
            onChange={(e) => setAddSuccId(e.target.value)}
          >
            <option value="">Successor...</option>
            {tasks.map((t) => (
              <option key={t.taskId} value={t.taskId}>
                {t.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-ghost w-full justify-center text-xs"
            disabled={!addPredId || !addSuccId || addPredId === addSuccId}
            onClick={() => {
              setAddDependencies((prev) => [
                ...prev,
                { predecessorId: addPredId, successorId: addSuccId },
              ]);
              setAddPredId('');
              setAddSuccId('');
            }}
          >
            Queue dependency
          </button>
          {edges.length > 0 && (
            <div className="pt-2">
              <p className="text-xs font-medium">Remove existing dependency</p>
              <div className="mt-1 max-h-28 space-y-1 overflow-y-auto">
                {edges.map((e) => {
                  const queued = removeDependencies.some(
                    (r) =>
                      r.predecessorId === e.predecessorId &&
                      r.successorId === e.successorId,
                  );
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() =>
                        setRemoveDependencies((prev) =>
                          queued
                            ? prev.filter(
                                (r) =>
                                  !(
                                    r.predecessorId === e.predecessorId &&
                                    r.successorId === e.successorId
                                  ),
                              )
                            : [
                                ...prev,
                                {
                                  predecessorId: e.predecessorId,
                                  successorId: e.successorId,
                                },
                              ],
                        )
                      }
                      className={`flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] ${
                        queued
                          ? 'bg-red-500/15 text-red-700 line-through dark:text-red-300'
                          : 'bg-muted/50'
                      }`}
                    >
                      <span className="truncate">
                        {taskMap.get(e.predecessorId)?.title} →{' '}
                        {taskMap.get(e.successorId)?.title}
                      </span>
                      <Trash2 size={11} className="shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void runSimulation()}
            className="btn-primary flex-1 justify-center text-xs"
          >
            <Play size={14} /> Run Simulation
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={reset}
            className="btn-ghost text-xs"
          >
            <RotateCcw size={14} /> Reset
          </button>
        </div>

        {hasChanges && result?.valid && (
          <div className="flex gap-2 border-t pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={reset}
              className="btn-ghost flex-1 justify-center text-xs"
            >
              Discard Changes
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void applyChanges()}
              className="btn-primary flex-1 justify-center bg-emerald-600 text-xs hover:bg-emerald-700"
            >
              <Check size={14} /> Apply Changes
            </button>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        {!result ? (
          <div className="card text-sm text-muted-foreground">
            Adjust task durations, delays, start date, or dependencies on the left and click{' '}
            <span className="font-semibold text-foreground">Run Simulation</span>{' '}
            to compare the simulated schedule against the live baseline.
          </div>
        ) : !result.valid ? (
          <div className="card border-red-500/50 bg-red-500/10 text-sm text-red-700 dark:text-red-300">
            <p className="font-semibold">Hypothetical change introduces a cycle!</p>
            <p className="mt-1">{result.cycleError?.message}</p>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="card p-4">
                <p className="text-xs text-muted-foreground">Duration Impact</p>
                <p className="mt-1 text-2xl font-bold">
                  {result.originalDurationDays}d → {result.simulatedDurationDays}d
                </p>
                <p
                  className={`text-xs font-semibold ${
                    result.durationDeltaDays > 0
                      ? 'text-red-600'
                      : result.durationDeltaDays < 0
                        ? 'text-emerald-600'
                        : 'text-muted-foreground'
                  }`}
                >
                  {result.durationDeltaDays > 0
                    ? `+${result.durationDeltaDays}d longer`
                    : result.durationDeltaDays < 0
                      ? `${result.durationDeltaDays}d shorter`
                      : 'No change'}
                </p>
              </div>
              <div className="card p-4">
                <p className="text-xs text-muted-foreground">Completion Date</p>
                <p className="mt-1 text-sm font-bold">
                  {result.originalCompletionDate.slice(0, 10)}
                </p>
                <p className="text-sm font-bold text-primary">
                  → {result.simulatedCompletionDate.slice(0, 10)}
                </p>
              </div>
              <div className="card p-4">
                <p className="text-xs text-muted-foreground">Affected Tasks</p>
                <p className="mt-1 text-2xl font-bold">
                  {result.affectedTaskIds.length}
                </p>
                <p className="text-xs text-muted-foreground">
                  {result.newlyCriticalTaskIds.length} newly critical
                </p>
              </div>
            </div>

            {result.newlyCriticalTaskIds.length > 0 && (
              <div className="card border-red-500/30 bg-red-500/5 p-4 text-xs">
                <p className="font-semibold text-red-700 dark:text-red-300">
                  Newly critical tasks
                </p>
                <p className="mt-1">
                  {result.newlyCriticalTaskIds
                    .map((id) => taskMap.get(id)?.title ?? id)
                    .join(', ')}
                </p>
              </div>
            )}

            <div className="card overflow-x-auto p-0">
              <div className="border-b px-4 py-3 text-sm font-semibold">
                Slack Changes Comparison
              </div>
              {result.slackChanges.length === 0 ? (
                <p className="p-4 text-xs text-muted-foreground">
                  No slack changes between current and simulated schedules.
                </p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b bg-muted/40">
                    <tr>
                      <th className="px-4 py-2">Task</th>
                      <th className="px-3 py-2">Original Slack</th>
                      <th className="px-3 py-2">Simulated Slack</th>
                      <th className="px-3 py-2">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {result.slackChanges.map((sc) => (
                      <tr key={sc.taskId}>
                        <td className="px-4 py-2 font-medium">{sc.title}</td>
                        <td className="px-3 py-2">{sc.originalSlack}d</td>
                        <td className="px-3 py-2">{sc.simulatedSlack}d</td>
                        <td
                          className={`px-3 py-2 font-semibold ${
                            sc.delta < 0 ? 'text-red-600' : 'text-emerald-600'
                          }`}
                        >
                          {sc.delta > 0 ? `+${sc.delta}d` : `${sc.delta}d`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Interactive Read-Only Schedule Preview */}
            <div className="card space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
                <div>
                  <h3 className="text-sm font-semibold">
                    Read-Only Schedule Preview
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Compare Current Schedule vs Simulated Schedule. Changes are not saved until you click Apply Changes.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex overflow-hidden rounded-lg border">
                    <button
                      type="button"
                      onClick={() => setScheduleMode('CURRENT')}
                      className={`px-3 py-1.5 text-xs font-medium ${
                        scheduleMode === 'CURRENT'
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-muted-foreground'
                      }`}
                    >
                      Current Schedule
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleMode('SIMULATED')}
                      className={`px-3 py-1.5 text-xs font-medium ${
                        scheduleMode === 'SIMULATED'
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-muted-foreground'
                      }`}
                    >
                      Simulated Schedule
                    </button>
                  </div>
                  <div className="inline-flex overflow-hidden rounded-lg border">
                    <button
                      type="button"
                      onClick={() => setPreviewKind('GANTT')}
                      className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium ${
                        previewKind === 'GANTT'
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-muted-foreground'
                      }`}
                    >
                      <GanttChart size={13} /> Gantt
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewKind('GRAPH')}
                      className={`flex items-center gap-1 px-3 py-1.5 text-xs font-medium ${
                        previewKind === 'GRAPH'
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-background text-muted-foreground'
                      }`}
                    >
                      <GitBranch size={13} /> Graph
                    </button>
                  </div>
                </div>
              </div>

              {(addDependencies.length > 0 || removeDependencies.length > 0) && (
                <div className="flex flex-wrap gap-2 text-[11px]">
                  {addDependencies.length > 0 && (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                      +{addDependencies.length} hypothetical edge(s) added
                    </span>
                  )}
                  {removeDependencies.length > 0 && (
                    <span className="rounded bg-rose-500/15 px-2 py-0.5 font-medium text-rose-700 dark:text-rose-300">
                      -{removeDependencies.length} edge(s) removed
                    </span>
                  )}
                </div>
              )}

              {(() => {
                const activeSchedule =
                  scheduleMode === 'SIMULATED'
                    ? result.simulatedSchedule
                    : result.originalSchedule;
                const activeHighlights =
                  scheduleMode === 'SIMULATED' ? previewHighlights : undefined;

                return previewKind === 'GANTT' ? (
                  <GanttChartView
                    tasks={activeSchedule.tasks}
                    projectStartDate={activeSchedule.projectStartDate}
                    projectDurationDays={activeSchedule.projectDurationDays}
                    targetCompletionDate={activeSchedule.targetCompletionDate}
                    readOnly
                    highlights={activeHighlights}
                  />
                ) : (
                  <DependencyGraphView
                    tasks={activeSchedule.tasks}
                    edges={previewEdges}
                    executionLevels={activeSchedule.executionLevels}
                    scheduleRevision={scheduleRevision}
                    readOnly
                    highlights={activeHighlights}
                    heightClass="h-[440px]"
                  />
                );
              })()}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
