import {
  BlockerInfo,
  ComputedScheduleResult,
  ComputedTaskSchedule,
  CriticalPathTaskMetrics,
  DependencyEdge,
  ProjectRiskSummary,
  RiskAssessment,
  RiskCategory,
  SchedulableTask,
  SimulationAdjustment,
  SimulationComparisonResult,
  TaskGraph,
  TaskScheduleStatus,
} from '../interfaces/scheduling.interfaces';
import {
  buildTaskGraph,
  diffUtcDays,
  normalizeUtcDay,
} from './graph-builder';
import { detectCycle } from './cycle-detection';
import { topologicalSortKahn } from './topological-sort';
import { calculateCriticalPath } from './critical-path';

export const SCHEDULING_ASSUMPTIONS = [
  'Finish-to-start (FS) dependencies only.',
  'Positive integer calendar-day durations.',
  'Consistent UTC midnight date arithmetic.',
  'Parallel execution is allowed with unlimited resources for CPM calculations.',
  'No resource-constrained scheduling or holiday/working-day calendars.',
  'Calculated completion dates are estimates, not guaranteed deadlines.',
];

function classifyRisk(score: number): RiskCategory {
  if (score >= 75) return 'CRITICAL';
  if (score >= 50) return 'HIGH';
  if (score >= 25) return 'MEDIUM';
  return 'LOW';
}

/**
 * Deterministic, explainable heuristic risk scoring (0–100) for a single task.
 * Does NOT use external AI or statistically trained ML models.
 */
function assessTaskRisk(
  task: SchedulableTask,
  metric: CriticalPathTaskMetrics,
  blockingStatus: TaskScheduleStatus,
  downstreamCount: number,
  now: Date,
): RiskAssessment {
  if (task.status === 'DONE') {
    return {
      taskId: task.id,
      title: task.title,
      score: 0,
      category: 'LOW',
      factors: ['Task is completed.'],
      recommendedActions: [],
      blockingPredecessorIds: [],
      downstreamImpactCount: downstreamCount,
      isCritical: metric.isCritical,
      totalSlack: metric.totalSlack,
    };
  }

  let score = 0;
  const factors: string[] = [];
  const actions: string[] = [];

  // 1. Slack / criticality factor (up to 30 pts)
  if (metric.totalSlack === 0) {
    score += 30;
    factors.push('Zero slack — on the critical path.');
    actions.push('Prioritize this task; any delay directly extends project completion.');
  } else if (metric.totalSlack <= 2) {
    score += 18;
    factors.push(`Low slack (${metric.totalSlack} day${metric.totalSlack === 1 ? '' : 's'}).`);
    actions.push('Monitor closely to prevent this task from becoming critical.');
  } else if (metric.totalSlack <= 5) {
    score += 8;
    factors.push(`Moderate slack (${metric.totalSlack} days).`);
  }

  // 2. Deadline proximity / variance (up to 25 pts)
  if (task.dueDate) {
    const variance = metric.deadlineVarianceDays ?? 0;
    if (variance < 0) {
      score += 25;
      factors.push(
        `Forecast finish exceeds user-defined deadline by ${Math.abs(variance)} day${Math.abs(variance) === 1 ? '' : 's'}.`,
      );
      actions.push('Review the deadline or reduce task/predecessor duration.');
    } else {
      const daysUntilDue = diffUtcDays(task.dueDate, now);
      if (daysUntilDue <= 2) {
        score += 18;
        factors.push(`Due in ${Math.max(0, daysUntilDue)} day(s).`);
      } else if (daysUntilDue <= 5) {
        score += 10;
        factors.push(`Due in ${daysUntilDue} days.`);
      }
    }
  }

  // 3. Blocking & overdue predecessors (up to 20 pts)
  if (blockingStatus.isBlocked) {
    score += blockingStatus.hasMultipleBlockers ? 14 : 10;
    factors.push(
      `Blocked by ${blockingStatus.blockingPredecessors.length} unfinished predecessor(s).`,
    );
    actions.push('Complete blocking predecessor(s) first.');
  }
  if (blockingStatus.hasOverduePredecessor) {
    score += 6;
    factors.push('At least one blocking predecessor is overdue.');
  }
  if (blockingStatus.hasReopenedPredecessorConflict) {
    score += 8;
    factors.push('Dependency conflict: a predecessor was reopened while this task is active.');
    actions.push('Resolve the reopened predecessor conflict before proceeding.');
  }

  // 4. Priority factor (up to 10 pts)
  if (task.priority === 'URGENT') {
    score += 10;
    factors.push('Urgent priority.');
  } else if (task.priority === 'HIGH') {
    score += 6;
    factors.push('High priority.');
  } else if (task.priority === 'MEDIUM') {
    score += 2;
  }

  // 5. Duration magnitude factor (up to 8 pts)
  if (metric.duration >= 10) {
    score += 8;
    factors.push(`Long duration estimate (${metric.duration} days).`);
    actions.push('Consider breaking down or validating the duration estimate.');
  } else if (metric.duration >= 5) {
    score += 4;
    factors.push(`Moderate-to-long duration (${metric.duration} days).`);
  }

  // 6. Downstream impact factor (up to 10 pts)
  if (downstreamCount >= 4) {
    score += 10;
    factors.push(`Blocks ${downstreamCount} downstream task(s).`);
  } else if (downstreamCount >= 2) {
    score += 6;
    factors.push(`Impacts ${downstreamCount} downstream task(s).`);
  } else if (downstreamCount === 1) {
    score += 3;
    factors.push('Impacts 1 downstream task.');
  }

  if (factors.length === 0) {
    factors.push('Sufficient slack and no active blockers.');
  }

  const normalized = Math.min(100, Math.max(0, Math.round(score)));

  return {
    taskId: task.id,
    title: task.title,
    score: normalized,
    category: classifyRisk(normalized),
    factors,
    recommendedActions: [...new Set(actions)],
    blockingPredecessorIds: blockingStatus.blockingPredecessors.map((b) => b.taskId),
    downstreamImpactCount: downstreamCount,
    isCritical: metric.isCritical,
    totalSlack: metric.totalSlack,
  };
}

