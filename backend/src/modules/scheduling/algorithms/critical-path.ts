import {
  CriticalPathResult,
  CriticalPathTaskMetrics,
  TaskGraph,
} from '../interfaces/scheduling.interfaces';
import { addUtcDays, diffUtcDays, normalizeUtcDay } from './graph-builder';

const MAX_REPRESENTATIVE_PATHS = 5;

/**
 * Computes the Critical Path Method (CPM) over a topologically sorted DAG.
 *
 * Core Forward Pass (ES, EF) and Backward Pass (LS, LF):
 *   Time:  O(V + E)
 *   Space: O(V)
 *
 * Optional representative path extraction is bounded to MAX_REPRESENTATIVE_PATHS
 * to avoid exponential blowup on diamond-shaped graphs with many equal critical paths.
 */
export function calculateCriticalPath(
  graph: TaskGraph,
  topoOrder: string[],
  projectStartDate: Date,
  targetCompletionDate: Date | null,
): CriticalPathResult {
  const startUtc = normalizeUtcDay(projectStartDate);
  const es = new Map<string, number>();
  const ef = new Map<string, number>();

  // Forward pass: O(V + E)
  let projectDurationDays = 0;
  for (const id of topoOrder) {
    const preds = graph.reverseAdjacency.get(id);
    let earliestStart = 0;
    if (preds) {
      for (const predId of preds) {
        const predFinish = ef.get(predId) ?? 0;
        if (predFinish > earliestStart) {
          earliestStart = predFinish;
        }
      }
    }
    const duration = graph.durations.get(id) ?? 1;
    const earliestFinish = earliestStart + duration;
    es.set(id, earliestStart);
    ef.set(id, earliestFinish);
    if (earliestFinish > projectDurationDays) {
      projectDurationDays = earliestFinish;
    }
  }

  // Backward pass: O(V + E)
  const ls = new Map<string, number>();
  const lf = new Map<string, number>();
  for (let i = topoOrder.length - 1; i >= 0; i--) {
    const id = topoOrder[i];
    const succs = graph.adjacency.get(id);
    let latestFinish = projectDurationDays;
    if (succs && succs.size > 0) {
      let minSuccStart = Infinity;
      for (const succId of succs) {
        const succStart = ls.get(succId) ?? projectDurationDays;
        if (succStart < minSuccStart) {
          minSuccStart = succStart;
        }
      }
      latestFinish = minSuccStart;
    }
    const duration = graph.durations.get(id) ?? 1;
    lf.set(id, latestFinish);
    ls.set(id, latestFinish - duration);
  }

  // Build metrics and identify critical nodes (total slack === 0): O(V)
  const metrics = new Map<string, CriticalPathTaskMetrics>();
  const criticalSet = new Set<string>();
  const criticalTaskIds: string[] = [];

  for (const id of topoOrder) {
    const earliestStart = es.get(id) ?? 0;
    const earliestFinish = ef.get(id) ?? 1;
    const latestStart = ls.get(id) ?? earliestStart;
    const latestFinish = lf.get(id) ?? earliestFinish;
    const totalSlack = latestStart - earliestStart;
    const isCritical = totalSlack === 0;
    const duration = graph.durations.get(id) ?? 1;

    const forecastStartDate = addUtcDays(startUtc, earliestStart);
    const forecastEndDate = addUtcDays(startUtc, earliestFinish);

    const task = graph.tasks.get(id);
    const deadlineVarianceDays = task?.dueDate
      ? diffUtcDays(task.dueDate, forecastEndDate)
      : null;

    metrics.set(id, {
      taskId: id,
      earliestStart,
      earliestFinish,
      latestStart,
      latestFinish,
      totalSlack,
      isCritical,
      duration,
      forecastStartDate,
      forecastEndDate,
      deadlineVarianceDays,
    });

    if (isCritical) {
      criticalSet.add(id);
      criticalTaskIds.push(id);
    }
  }

  // Critical edges: both endpoints critical AND EF(u) === ES(v): O(E)
  const criticalEdges: Array<{ predecessorId: string; successorId: string }> =
    [];
  const criticalAdj = new Map<string, string[]>();
  const criticalInDegree = new Map<string, number>();

  for (const id of criticalTaskIds) {
    criticalAdj.set(id, []);
    criticalInDegree.set(id, 0);
  }

  for (const edge of graph.edges) {
    if (
      criticalSet.has(edge.predecessorId) &&
      criticalSet.has(edge.successorId) &&
      ef.get(edge.predecessorId) === es.get(edge.successorId)
    ) {
      criticalEdges.push({
        predecessorId: edge.predecessorId,
        successorId: edge.successorId,
      });
      criticalAdj.get(edge.predecessorId)!.push(edge.successorId);
      criticalInDegree.set(
        edge.successorId,
        (criticalInDegree.get(edge.successorId) ?? 0) + 1,
      );
    }
  }

  // Extract a bounded set of representative critical paths
  const representativePaths = extractRepresentativePaths(
    criticalTaskIds,
    criticalAdj,
    criticalInDegree,
    ef,
    projectDurationDays,
    MAX_REPRESENTATIVE_PATHS,
  );

  const estimatedCompletionDate = addUtcDays(startUtc, projectDurationDays);
  const projectDeadlineVarianceDays = targetCompletionDate
    ? diffUtcDays(targetCompletionDate, estimatedCompletionDate)
    : null;

  return {
    metrics,
    criticalTaskIds,
    criticalEdges,
    representativePaths,
    projectDurationDays,
    estimatedCompletionDate,
    projectDeadlineVarianceDays,
  };
}

function extractRepresentativePaths(
  criticalTaskIds: string[],
  criticalAdj: Map<string, string[]>,
  criticalInDegree: Map<string, number>,
  ef: Map<string, number>,
  projectDurationDays: number,
  maxPaths: number,
): string[][] {
  if (criticalTaskIds.length === 0 || maxPaths <= 0) return [];

  const starts = criticalTaskIds.filter(
    (id) => (criticalInDegree.get(id) ?? 0) === 0,
  );
  const paths: string[][] = [];

  const dfs = (nodeId: string, currentPath: string[]) => {
    if (paths.length >= maxPaths) return;
    currentPath.push(nodeId);

    const nextNodes = criticalAdj.get(nodeId) ?? [];
    if (
      nextNodes.length === 0 &&
      (ef.get(nodeId) ?? 0) === projectDurationDays
    ) {
      paths.push([...currentPath]);
    } else {
      for (const next of nextNodes) {
        dfs(next, currentPath);
        if (paths.length >= maxPaths) break;
      }
    }

    currentPath.pop();
  };

  for (const startId of starts) {
    dfs(startId, []);
    if (paths.length >= maxPaths) break;
  }

  return paths;
}
