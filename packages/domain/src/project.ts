import type { OrchestrationStageKey, ProjectStageModelOverride } from "./orchestration";

export type ProjectId = string;

export type ProjectDispatchPolicy = "any" | "agent_preferred" | "assigned_agent" | "human_only";

export interface ProjectDevRule {
  id: string;
  projectId: ProjectId;
  content: string;
  sourceTaskId?: string | null;
  createdBy: string;
  status: "active" | "pending_writeback" | "synced_to_repo" | "archived";
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface Project {
  id: ProjectId;
  name: string;
  color: string;
  isTeam: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  version?: number;
  repoPath?: string | null;
  repoUrl?: string | null;
  defaultBranch?: string | null;
  verifyCommand?: string | null;
  dispatchPolicy?: ProjectDispatchPolicy;
  preferredAgentId?: string | null;
  maxConcurrency?: number;
  autoApproveLowRisk?: boolean;
  promptAddendum?: string | null;
  stageModelOverrides?: Partial<Record<OrchestrationStageKey, ProjectStageModelOverride>> | null;
}

export interface AgentSafeProjectView {
  id: ProjectId;
  name: string;
  color: string;
  isTeam: boolean;
  archived: boolean;
  repoPath: string | null;
  repoUrl: string | null;
  defaultBranch: string;
  verifyCommand: string | null;
  dispatchPolicy: ProjectDispatchPolicy;
  preferredAgentId: string | null;
  maxConcurrency: number;
  autoApproveLowRisk: boolean;
  promptAddendum: string | null;
  stageModelOverrides: Partial<Record<OrchestrationStageKey, ProjectStageModelOverride>> | null;
}

/**
 * Allowlist-only projection for /agent/v1/* endpoints.
 * Strictly strips any financial fields (monthlyBudget, quarterlyBudget, budgetConfig, etc.).
 */
export function sanitizeProjectForAgent(project: Project & Record<string, unknown>): AgentSafeProjectView {
  return {
    id: project.id,
    name: project.name,
    color: project.color,
    isTeam: Boolean(project.isTeam),
    archived: Boolean(project.archived),
    repoPath: project.repoPath ?? null,
    repoUrl: project.repoUrl ?? null,
    defaultBranch: project.defaultBranch?.trim() || "main",
    verifyCommand: project.verifyCommand ?? null,
    dispatchPolicy: project.dispatchPolicy ?? "any",
    preferredAgentId: project.preferredAgentId ?? null,
    maxConcurrency:
      typeof project.maxConcurrency === "number" && Number.isFinite(project.maxConcurrency)
        ? Math.max(1, Math.min(8, Math.floor(project.maxConcurrency)))
        : 1,
    autoApproveLowRisk: Boolean(project.autoApproveLowRisk),
    promptAddendum: project.promptAddendum ?? null,
    stageModelOverrides: project.stageModelOverrides ?? null,
  };
}
