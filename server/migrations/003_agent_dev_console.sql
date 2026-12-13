-- FastFlow v0.3.0: Human-Agent Dev Console & Editable Orchestration Studio
-- Safe incremental migration on top of 001_initial.sql & 002_auth_sessions.sql

ALTER TYPE sync_entity_type ADD VALUE IF NOT EXISTS 'member';
ALTER TYPE sync_entity_type ADD VALUE IF NOT EXISTS 'task_event';
ALTER TYPE sync_entity_type ADD VALUE IF NOT EXISTS 'project_rule';
ALTER TYPE sync_entity_type ADD VALUE IF NOT EXISTS 'orchestration_config';

-- 1. Agent minimal-privilege tokens (strictly isolated from human auth_sessions & finance)
CREATE TABLE IF NOT EXISTS agent_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  label TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes TEXT[] NOT NULL DEFAULT ARRAY[
    'tasks:read', 'tasks:work', 'projects:dev_read', 'rules:read', 'orchestration:read_rendered'
  ],
  allowed_project_ids TEXT[],
  created_by UUID NOT NULL REFERENCES users(id),
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS agent_tokens_workspace_active_idx
  ON agent_tokens (workspace_id, agent_id) WHERE revoked_at IS NULL;

-- 2. Materialized task current state for atomic CAS claim & concurrency gating
CREATE TABLE IF NOT EXISTS task_current_state (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  project_id TEXT,
  assignee_id TEXT NOT NULL,
  column_name TEXT,
  execution_state TEXT NOT NULL DEFAULT 'idle',
  stage_slot TEXT,
  target_actor_type TEXT NOT NULL DEFAULT 'any',
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  retry_count INT NOT NULL DEFAULT 0,
  max_retries INT NOT NULL DEFAULT 3,
  version BIGINT NOT NULL DEFAULT 1,
  payload JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, task_id)
);

CREATE INDEX IF NOT EXISTS task_current_state_claimable_idx
  ON task_current_state (workspace_id, project_id, column_name, execution_state)
  WHERE completed = FALSE;

-- 3. Project dev profiles (financial budget columns are intentionally absent)
CREATE TABLE IF NOT EXISTS project_dev_profiles (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  repo_path TEXT,
  repo_url TEXT,
  default_branch TEXT NOT NULL DEFAULT 'main',
  verify_command TEXT,
  dispatch_policy TEXT NOT NULL DEFAULT 'any',
  preferred_agent_id TEXT,
  max_concurrency INT NOT NULL DEFAULT 1,
  auto_approve_low_risk BOOLEAN NOT NULL DEFAULT FALSE,
  prompt_addendum TEXT,
  stage_model_overrides JSONB,
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, project_id)
);

-- 4. Atomic task claim leases (20-minute TTL + heartbeat renewal + Reaper)
CREATE TABLE IF NOT EXISTS task_leases (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  project_id TEXT,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('human', 'agent')),
  lease_token TEXT NOT NULL UNIQUE,
  session_ref TEXT,
  assigned_model_id TEXT,
  assigned_provider TEXT,
  escalated_from_model_id TEXT,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (workspace_id, task_id)
);

CREATE INDEX IF NOT EXISTS task_leases_project_expires_idx
  ON task_leases (workspace_id, project_id, expires_at);

-- 5. Append-only task audit trail & 0-token monotonic poll cursor
CREATE TABLE IF NOT EXISTS task_audit_events (
  seq BIGSERIAL PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL,
  project_id TEXT,
  event_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('human', 'agent', 'system')),
  summary TEXT NOT NULL,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS task_audit_events_ws_seq_idx
  ON task_audit_events (workspace_id, seq ASC);
CREATE INDEX IF NOT EXISTS task_audit_events_task_idx
  ON task_audit_events (workspace_id, task_id, seq DESC);

-- 6. Project dev rules promoted from human review feedback
CREATE TABLE IF NOT EXISTS project_rules (
  id TEXT NOT NULL,
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  content TEXT NOT NULL,
  source_task_id TEXT,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  version BIGINT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id)
);

CREATE INDEX IF NOT EXISTS project_rules_ws_proj_status_idx
  ON project_rules (workspace_id, project_id, status);

-- 7. Editable orchestration stage configs (models + prompt templates per workspace)
CREATE TABLE IF NOT EXISTS orchestration_stage_configs (
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  stage_key TEXT NOT NULL,
  payload JSONB NOT NULL,
  version BIGINT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, stage_key)
);
