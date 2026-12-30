import {
  CycleDetectionResult,
  TaskGraph,
} from '../interfaces/scheduling.interfaces';

enum VisitState {
  UNVISITED = 0,
  VISITING = 1,
  VISITED = 2,
}

/**
 * Detects circular dependencies in a directed task graph using 3-state DFS
 * (UNVISITED, VISITING, VISITED) and reconstructs the actual cycle path.
 *
 * Complexity:
 *   Time:  O(V + E)
 *   Space: O(V) for state map, recursion stack, and active path tracking
 */
export function detectCycle(graph: TaskGraph): CycleDetectionResult {
  const state = new Map<string, VisitState>();
  for (const id of graph.nodeIds) {
    state.set(id, VisitState.UNVISITED);
  }

  const stack: string[] = [];
  const stackIndex = new Map<string, number>();

  const dfs = (nodeId: string): string[] | null => {
    state.set(nodeId, VisitState.VISITING);
    stackIndex.set(nodeId, stack.length);
    stack.push(nodeId);

    const neighbors = graph.adjacency.get(nodeId);
    if (neighbors) {
      for (const next of neighbors) {
        const nextState = state.get(next) ?? VisitState.UNVISITED;
        if (nextState === VisitState.VISITING) {
          const startIdx = stackIndex.get(next) ?? 0;
          return [...stack.slice(startIdx), next];
        }
        if (nextState === VisitState.UNVISITED) {
          const cycle = dfs(next);
          if (cycle) return cycle;
        }
      }
    }

    stack.pop();
    stackIndex.delete(nodeId);
    state.set(nodeId, VisitState.VISITED);
    return null;
  };

  for (const id of graph.nodeIds) {
    if (state.get(id) === VisitState.UNVISITED) {
      const cycleIds = dfs(id);
      if (cycleIds) {
        const cycleTitles = cycleIds.map(
          (taskId) => graph.tasks.get(taskId)?.title ?? taskId,
        );
        return {
          hasCycle: true,
          cyclePathIds: cycleIds,
          cyclePathTitles: cycleTitles,
          message: `Circular dependency detected: ${cycleTitles.join(' → ')}`,
        };
      }
    }
  }

  return {
    hasCycle: false,
    cyclePathIds: [],
    cyclePathTitles: [],
    message: null,
  };
}

/**
 * Checks whether adding a candidate edge (predecessorId -> successorId)
 * would introduce a cycle. Temporarily inspects the edge without mutating
 * the underlying database.
 *
 * Complexity:
 *   Time:  O(V + E)
 *   Space: O(V)
 */
export function wouldCreateCycle(
  graph: TaskGraph,
  predecessorId: string,
  successorId: string,
): CycleDetectionResult {
  if (predecessorId === successorId) {
    const title = graph.tasks.get(predecessorId)?.title ?? predecessorId;
    return {
      hasCycle: true,
      cyclePathIds: [predecessorId, successorId],
      cyclePathTitles: [title, title],
      message: `Self-dependency detected: ${title} → ${title}`,
    };
  }

  // Temporarily add edge if absent
  const successors = graph.adjacency.get(predecessorId);
  const alreadyExists = successors?.has(successorId) ?? false;
  if (!successors) {
    graph.adjacency.set(predecessorId, new Set([successorId]));
  } else if (!alreadyExists) {
    successors.add(successorId);
  }

  const result = detectCycle(graph);

  // Restore graph state
  if (!alreadyExists) {
    if (!successors) {
      graph.adjacency.delete(predecessorId);
    } else {
      successors.delete(successorId);
    }
  }

  return result;
}