/**
 * Evaluates blocked/ready/conflict status for every task in the graph.
 */
function evaluateBlockingStatuses(
  graph: TaskGraph,
  topoOrder: string[],
  metrics: Map<string, CriticalPathTaskMetrics>,
  now: Date,
): {
  statusMap: Map<string, TaskScheduleStatus>;
  downstreamCountMap: Map<string, number>;
  blockedTaskIds: string[];
  readyTaskIds: string[];
} {
  const statusMap = new Map<string, TaskScheduleStatus>();
  const downstreamCountMap = new Map<string, number>();
  const blockedTaskIds: string[] = [];
  const readyTaskIds: string[] = [];

  // Compute exact transitive downstream counts via reverse topological order + BigInt bitsets.
  // Bitwise OR is idempotent so diamond paths are never double-counted.
  const n = topoOrder.length;
  const nodeBit = new Map<string, bigint>();
  for (let i = 0; i < n; i++) {
    nodeBit.set(topoOrder[i], 1n << BigInt(i));
  }
  const reachable = new Map<string, bigint>();
  for (let i = n - 1; i >= 0; i--) {
    const id = topoOrder[i];
    let mask = 0n;
    const succs = graph.adjacency.get(id);
    if (succs) {
      for (const succId of succs) {
        mask |= (nodeBit.get(succId) ?? 0n) | (reachable.get(succId) ?? 0n);
      }
    }
    reachable.set(id, mask);
    let count = 0;
    let tmp = mask;
    while (tmp > 0n) {
      tmp &= tmp - 1n;
      count++;
    }
    downstreamCountMap.set(id, count);
  }

  for (const id of graph.nodeIds) {
    const task = graph.tasks.get(id)!;
    const preds = graph.reverseAdjacency.get(id) ?? new Set<string>();
    const downstreamCount = downstreamCountMap.get(id) ?? 0;

    const blockingPredecessors: BlockerInfo[] = [];
    for (const predId of preds) {
      const pred = graph.tasks.get(predId);
      if (!pred || pred.status === 'DONE') continue;
      const overdue = Boolean(pred.dueDate && pred.dueDate.getTime() < now.getTime());
      blockingPredecessors.push({
        taskId: pred.id,
        title: pred.title,
        status: pred.status,
        overdue,
        dueDate: pred.dueDate ? pred.dueDate.toISOString() : null,
        reason: overdue
          ? `Predecessor "${pred.title}" is unfinished and overdue`
          : `Waiting for "${pred.title}" (${pred.status.replace('_', ' ')}) to complete`,
      });
    }

    const isBlocked = task.status !== 'DONE' && blockingPredecessors.length > 0;
    const hasMultipleBlockers = blockingPredecessors.length > 1;
    const hasOverduePredecessor = blockingPredecessors.some((b) => b.overdue);
    const hasReopenedPredecessorConflict =
      isBlocked && (task.status === 'IN_PROGRESS' || task.status === 'IN_REVIEW');
    const metric = metrics.get(id)!;
    const exceedsDeadline =
      task.status !== 'DONE' &&
      metric.deadlineVarianceDays !== null &&
      metric.deadlineVarianceDays < 0;
    const isReady = task.status === 'TODO' && blockingPredecessors.length === 0;

    const reasons: string[] = blockingPredecessors.map((b) => b.reason);
    if (hasReopenedPredecessorConflict) {
      reasons.push(
        `Dependency conflict: "${task.title}" is ${task.status.replace('_', ' ')} while predecessor(s) are incomplete.`,
      );
    }
    if (exceedsDeadline) {
      reasons.push(
        `Forecast completion exceeds deadline by ${Math.abs(metric.deadlineVarianceDays!)} day(s).`,
      );
    }

    statusMap.set(id, {
      taskId: id,
      isBlocked,
      isReady,
      hasMultipleBlockers,
      hasOverduePredecessor,
      hasReopenedPredecessorConflict,
      exceedsDeadline,
      blockingPredecessors,
      reasons,
      downstreamCount,
    });

    if (isBlocked) blockedTaskIds.push(id);
    if (isReady) readyTaskIds.push(id);
  }

  return { statusMap, downstreamCountMap, blockedTaskIds, readyTaskIds };
}

