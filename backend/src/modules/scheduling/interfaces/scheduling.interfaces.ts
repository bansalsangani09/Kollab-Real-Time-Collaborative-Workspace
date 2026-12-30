export type SchedulingTaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
export type SchedulingTaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type RiskCategory = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface SchedulableTask {
  id: string;
  title: string;
  status: SchedulingTaskStatus;
  priority: SchedulingTaskPriority;
  estimatedDuration: number; // positive integer calendar days
  dueDate: Date | null;
  plannedStartDate: Date | null;
  plannedEndDate: Date | null;
  actualStartDate: Date | null;
  actualEndDate: Date | null;
  assigneeId: string | null;
  assigneeName?: string | null;
  version: number;
}

export interface DependencyEdge {
  id?: string;
  predecessorId: string;
  successorId: string;
}

export interface TaskGraph {
  /** All task IDs in deterministic order */
  nodeIds: string[];
  /** Quick lookup map: taskId -> task data */
  tasks: Map<string, SchedulableTask>;
  /** Forward adjacency list: predecessorId -> Set of successorIds */
  adjacency: Map<string, Set<string>>;
  /** Reverse adjacency list: successorId -> Set of predecessorIds */
  reverseAdjacency: Map<string, Set<string>>;
  /** In-degree map: taskId -> number of predecessors */
  inDegree: Map<string, number>;
  /** Duration map: taskId -> effective duration in integer calendar days */
  durations: Map<string, number>;
  /** Dependency edge list */
  edges: DependencyEdge[];
}

export interface CycleDetectionResult {
  hasCycle: boolean;
  cyclePathIds: string[];
  cyclePathTitles: string[];
  message: string | null;
}

export interface TopologicalSortResult {
  valid: boolean;
  order: string[];
  /** Tasks grouped into parallel execution waves (Kahn levels) */
  levels: string[][];
  processedCount: number;
  totalCount: number;
  error?: string;
}

export interface CriticalPathTaskMetrics {
  taskId: string;
  earliestStart: number; // day offset from project start
  earliestFinish: number;
  latestStart: number;
  latestFinish: number;
  totalSlack: number;
  isCritical: boolean;
  duration: number;
  forecastStartDate: Date;
  forecastEndDate: Date;
  deadlineVarianceDays: number | null; // negative = behind deadline
}

export interface CriticalPathResult {
  metrics: Map<string, CriticalPathTaskMetrics>;
  criticalTaskIds: string[];
  criticalEdges: Array<{ predecessorId: string; successorId: string }>;
  /** Bounded set of representative critical paths to avoid exponential blowup */
  representativePaths: string[][];
  projectDurationDays: number;
  estimatedCompletionDate: Date;
  projectDeadlineVarianceDays: number | null;
}

export interface BlockerInfo {
  taskId: string;
  title: string;
  status: SchedulingTaskStatus;
  overdue: boolean;
  dueDate: string | null;
  reason: string;
}

export interface TaskScheduleStatus {
  taskId: string;
  isBlocked: boolean;
  isReady: boolean;
  hasMultipleBlockers: boolean;
  hasOverduePredecessor: boolean;
  hasReopenedPredecessorConflict: boolean;
  exceedsDeadline: boolean;
  blockingPredecessors: BlockerInfo[];
  downstreamCount: number;
  reasons: string[];
}

export interface RiskAssessment {
  taskId: string;
  title: string;
  score: number; // 0 to 100 heuristic score
  category: RiskCategory;
  factors: string[];
  recommendedActions: string[];
  blockingPredecessorIds: string[];
  downstreamImpactCount: number;
  isCritical: boolean;
  totalSlack: number;
}

export interface ProjectRiskSummary {
  overallScore: number;
  overallCategory: RiskCategory;
  tasks: RiskAssessment[];
  bottlenecks: Array<{ taskId: string; title: string; downstreamCount: number; isCritical: boolean }>;
  immediateAttentionTaskIds: string[];
  deadlineRiskTaskIds: string[];
  disclaimer: string;
}

export interface ComputedTaskSchedule {
  taskId: string;
  title: string;
  status: SchedulingTaskStatus;
  priority: SchedulingTaskPriority;
  assigneeId: string | null;
  assigneeName: string | null;
  version: number;
  estimatedDuration: number;
  effectiveDuration: number;
  dueDate: string | null;
  plannedStartDate: string | null;
  plannedEndDate: string | null;
  actualStartDate: string | null;
  actualEndDate: string | null;
  forecastStartDate: string;
  forecastEndDate: string;
  earliestStart: number;
  earliestFinish: number;
  latestStart: number;
  latestFinish: number;
  totalSlack: number;
  isCritical: boolean;
  deadlineVarianceDays: number | null;
  predecessorIds: string[];
  successorIds: string[];
  executionLevel: number;
  blockingStatus: TaskScheduleStatus;
  risk: RiskAssessment;
}

export interface ComputedScheduleResult {
  projectStartDate: string;
  targetCompletionDate: string | null;
  projectDurationDays: number;
  estimatedCompletionDate: string;
  projectDeadlineVarianceDays: number | null;
  topologicalOrder: string[];
  executionLevels: string[][];
  criticalTaskIds: string[];
  criticalEdges: Array<{ predecessorId: string; successorId: string }>;
  representativeCriticalPaths: string[][];
  tasks: ComputedTaskSchedule[];
  blockedTaskIds: string[];
  readyTaskIds: string[];
  riskSummary: ProjectRiskSummary;
  assumptions: string[];
}

export interface SimulationAdjustment {
  durationOverrides?: Record<string, number>; // taskId -> new positive integer days
  delayDays?: Record<string, number>; // taskId -> extra days added
  addDependencies?: Array<{ predecessorId: string; successorId: string }>;
  removeDependencies?: Array<{ predecessorId: string; successorId: string }>;
  projectStartDate?: string | null;
}

export interface SimulationComparisonResult {
  valid: boolean;
  cycleError?: CycleDetectionResult;
  originalDurationDays: number;
  simulatedDurationDays: number;
  durationDeltaDays: number;
  originalCompletionDate: string;
  simulatedCompletionDate: string;
  completionDateDeltaDays: number;
  originalDeadlineVarianceDays: number | null;
  simulatedDeadlineVarianceDays: number | null;
  affectedTaskIds: string[];
  newlyCriticalTaskIds: string[];
  noLongerCriticalTaskIds: string[];
  slackChanges: Array<{
    taskId: string;
    title: string;
    originalSlack: number;
    simulatedSlack: number;
    delta: number;
  }>;
  originalSchedule: ComputedScheduleResult;
  simulatedSchedule: ComputedScheduleResult;
}
