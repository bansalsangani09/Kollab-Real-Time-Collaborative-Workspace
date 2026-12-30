'use client';

import { useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  type Node,
  type Edge,
  type Connection,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { isAxiosError } from 'axios';
import { AlertTriangle, CheckCircle2, Lock, Search, Trash2, X } from 'lucide-react';
import type {
  ComputedTaskSchedule,
  DependencyEdgeItem,
} from '@/types/scheduling';

type SimulationHighlights = {
  affectedTaskIds?: Set<string>;
  newlyCriticalTaskIds?: Set<string>;
  changedDurationTaskIds?: Set<string>;
  addedEdgeKeys?: Set<string>;
  removedEdgeKeys?: Set<string>;
};

type TaskNodeData = {
  task: ComputedTaskSchedule;
  dimmed: boolean;
  isAffected: boolean;
  isNewlyCritical: boolean;
  isDurationChanged: boolean;
  onSelect: (taskId: string) => void;
};

function riskBadgeClass(category: string) {
  switch (category) {
    case 'CRITICAL':
      return 'bg-red-500/15 text-red-700 dark:text-red-300';
    case 'HIGH':
      return 'bg-orange-500/15 text-orange-700 dark:text-orange-300';
    case 'MEDIUM':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
    default:
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
  }
}

function TaskGraphNode({ data }: NodeProps<Node<TaskNodeData>>) {
  const { task, dimmed, isAffected, isNewlyCritical, isDurationChanged, onSelect } = data;
  const isDone = task.status === 'DONE';
  const isBlocked = task.blockingStatus.isBlocked;
  const isCritical = task.isCritical && !isDone;

  const borderClass = isNewlyCritical
    ? 'border-fuchsia-600 bg-fuchsia-50/90 ring-2 ring-fuchsia-500/40 dark:bg-fuchsia-950/40'
    : isDone
      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
      : isBlocked
        ? 'border-amber-500 bg-amber-50/80 dark:bg-amber-950/30'
        : isCritical
          ? 'border-red-500 bg-red-50/80 dark:bg-red-950/30 ring-2 ring-red-500/30'
          : isAffected
            ? 'border-blue-500 bg-blue-50/70 ring-1 ring-blue-400/50 dark:bg-blue-950/30'
            : 'border-border bg-white dark:bg-slate-900';

  return (
    <div
      onClick={() => onSelect(task.taskId)}
      className={`w-[230px] cursor-pointer rounded-xl border-2 p-3 shadow-sm transition ${borderClass} ${dimmed ? 'opacity-30' : 'hover:shadow-md'}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!h-2.5 !w-2.5 !bg-primary"
      />
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 text-xs font-semibold leading-snug text-foreground">
          {task.title}
        </p>
        {isDone ? (
          <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
        ) : isBlocked ? (
          <Lock size={14} className="shrink-0 text-amber-600" />
        ) : isCritical ? (
          <AlertTriangle size={14} className="shrink-0 text-red-600" />
        ) : null}
      </div>
      {(isNewlyCritical || isAffected || isDurationChanged) && (
        <div className="mt-1.5 flex flex-wrap gap-1 text-[9px] font-bold uppercase tracking-wide">
          {isNewlyCritical && (
            <span className="rounded bg-fuchsia-600 px-1.5 py-0.5 text-white">
              Newly critical
            </span>
          )}
          {!isNewlyCritical && isAffected && (
            <span className="rounded bg-blue-600 px-1.5 py-0.5 text-white">
              Affected
            </span>
          )}
          {isDurationChanged && (
            <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-white">
              Dur. changed
            </span>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
        <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground">
          {task.status.replace('_', ' ')}
        </span>
        <span
          className={`rounded px-1.5 py-0.5 font-medium ${
            isDurationChanged
              ? 'bg-indigo-500/20 font-bold text-indigo-700 dark:text-indigo-300'
              : 'bg-primary/10 text-primary'
          }`}
        >
          {task.effectiveDuration}d
        </span>
        <span className={`rounded px-1.5 py-0.5 font-semibold ${riskBadgeClass(task.risk.category)}`}>
          {task.risk.category} ({task.risk.score})
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
        <span className="truncate">{task.assigneeName ?? 'Unassigned'}</span>
        <span className={task.totalSlack === 0 && !isDone ? 'font-bold text-red-600 dark:text-red-400' : ''}>
          Slack: {task.totalSlack}d
        </span>
      </div>
      <Handle
        type="source"
        position={Position.Right}
        className="!h-2.5 !w-2.5 !bg-primary"
      />
    </div>
  );
}

const nodeTypes = { taskNode: TaskGraphNode };

export function DependencyGraphView({
  tasks,
  edges,
  executionLevels,
  scheduleRevision,
  onCreateDependency,
  onDeleteDependency,
  onSelectTask,
  readOnly = false,
  highlights,
  heightClass = 'h-[540px]',
}: {
  tasks: ComputedTaskSchedule[];
  edges: DependencyEdgeItem[];
  executionLevels: string[][];
  scheduleRevision: number;
  onCreateDependency?: (
    predecessorId: string,
    successorId: string,
    expectedRevision: number,
  ) => Promise<void>;
  onDeleteDependency?: (dependencyId: string) => Promise<void>;
  onSelectTask?: (taskId: string) => void;
  readOnly?: boolean;
  highlights?: SimulationHighlights;
  heightClass?: string;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'CRITICAL' | 'BLOCKED' | 'DONE'>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const taskMap = useMemo(
    () => new Map(tasks.map((t) => [t.taskId, t])),
    [tasks],
  );

  const selectedTask = selectedId ? taskMap.get(selectedId) : null;

  const { flowNodes, flowEdges } = useMemo(() => {
    const query = search.trim().toLowerCase();
    const positionMap = new Map<string, { x: number; y: number }>();

    executionLevels.forEach((levelIds, colIdx) => {
      levelIds.forEach((id, rowIdx) => {
        positionMap.set(id, {
          x: colIdx * 300,
          y: rowIdx * 155,
        });
      });
    });

    const nodes: Node<TaskNodeData>[] = tasks.map((task, idx) => {
      const matchesSearch = !query || task.title.toLowerCase().includes(query);
      const matchesFilter =
        filter === 'ALL' ||
        (filter === 'CRITICAL' && task.isCritical) ||
        (filter === 'BLOCKED' && task.blockingStatus.isBlocked) ||
        (filter === 'DONE' && task.status === 'DONE');

      return {
        id: task.taskId,
        type: 'taskNode',
        position: positionMap.get(task.taskId) ?? {
          x: (idx % 4) * 300,
          y: Math.floor(idx / 4) * 155,
        },
        data: {
          task,
          dimmed: !(matchesSearch && matchesFilter),
          isAffected: highlights?.affectedTaskIds?.has(task.taskId) ?? false,
          isNewlyCritical: highlights?.newlyCriticalTaskIds?.has(task.taskId) ?? false,
          isDurationChanged: highlights?.changedDurationTaskIds?.has(task.taskId) ?? false,
          onSelect: (id: string) => {
            setSelectedId(id);
            setSelectedEdgeId(null);
            onSelectTask?.(id);
          },
        },
      };
    });

    const flowE: Edge[] = edges.map((edge) => {
      const key = `${edge.predecessorId}::${edge.successorId}`;
      const isAdded = highlights?.addedEdgeKeys?.has(key) ?? false;
      const isRemoved = highlights?.removedEdgeKeys?.has(key) ?? false;
      const strokeColor = isRemoved
        ? '#f43f5e'
        : isAdded
          ? '#10b981'
          : selectedEdgeId === edge.id
            ? '#2563eb'
            : edge.isCritical
              ? '#ef4444'
              : '#94a3b8';

      return {
        id: edge.id,
        source: edge.predecessorId,
        target: edge.successorId,
        animated: Boolean(edge.isCritical) || isAdded,
        selected: !readOnly && selectedEdgeId === edge.id,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: strokeColor,
        },
        style: {
          strokeWidth: isAdded || edge.isCritical ? 2.5 : 1.5,
          stroke: strokeColor,
          ...(isAdded || isRemoved ? { strokeDasharray: '6 4' } : {}),
          ...(isRemoved ? { opacity: 0.65 } : {}),
        },
        label: isAdded ? 'added' : isRemoved ? 'removed' : undefined,
        labelStyle: { fontSize: 10, fontWeight: 700, fill: strokeColor },
      };
    });

    return { flowNodes: nodes, flowEdges: flowE };
  }, [tasks, edges, executionLevels, search, filter, selectedEdgeId, onSelectTask, highlights, readOnly]);

  async function handleConnect(connection: Connection) {
    if (readOnly || !onCreateDependency || !connection.source || !connection.target) return;
    setError(null);
    setBusy(true);
    try {
      await onCreateDependency(
        connection.source,
        connection.target,
        scheduleRevision,
      );
    } catch (err) {
      if (isAxiosError(err)) {
        const data = err.response?.data;
        const msg =
          typeof data?.message === 'string'
            ? data.message
            : Array.isArray(data?.message)
              ? data.message.join(' ')
              : 'Unable to create dependency.';
        setError(msg);
      } else {
        setError('Unable to create dependency.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteEdge(edgeId: string) {
    if (readOnly || !onDeleteDependency) return;
    setError(null);
    setBusy(true);
    try {
      await onDeleteDependency(edgeId);
      setSelectedEdgeId(null);
    } catch {
      setError('Unable to delete dependency.');
    } finally {
      setBusy(false);
    }
  }

  if (tasks.length === 0) {
    return (
      <div className="card text-center text-muted-foreground">
        No tasks yet. Create tasks on the Board or Tasks page to visualize dependencies.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              className="input w-52 pl-8"
            />
          </div>
          {(['ALL', 'CRITICAL', 'BLOCKED', 'DONE'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                filter === f
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Critical
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Blocked
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Completed
          </span>
          {highlights && (
            <>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-fuchsia-600" /> Newly critical
              </span>
              <span className="flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500" /> Affected
              </span>
            </>
          )}
          <span>{readOnly ? 'Read-only preview' : 'Drag node handles to link tasks'}</span>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-700 dark:text-red-300"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="rounded p-1 hover:bg-red-500/20"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {!readOnly && selectedEdgeId && (
        <div className="flex items-center justify-between rounded-lg border bg-muted/60 px-4 py-2 text-sm">
          <span>Selected dependency edge</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleDeleteEdge(selectedEdgeId)}
            className="btn-ghost text-xs text-destructive"
          >
            <Trash2 size={14} /> Remove dependency
          </button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className={`${heightClass} w-full overflow-hidden rounded-xl border bg-background`}>
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={nodeTypes}
            fitView
            nodesConnectable={!readOnly}
            onConnect={readOnly ? undefined : (conn) => void handleConnect(conn)}
            onEdgeClick={
              readOnly
                ? undefined
                : (_e, edge) => {
                    setSelectedEdgeId(edge.id);
                    setSelectedId(null);
                  }
            }
            onPaneClick={() => {
              setSelectedId(null);
              setSelectedEdgeId(null);
            }}
          >
            <Background />
            <Controls />
            <MiniMap
              nodeColor={(n) => {
                const t = (n.data as TaskNodeData)?.task;
                if (!t) return '#94a3b8';
                if (t.status === 'DONE') return '#10b981';
                if (t.blockingStatus.isBlocked) return '#f59e0b';
                if (t.isCritical) return '#ef4444';
                return '#3b82f6';
              }}
            />
          </ReactFlow>
        </div>

        <aside className="card h-fit max-h-[540px] space-y-3 overflow-y-auto p-4">
          {selectedTask ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold">{selectedTask.title}</h3>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded bg-muted/60 p-2">
                  <span className="text-muted-foreground">ES / EF</span>
                  <p className="font-semibold">
                    Day {selectedTask.earliestStart} → {selectedTask.earliestFinish}
                  </p>
                </div>
                <div className="rounded bg-muted/60 p-2">
                  <span className="text-muted-foreground">LS / LF</span>
                  <p className="font-semibold">
                    Day {selectedTask.latestStart} → {selectedTask.latestFinish}
                  </p>
                </div>
                <div className="rounded bg-muted/60 p-2">
                  <span className="text-muted-foreground">Slack</span>
                  <p className="font-semibold">{selectedTask.totalSlack}d</p>
                </div>
                <div className="rounded bg-muted/60 p-2">
                  <span className="text-muted-foreground">Duration</span>
                  <p className="font-semibold">{selectedTask.effectiveDuration}d</p>
                </div>
              </div>
              <div className="text-xs">
                <p className="font-semibold">Forecast dates</p>
                <p className="text-muted-foreground">
                  {selectedTask.forecastStartDate.slice(0, 10)} →{' '}
                  {selectedTask.forecastEndDate.slice(0, 10)}
                </p>
                {selectedTask.dueDate && (
                  <p className="mt-1">
                    Manual deadline:{' '}
                    <span className="font-medium">
                      {selectedTask.dueDate.slice(0, 10)}
                    </span>
                  </p>
                )}
              </div>
              <div className="text-xs">
                <p className="font-semibold">
                  Risk: {selectedTask.risk.score}/100 ({selectedTask.risk.category})
                </p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-muted-foreground">
                  {selectedTask.risk.factors.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
              {selectedTask.blockingStatus.isBlocked && (
                <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200">
                  <p className="font-semibold">Blocked by:</p>
                  <ul className="mt-1 list-disc pl-4">
                    {selectedTask.blockingStatus.blockingPredecessors.map((b) => (
                      <li key={b.taskId}>{b.reason}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="text-xs">
                <p className="font-semibold">
                  Dependencies ({edges.filter((e) => e.predecessorId === selectedTask.taskId || e.successorId === selectedTask.taskId).length})
                </p>
                <div className="mt-1 space-y-1">
                  {edges
                    .filter((e) => e.successorId === selectedTask.taskId)
                    .map((e) => (
                      <div
                        key={e.id}
                        className="flex items-center justify-between rounded bg-muted/50 px-2 py-1"
                      >
                        <span className="truncate">
                          ← {taskMap.get(e.predecessorId)?.title ?? e.predecessorId}
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteEdge(e.id)}
                            className="ml-1 text-destructive"
                            title="Remove dependency"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  {edges
                    .filter((e) => e.predecessorId === selectedTask.taskId)
                    .map((e) => (
                      <div
                        key={e.id}
                        className="flex items-center justify-between rounded bg-muted/50 px-2 py-1"
                      >
                        <span className="truncate">
                          → {taskMap.get(e.successorId)?.title ?? e.successorId}
                        </span>
                        {!readOnly && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteEdge(e.id)}
                            className="ml-1 text-destructive"
                            title="Remove dependency"
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            </>
          ) : (
            <div className="text-xs text-muted-foreground">
              <p className="font-semibold text-foreground">Graph Inspector</p>
              <p className="mt-2">
                Click a task node to inspect ES/EF/LS/LF dates, slack, blockers, risk factors, and dependencies.
              </p>
              <p className="mt-2">
                Click an edge to delete a dependency, or drag from a right handle to a left handle to create one. Circular dependencies are automatically rejected with the exact cycle path.
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