/**
 * Computes the complete project schedule, critical path, blocked statuses,
 * and deterministic risk analysis for a workspace DAG.
 */
export function computeWorkspaceSchedule(
  tasks: SchedulableTask[],
  dependencies: DependencyEdge[],
  projectStartDate: Date | null,
  targetCompletionDate: Date | null,
  now: Date = new Date(),
): ComputedScheduleResult {
  const effectiveStart = normalizeUtcDay(projectStartDate ?? now);
  const graph = buildTaskGraph(tasks, dependencies);

  const cycle = detectCycle(graph);
  if (cycle.hasCycle) {
    throw new Error(cycle.message ?? 'Circular dependency detected');
  }

  const topo = topologicalSortKahn(graph);
  if (!topo.valid) {
    throw new Error(topo.error ?? 'Invalid dependency graph');
  }

  const cpm = calculateCriticalPath(
    graph,
    topo.order,
    effectiveStart,
    targetCompletionDate,
  );

  // Map each task to its parallel execution level
  const levelMap = new Map<string, number>();
  topo.levels.forEach((level, idx) => {
    for (const id of level) {
      levelMap.set(id, idx);
    }
  });

  const { statusMap, downstreamCountMap, blockedTaskIds, readyTaskIds } =
    evaluateBlockingStatuses(graph, topo.order, cpm.metrics, now);

  const computedTasks: ComputedTaskSchedule[] = [];
  const riskAssessments: RiskAssessment[] = [];

  for (const id of topo.order) {
    const task = graph.tasks.get(id)!;
    const metric = cpm.metrics.get(id)!;
    const blockingStatus = statusMap.get(id)!;
    const downstreamCount = downstreamCountMap.get(id) ?? 0;
    const risk = assessTaskRisk(task, metric, blockingStatus, downstreamCount, now);

    riskAssessments.push(risk);

    computedTasks.push({
      taskId: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      assigneeId: task.assigneeId,
      assigneeName: task.assigneeName ?? null,
      version: task.version,
      estimatedDuration: task.estimatedDuration,
      effectiveDuration: metric.duration,
      dueDate: task.dueDate ? task.dueDate.toISOString() : null,
      plannedStartDate: task.plannedStartDate
        ? task.plannedStartDate.toISOString()
        : null,
      plannedEndDate: task.plannedEndDate
        ? task.plannedEndDate.toISOString()
        : null,
      actualStartDate: task.actualStartDate
        ? task.actualStartDate.toISOString()
        : null,
      actualEndDate: task.actualEndDate
        ? task.actualEndDate.toISOString()
        : null,
      forecastStartDate: metric.forecastStartDate.toISOString(),
      forecastEndDate: metric.forecastEndDate.toISOString(),
      earliestStart: metric.earliestStart,
      earliestFinish: metric.earliestFinish,
      latestStart: metric.latestStart,
      latestFinish: metric.latestFinish,
      totalSlack: metric.totalSlack,
      isCritical: metric.isCritical,
      deadlineVarianceDays: metric.deadlineVarianceDays,
      predecessorIds: [...(graph.reverseAdjacency.get(id) ?? [])],
      successorIds: [...(graph.adjacency.get(id) ?? [])],
      executionLevel: levelMap.get(id) ?? 0,
      blockingStatus,
      risk,
    });
  }

  // Build project-level risk summary (separate from linear-time CPM core)
  const sortedRisks = [...riskAssessments].sort((a, b) => b.score - a.score);
  const openRisks = sortedRisks.filter((r) => {
    const t = graph.tasks.get(r.taskId);
    return t && t.status !== 'DONE';
  });
  const overallScore = openRisks.length
    ? Math.round(
        openRisks.slice(0, 5).reduce((sum, r) => sum + r.score, 0) /
          Math.min(5, openRisks.length),
      )
    : 0;

  const bottlenecks = [...computedTasks]
    .filter((t) => t.blockingStatus.downstreamCount > 0 && t.status !== 'DONE')
    .sort((a, b) => b.blockingStatus.downstreamCount - a.blockingStatus.downstreamCount)
    .slice(0, 5)
    .map((t) => ({
      taskId: t.taskId,
      title: t.title,
      downstreamCount: t.blockingStatus.downstreamCount,
      isCritical: t.isCritical,
    }));

  const immediateAttentionTaskIds = openRisks
    .filter((r) => r.category === 'CRITICAL' || r.category === 'HIGH')
    .map((r) => r.taskId);

  const deadlineRiskTaskIds = computedTasks
    .filter((t) => t.blockingStatus.exceedsDeadline)
    .map((t) => t.taskId);

  const riskSummary: ProjectRiskSummary = {
    overallScore,
    overallCategory: classifyRisk(overallScore),
    tasks: sortedRisks,
    bottlenecks,
    immediateAttentionTaskIds,
    deadlineRiskTaskIds,
    disclaimer:
      'Risk scores are deterministic, explainable heuristic indicators computed from slack, deadlines, blockers, priority, duration, and downstream impact — not machine learning predictions.',
  };

  return {
    projectStartDate: effectiveStart.toISOString(),
    targetCompletionDate: targetCompletionDate
      ? normalizeUtcDay(targetCompletionDate).toISOString()
      : null,
    projectDurationDays: cpm.projectDurationDays,
    estimatedCompletionDate: cpm.estimatedCompletionDate.toISOString(),
    projectDeadlineVarianceDays: cpm.projectDeadlineVarianceDays,
    topologicalOrder: topo.order,
    executionLevels: topo.levels,
    criticalTaskIds: cpm.criticalTaskIds,
    criticalEdges: cpm.criticalEdges,
    representativeCriticalPaths: cpm.representativePaths,
    tasks: computedTasks,
    blockedTaskIds,
    readyTaskIds,
    riskSummary,
    assumptions: SCHEDULING_ASSUMPTIONS,
  };
}

