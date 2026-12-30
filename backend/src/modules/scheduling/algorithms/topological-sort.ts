import {
  TaskGraph,
  TopologicalSortResult,
} from '../interfaces/scheduling.interfaces';

/**
 * Computes a topological ordering of tasks using Kahn's algorithm with an
 * O(1)-dequeue head-indexed queue (avoiding O(n) Array.shift()).
 * Also groups tasks into parallel execution levels (waves).
 *
 * Complexity:
 *   Time:  O(V + E)
 *   Space: O(V)
 */
export function topologicalSortKahn(graph: TaskGraph): TopologicalSortResult {
  const inDegree = new Map<string, number>();
  for (const id of graph.nodeIds) {
    inDegree.set(id, graph.inDegree.get(id) ?? 0);
  }

  // Head-indexed queue for O(1) enqueue and O(1) dequeue
  const queue: string[] = [];
  let head = 0;

  let initialLevel: string[] = [];
  for (const id of graph.nodeIds) {
    if ((inDegree.get(id) ?? 0) === 0) {
      queue.push(id);
      initialLevel.push(id);
    }
  }

  const order: string[] = [];
  const levels: string[][] = [];

  if (initialLevel.length > 0) {
    let levelEnd = queue.length;
    let currentLevel = initialLevel;

    while (head < queue.length) {
      levels.push(currentLevel);
      const nextLevel: string[] = [];

      while (head < levelEnd) {
        const nodeId = queue[head++];
        order.push(nodeId);

        const successors = graph.adjacency.get(nodeId);
        if (!successors) continue;

        for (const succId of successors) {
          const nextDeg = (inDegree.get(succId) ?? 0) - 1;
          inDegree.set(succId, nextDeg);
          if (nextDeg === 0) {
            queue.push(succId);
            nextLevel.push(succId);
          }
        }
      }

      levelEnd = queue.length;
      currentLevel = nextLevel;
    }
  }

  const totalCount = graph.nodeIds.length;
  const processedCount = order.length;

  if (processedCount !== totalCount) {
    return {
      valid: false,
      order,
      levels,
      processedCount,
      totalCount,
      error: `Graph contains a cycle: processed ${processedCount} of ${totalCount} tasks.`,
    };
  }

  return {
    valid: true,
    order,
    levels,
    processedCount,
    totalCount,
  };
}
