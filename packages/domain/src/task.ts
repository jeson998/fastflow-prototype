import type { ActorType, MemberId } from "./member";
import type { OrchestrationModelProvider, OrchestrationStageKey } from "./orchestration";
import type { ProjectId } from "./project";

export type TaskId = string;
export type { MemberId };

export type TaskPriority = "high" | "mid" | "low" | null;
export type TaskColumn = "backlog" | "week" | "doing" | "review" | "done" | null;
export type TaskRecurrenceFrequency = "daily" | "weekly" | "monthly";

export type TaskExecutionState =
  | "idle"
  | "queued"
  | "claimed"
  | "preflight"
  | "coding"
  | "verifying"
  | "cross_reviewing"
  | "awaiting_human_review"
  | "needs_decision"
  | "completed";

export type TaskComplexityTier = "S" | "M" | "L";
export type TaskTargetActorType = "any" | "agent" | "human";
export type TaskRiskLevel = "low" | "medium" | "high";

export interface TaskClaimLease {
  actorId: MemberId;
  actorName: string;
  actorType: ActorType;
  leaseToken?: string;
  claimedAt: string;
  leaseExpiresAt: string;
  lastHeartbeatAt: string;
  sessionRef?: string | null;
  assignedModelId?: string | null;
  assignedProvider?: OrchestrationModelProvider | null;
  escalatedFromModelId?: string | null;
}

export interface TaskPreflightPlan {
  summary: string;
  plannedFiles: string[];
  submittedAt: string;
}

export type TaskProgressPulseStage = 1 | 2 | 3 | 4 | 5;

export interface TaskProgressPulse {
  stage: TaskProgressPulseStage;
  label: string;
  detail?: string | null;
  updatedAt: string;
}

export interface TaskHumanSteer {
  id: string;
  instruction: string;
  createdAt: string;
  authorName: string;
  deliveredAt?: string | null;
}

export type ClarificationPhase = "preflight" | "mid_coding";

export interface TaskCheckpoint {
  workBranch?: string | null;
  worktreePath?: string | null;
  completedSummary?: string | null;
  progressStage?: TaskProgressPulseStage | null;
  savedAt?: string;
}

export interface ClarificationHumanAnswer {
  selectedOption?: string | null;
  freeText?: string | null;
  combinedReply: string;
  answeredBy: string;
  answeredAt: string;
}

export interface ClarificationRound {
  id: string;
  round: number;
  phase: ClarificationPhase;
  actorId: MemberId;
  actorName: string;
  question: string;
  options: string[];
  recommendedIndex?: number;
  context?: string | null;
  checkpoint?: TaskCheckpoint | null;
  askedAt: string;
  humanAnswer?: ClarificationHumanAnswer | null;
}

export interface TaskPendingDecision {
  id?: string;
  round?: number;
  phase?: ClarificationPhase;
  kind: "clarification" | "circuit_breaker";
  question: string;
  options: string[];
  recommendedIndex?: number;
  context?: string | null;
  checkpoint?: TaskCheckpoint | null;
  createdAt: string;
  selectedOption?: string | null;
  freeText?: string | null;
  answer?: string | null;
  answeredBy?: string | null;
  answeredAt?: string | null;
}

export interface TaskDeliveryReceipt {
  id?: string;
  round?: number;
  actorId: MemberId;
  actorName: string;
  actorType: ActorType;
  summary: string;
  changesSinceLastReject?: string | null;
  previousRejectReason?: string | null;
  commitSha?: string | null;
  prUrl?: string | null;
  branch?: string | null;
  changedFiles?: string[];
  verifyCommand?: string | null;
  verifyExitCode?: number | null;
  verifySummary?: string | null;
  reviewerModelId?: string | null;
  reviewerVerdict?: "approved" | "changes_requested" | "skipped" | null;
  reviewerNotes?: string | null;
  durationSec?: number | null;
  deliveredAt: string;
}

export type DeliveryReceipt = TaskDeliveryReceipt;

