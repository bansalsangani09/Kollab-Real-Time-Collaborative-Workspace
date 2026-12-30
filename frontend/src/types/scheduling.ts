import type { TaskPriority, TaskStatus } from './task';

export type RiskCategory = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface BlockerInfo {
  taskId: string;
  title: string;
  status: TaskStatus;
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
  score: number;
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
  bottlenecks: Array<{
    taskId: string;
    title: string;
    downstreamCount: number;
    isCritical: boolean;
  }>;
  immediateAttentionTaskIds: string[];
  deadlineRiskTaskIds: string[];
  disclaimer: string;
}

export interface ComputedTaskSchedule {
  taskId: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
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

export interface WorkspaceSchedulePayload {
  workspaceId: string;
  scheduleRevision: number;
  schedule: ComputedScheduleResult;
}

export interface DependencyEdgeItem {
  id: string;
  predecessorId: string;
  successorId: string;
  isCritical?: boolean;
  predecessor?: { id: string; title: string; status: TaskStatus };
  successor?: { id: string; title: string; status: TaskStatus };
}

export interface GraphPayload {
  workspaceId: string;
  scheduleRevision: number;
  nodes: ComputedTaskSchedule[];
  edges: DependencyEdgeItem[];
  executionLevels: string[][];
  criticalTaskIds: string[];
  representativeCriticalPaths: string[][];
}

export interface SimulationAdjustment {
  durationOverrides?: Record<string, number>;
  delayDays?: Record<string, number>;
  addDependencies?: Array<{ predecessorId: string; successorId: string }>;
  removeDependencies?: Array<{ predecessorId: string; successorId: string }>;
  projectStartDate?: string | null;
}

export interface SimulationResponse {
  workspaceId: string;
  scheduleRevision: number;
  valid: boolean;
  cycleError?: {
    hasCycle: boolean;
    cyclePathIds: string[];
    cyclePathTitles: string[];
    message: string | null;
  };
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

export interface TaskNeighborsResponse {
  taskId: string;
  predecessors: Array<{
    dependencyId: string;
    id: string;
    title: string;
    status: TaskStatus;
    priority: TaskPriority;
    estimatedDuration: number;
    dueDate: string | null;
  }>;
  successors: Array<{
    dependencyId: string;
    id: string;
    title: string;
    status: TaskStatus;
    priority: TaskPriority;
    estimatedDuration: number;
    dueDate: string | null;
  }>;
}
