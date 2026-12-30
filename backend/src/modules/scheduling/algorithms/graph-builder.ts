import {
  DependencyEdge,
  SchedulableTask,
  TaskGraph,
} from '../interfaces/scheduling.interfaces';

/**
 * Normalizes a Date to UTC midnight (00:00:00.000Z) so all calendar-day
 * scheduling arithmetic is timezone-consistent.
 */
export function normalizeUtcDay(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function addUtcDays(base: Date, days: number): Date {
  const result = normalizeUtcDay(base);
  result.setUTCDate(result.getUTCDate() + Math.trunc(days));
  return result;
}

export function diffUtcDays(later: Date, earlier: Date): number {
  const msPerDay = 86_400_000;
  return Math.round(
    (normalizeUtcDay(later).getTime() - normalizeUtcDay(earlier).getTime()) /
      msPerDay,
  );
}

/**
 * Computes effective scheduling duration in positive integer calendar days.
 * Completed tasks preserve their duration (or actual elapsed days if recorded).
 * Active tasks with elapsed time keep at least 1 remaining day until marked DONE.
 */
export function resolveEffectiveDuration(task: SchedulableTask): number {
  const base = Math.max(1, Math.trunc(task.estimatedDuration || 1));
  if (task.status === 'DONE' && task.actualStartDate && task.actualEndDate) {
    const elapsed = diffUtcDays(task.actualEndDate, task.actualStartDate);
    return Math.max(1, elapsed || base);
  }
  return base;
}

/**
 * Converts workspace tasks and dependencies into an in-memory directed graph.
 *
 * Complexity:
 *   Time:  O(V + E)
 *   Space: O(V + E)
 *
 * Supports disconnected graphs, independent tasks, and multiple start/end nodes.
 */
export function buildTaskGraph(
  tasks: SchedulableTask[],
  dependencies: DependencyEdge[],
): TaskGraph {
  const taskMap = new Map<string, SchedulableTask>();
  const adjacency = new Map<string, Set<string>>();
  const reverseAdjacency = new Map<string, Set<string>>();
  const inDegree = new Map<string, number>();
  const durations = new Map<string, number>();
  const nodeIds: string[] = [];

  for (const task of tasks) {
    if (taskMap.has(task.id)) continue;
    taskMap.set(task.id, task);
    adjacency.set(task.id, new Set<string>());
    reverseAdjacency.set(task.id, new Set<string>());
    inDegree.set(task.id, 0);
    durations.set(task.id, resolveEffectiveDuration(task));
    nodeIds.push(task.id);
  }

  const validEdges: DependencyEdge[] = [];
  for (const dep of dependencies) {
    if (dep.predecessorId === dep.successorId) continue;
    if (!taskMap.has(dep.predecessorId) || !taskMap.has(dep.successorId)) {
      continue;
    }
    const successors = adjacency.get(dep.predecessorId)!;
    if (successors.has(dep.successorId)) continue; // deduplicate parallel edges

    successors.add(dep.successorId);
    reverseAdjacency.get(dep.successorId)!.add(dep.predecessorId);
    inDegree.set(dep.successorId, (inDegree.get(dep.successorId) ?? 0) + 1);
    validEdges.push(dep);
  }

  return {
    nodeIds,
    tasks: taskMap,
    adjacency,
    reverseAdjacency,
    inDegree,
    durations,
    edges: validEdges,
  };
}

/**
 * Traverses downstream dependents starting from a set of seed task IDs using BFS.
 *
 * Complexity:
 *   Time:  O(V + E) worst case
 *   Space: O(V)
 */
export function collectDownstreamTasks(
  graph: TaskGraph,
  startTaskIds: string[],
): string[] {
  const visited = new Set<string>();
  const queue: string[] = [];
  let head = 0;

  for (const id of startTaskIds) {
    if (!graph.adjacency.has(id) || visited.has(id)) continue;
    visited.add(id);
    queue.push(id);
  }

  const downstream: string[] = [];
  while (head < queue.length) {
    const current = queue[head++];
    for (const next of graph.adjacency.get(current) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        downstream.push(next);
        queue.push(next);
      }
    }
  }
  return downstream;
}
