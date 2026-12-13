import type { OrchestrationStageKey } from "./orchestration";

export type MemberId = string;
export type ActorType = "human" | "agent";
export type MemberKind = ActorType;

export interface AgentTokenMetadata {
  id: string;
  agentId: MemberId;
  label: string;
  tokenPrefix: string;
  scopes: string[];
  allowedProjectIds?: string[] | null;
  revokedAt?: string | null;
  lastUsedAt?: string | null;
  createdAt: string;
}

export interface AgentProfile {
  capabilities: string[];
  defaultStageSlot: OrchestrationStageKey;
  isActive: boolean;
  runtimeHint?: string;
  tokenPrefix?: string | null;
  lastPollAt?: string | null;
}

export interface WorkspaceMember {
  id: MemberId;
  name: string;
  short: string;
  role: string;
  dotColor: string;
  actorType: ActorType;
  agent?: AgentProfile | null;
  version?: number;
  updatedAt?: string;
}

export function normalizeWorkspaceMember(
  raw: Omit<WorkspaceMember, "actorType"> & { actorType?: ActorType; kind?: ActorType },
): WorkspaceMember {
  const actorType: ActorType = raw.actorType ?? raw.kind ?? (raw.agent ? "agent" : "human");
  return {
    ...raw,
    actorType,
    agent:
      actorType === "agent"
        ? {
            capabilities: raw.agent?.capabilities ?? [],
            defaultStageSlot: raw.agent?.defaultStageSlot ?? "core_build",
            isActive: raw.agent?.isActive ?? true,
            runtimeHint: raw.agent?.runtimeHint ?? "custom",
            tokenPrefix: raw.agent?.tokenPrefix ?? null,
            lastPollAt: raw.agent?.lastPollAt ?? null,
          }
        : null,
  };
}