/**
 * Non-persistent what-if simulation engine. Applies hypothetical duration,
 * delay, start date, and dependency changes in memory and compares the result
 * against the current schedule.
 */
export function simulateScheduleChanges(
  tasks: SchedulableTask[],
  dependencies: DependencyEdge[],
  projectStartDate: Date | null,
  targetCompletionDate: Date | null,
  adjustments: SimulationAdjustment,
  now: Date = new Date(),
): SimulationComparisonResult {
  const originalSchedule = computeWorkspaceSchedule(
    tasks,
    dependencies,
    projectStartDate,
    targetCompletionDate,
    now,
  );

  // Clone tasks with hypothetical duration overrides & delays
  const simTasks: SchedulableTask[] = tasks.map((task) => {
    const override = adjustments.durationOverrides?.[task.id];
    const delay = adjustments.delayDays?.[task.id] ?? 0;
    const baseDuration =
      override !== undefined ? Math.max(1, Math.trunc(override)) : task.estimatedDuration;
    return {
      ...task,
      estimatedDuration: Math.max(1, baseDuration + Math.max(0, Math.trunc(delay))),
    };
  });

  // Apply hypothetical dependency removals & additions
  const removeSet = new Set(
    (adjustments.removeDependencies ?? []).map(
      (e) => `${e.predecessorId}::${e.successorId}`,
    ),
  );
  const simDeps: DependencyEdge[] = dependencies.filter(
    (e) => !removeSet.has(`${e.predecessorId}::${e.successorId}`),
  );
  const existingKeys = new Set(
    simDeps.map((e) => `${e.predecessorId}::${e.successorId}`),
  );
  for (const edge of adjustments.addDependencies ?? []) {
    const key = `${edge.predecessorId}::${edge.successorId}`;
    if (!existingKeys.has(key)) {
      simDeps.push(edge);
      existingKeys.add(key);
    }
  }

  const simGraph = buildTaskGraph(simTasks, simDeps);
  const cycle = detectCycle(simGraph);
  if (cycle.hasCycle) {
    return {
      valid: false,
      cycleError: cycle,
      originalDurationDays: originalSchedule.projectDurationDays,
      simulatedDurationDays: originalSchedule.projectDurationDays,
      durationDeltaDays: 0,
      originalCompletionDate: originalSchedule.estimatedCompletionDate,
      simulatedCompletionDate: originalSchedule.estimatedCompletionDate,
      completionDateDeltaDays: 0,
      originalDeadlineVarianceDays: originalSchedule.projectDeadlineVarianceDays,
      simulatedDeadlineVarianceDays: originalSchedule.projectDeadlineVarianceDays,
      affectedTaskIds: [],
      newlyCriticalTaskIds: [],
      noLongerCriticalTaskIds: [],
      slackChanges: [],
      originalSchedule,
      simulatedSchedule: originalSchedule,
    };
  }

  const simStart = adjustments.projectStartDate
    ? new Date(adjustments.projectStartDate)
    : projectStartDate;

  const simulatedSchedule = computeWorkspaceSchedule(
    simTasks,
    simDeps,
    simStart,
    targetCompletionDate,
    now,
  );

  const origMap = new Map(originalSchedule.tasks.map((t) => [t.taskId, t]));
  const affectedTaskIds: string[] = [];
  const newlyCriticalTaskIds: string[] = [];
  const noLongerCriticalTaskIds: string[] = [];
  const slackChanges: SimulationComparisonResult['slackChanges'] = [];

  for (const simTask of simulatedSchedule.tasks) {
    const orig = origMap.get(simTask.taskId);
    if (!orig) continue;

    if (
      orig.forecastStartDate !== simTask.forecastStartDate ||
      orig.forecastEndDate !== simTask.forecastEndDate ||
      orig.totalSlack !== simTask.totalSlack ||
      orig.isCritical !== simTask.isCritical
    ) {
      affectedTaskIds.push(simTask.taskId);
    }

    if (!orig.isCritical && simTask.isCritical) {
      newlyCriticalTaskIds.push(simTask.taskId);
    }
    if (orig.isCritical && !simTask.isCritical) {
      noLongerCriticalTaskIds.push(simTask.taskId);
    }

    if (orig.totalSlack !== simTask.totalSlack) {
      slackChanges.push({
        taskId: simTask.taskId,
        title: simTask.title,
        originalSlack: orig.totalSlack,
        simulatedSlack: simTask.totalSlack,
        delta: simTask.totalSlack - orig.totalSlack,
      });
    }
  }

  const durationDeltaDays =
    simulatedSchedule.projectDurationDays - originalSchedule.projectDurationDays;
  const completionDateDeltaDays = diffUtcDays(
    new Date(simulatedSchedule.estimatedCompletionDate),
    new Date(originalSchedule.estimatedCompletionDate),
  );

  return {
    valid: true,
    originalDurationDays: originalSchedule.projectDurationDays,
    simulatedDurationDays: simulatedSchedule.projectDurationDays,
    durationDeltaDays,
    originalCompletionDate: originalSchedule.estimatedCompletionDate,
    simulatedCompletionDate: simulatedSchedule.estimatedCompletionDate,
    completionDateDeltaDays,
    originalDeadlineVarianceDays: originalSchedule.projectDeadlineVarianceDays,
    simulatedDeadlineVarianceDays: simulatedSchedule.projectDeadlineVarianceDays,
    affectedTaskIds,
    newlyCriticalTaskIds,
    noLongerCriticalTaskIds,
    slackChanges,
    originalSchedule,
    simulatedSchedule,
  };
}