export interface TaskReviewFeedback {
  round: number;
  reason: string;
  reviewerId?: MemberId;
  reviewerName: string;
  promotedRuleId?: string | null;
  createdAt: string;
}

export type TaskAuditEventType =
  | "created"
  | "decomposed"
  | "queued"
  | "claimed"
  | "model_escalated"
  | "preflight_ack"
  | "reassign_requested"
  | "progress"
  | "human_steer_sent"
  | "human_steer_delivered"
  | "decision_requested"
  | "decision_answered"
  | "delivered"
  | "gate_failed"
  | "approved"
  | "auto_approved"
  | "changes_requested"
  | "circuit_broken"
  | "circuit_reset"
  | "lease_expired"
  | "dependency_unblocked"
  | "human_takeover"
  | "rule_promoted";

export interface TaskAuditEvent {
  seq?: number;
  id: string;
  taskId: TaskId;
  projectId: ProjectId | null;
  eventType: TaskAuditEventType;
  actorId: MemberId;
  actorName: string;
  actorType: ActorType | "system";
  summary: string;
  meta?: Record<string, unknown>;
  occurredAt: string;
}

export interface TaskRecurrence {
  frequency: TaskRecurrenceFrequency;
  interval?: number;
}

export interface TaskComment {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface TaskSubtaskRecord {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: TaskId;
  title: string;
  projectId: ProjectId | null;
  assigneeId: MemberId;
  collaboratorIds: MemberId[];
  priority: TaskPriority;
  dueDate: string | null;
  column: TaskColumn;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
  deviceId: string | null;
  subtasks?: TaskSubtaskRecord[];
  blockedByIds?: TaskId[];
  startDate?: string | null;
  estimateHours?: number | null;
  isMilestone?: boolean;
  recurrence?: TaskRecurrence | null;
  comments?: TaskComment[];
  sourceNoteId?: string | null;
  summary?: string;
  executionState?: TaskExecutionState;
  complexityTier?: TaskComplexityTier;
  targetActorType?: TaskTargetActorType;
  stageSlot?: OrchestrationStageKey;
  writeScope?: string[];
  acceptanceCriteria?: string;
  verifyCommandOverride?: string | null;
  riskLevel?: TaskRiskLevel;
  parentTaskId?: TaskId | null;
  retryCount?: number;
  maxRetries?: number;
  workBranch?: string | null;
  prUrl?: string | null;
  claimLease?: TaskClaimLease | null;
  preflightPlan?: TaskPreflightPlan | null;
  progressPulse?: TaskProgressPulse | null;
  pendingHumanSteer?: TaskHumanSteer | null;
  pendingDecision?: TaskPendingDecision | null;
  clarificationThread?: ClarificationRound[];
  latestCheckpoint?: TaskCheckpoint | null;
  deliveryReceipt?: TaskDeliveryReceipt | null;
  deliveryHistory?: TaskDeliveryReceipt[];
  lastFeedback?: TaskReviewFeedback | null;
  reviewFeedbackHistory?: TaskReviewFeedback[];
}

export interface CreateTaskInput {
  title: string;
  projectId?: ProjectId | null;
  assigneeId: MemberId;
  collaboratorIds?: MemberId[];
  priority?: TaskPriority;
  dueDate?: string | null;
  startDate?: string | null;
  estimateHours?: number | null;
  isMilestone?: boolean;
  recurrence?: TaskRecurrence | null;
  blockedByIds?: TaskId[];
  subtasks?: TaskSubtaskRecord[];
  comments?: TaskComment[];
  sourceNoteId?: string | null;
  summary?: string;
  column?: TaskColumn;
  executionState?: TaskExecutionState;
  complexityTier?: TaskComplexityTier;
  targetActorType?: TaskTargetActorType;
  stageSlot?: OrchestrationStageKey;
  writeScope?: string[];
  acceptanceCriteria?: string;
  verifyCommandOverride?: string | null;
  riskLevel?: TaskRiskLevel;
  parentTaskId?: TaskId | null;
  retryCount?: number;
  maxRetries?: number;
  workBranch?: string | null;
  prUrl?: string | null;
}
