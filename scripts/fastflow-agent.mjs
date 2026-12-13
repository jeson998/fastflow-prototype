#!/usr/bin/env node
/* global URLSearchParams, fetch, process */
/**
 * FastFlow v0.3.1 Zero-Dependency Agent CLI (`fastflow-agent.mjs`)
 * Usage:
 *   node scripts/fastflow-agent.mjs <command> [taskId|projectId] [options]
 *
 * Commands:
 *   health
 *   poll [--cursor <n>] [--project <id>]
 *   context <taskId>
 *   claim <taskId> [--lease <sec>] [--actor-name <name>] [--session <ref>]
 *   preflight <taskId> --lease-token <tok> --mode <ack_plan|request_reassign|ask_human> [--summary ...] [--question ...] [--option ...] [--options "A|B"] [--recommended <n>]
 *   progress <taskId> --lease-token <tok> [--stage <1..5>] [--label ...] [--detail ...]
 *   heartbeat <taskId> --lease-token <tok> [--stage <1..5>]
 *   ask <taskId> --lease-token <tok> --question <text> [--options "A|B"] [--option <text> ...] [--recommended <n>] [--context <text>] [--phase <preflight|mid_coding>] [--branch <name>] [--worktree-path <path>] [--checkpoint-summary <text>] [--progress-stage <1..5>]
 *   deliver <taskId> --lease-token <tok> --summary <text> [--changes-since-reject <text>] [--outcome <delivered|gate_failed>] [--commit <sha>] [--branch <name>] [--verify-cmd <cmd>] [--verify-exit <n>] [--reviewer-model <id>] [--reviewer-verdict <approved|changes_requested|skipped>]
 *   release <taskId> --lease-token <tok> [--reason <text>]
 *   rules <projectId>
 *
 * Environment / Global Flags:
 *   --url / FASTFLOW_API_URL / FASTFLOW_ENDPOINT / FASTFLOW_URL   (default: http://127.0.0.1:18787)
 *   --token / FASTFLOW_AGENT_TOKEN                                (required: ff_ag_...)
 */

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  const multi = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        if (key === "option" || key === "file" || key === "changed-file" || key === "planned-file") {
          multi[key] = multi[key] ?? [];
          multi[key].push(next);
        } else {
          flags[key] = next;
        }
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags, multi };
}

async function requestJson(baseUrl, token, method, path, body) {
  const url = `${baseUrl.replace(/\/+$/, "")}${path}`;
  const headers = {
    authorization: `Bearer ${token}`,
    accept: "application/json",
  };
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }
  if (!res.ok) {
    process.stderr.write(`${JSON.stringify({ status: res.status, ...parsed }, null, 2)}\n`);
    process.exit(1);
  }
  process.stdout.write(`${JSON.stringify(parsed, null, 2)}\n`);
}

async function main() {
  const { positionals, flags, multi } = parseArgs(process.argv.slice(2));
  const command = positionals[0];
  const targetId = positionals[1];

  if (!command || command === "help" || flags.help) {
    process.stdout.write(
      [
        "FastFlow v0.3.1 Agent CLI (zero-dependency)",
        "Usage: node scripts/fastflow-agent.mjs <health|poll|context|claim|preflight|progress|heartbeat|ask|deliver|release|rules> [id] [options]",
        "Flags: --url <http://127.0.0.1:18787> --token <ff_ag_...>",
      ].join("\n") + "\n",
    );
    return;
  }

  const baseUrl = String(
    flags.url ??
      process.env.FASTFLOW_API_URL ??
      process.env.FASTFLOW_ENDPOINT ??
      process.env.FASTFLOW_URL ??
      "http://127.0.0.1:18787",
  );
  const token = String(flags.token ?? process.env.FASTFLOW_AGENT_TOKEN ?? process.env.FASTFLOW_TOKEN ?? "").trim();
  if (!token) {
    process.stderr.write("Missing Agent Token: pass --token ff_ag_... or set FASTFLOW_AGENT_TOKEN\n");
    process.exit(2);
  }

  switch (command) {
    case "health":
      return requestJson(baseUrl, token, "GET", "/agent/v1/health");
    case "poll": {
      const qs = new URLSearchParams();
      if (flags.cursor !== undefined) qs.set("cursor", String(flags.cursor));
      if (flags.project !== undefined) qs.set("projectId", String(flags.project));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return requestJson(baseUrl, token, "GET", `/agent/v1/poll${suffix}`);
    }
    case "context":
      if (!targetId) throw new Error("context requires <taskId>");
      return requestJson(baseUrl, token, "GET", `/agent/v1/tasks/${encodeURIComponent(targetId)}/context`);
    case "claim":
      if (!targetId) throw new Error("claim requires <taskId>");
      return requestJson(baseUrl, token, "POST", `/agent/v1/tasks/${encodeURIComponent(targetId)}/claim`, {
        ...(flags.lease ? { leaseSeconds: Number(flags.lease) } : {}),
        ...(flags["actor-name"] ? { actorName: String(flags["actor-name"]) } : {}),
        ...(flags.session ? { sessionRef: String(flags.session) } : {}),
      });
    case "preflight": {
      if (!targetId) throw new Error("preflight requires <taskId>");
      const pipedOptions =
        typeof flags.options === "string"
          ? flags.options
              .split("|")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
      const mergedOptions = [...(multi.option ?? []), ...pipedOptions];
      return requestJson(baseUrl, token, "POST", `/agent/v1/tasks/${encodeURIComponent(targetId)}/preflight`, {
        leaseToken: String(flags["lease-token"] ?? ""),
        mode: String(flags.mode ?? "ack_plan"),
        ...(flags.summary ? { summary: String(flags.summary) } : {}),
        ...(multi["planned-file"] ? { plannedFiles: multi["planned-file"] } : {}),
        ...(flags["suggested-stage"] ? { suggestedStageSlot: String(flags["suggested-stage"]) } : {}),
        ...(flags.reason ? { reason: String(flags.reason) } : {}),
        ...(flags.question ? { question: String(flags.question) } : {}),
        ...(mergedOptions.length > 0 ? { options: mergedOptions } : {}),
        ...(flags.recommended !== undefined ? { recommendedIndex: Number(flags.recommended) } : {}),
        ...(flags.context ? { context: String(flags.context) } : {}),
      });
    }
    case "progress":
    case "heartbeat":
      if (!targetId) throw new Error(`${command} requires <taskId>`);
      return requestJson(baseUrl, token, "POST", `/agent/v1/tasks/${encodeURIComponent(targetId)}/progress`, {
        leaseToken: String(flags["lease-token"] ?? ""),
        ...(flags.stage ? { stage: Number(flags.stage) } : {}),
        ...(flags.label ? { label: String(flags.label) } : {}),
        ...(flags.detail ? { detail: String(flags.detail) } : {}),
        ...(flags.extend ? { extendSeconds: Number(flags.extend) } : {}),
      });
    case "ask": {
      if (!targetId) throw new Error("ask requires <taskId>");
      const pipedOptions =
        typeof flags.options === "string"
          ? flags.options
              .split("|")
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
      const mergedOptions = [...(multi.option ?? []), ...pipedOptions];
      const hasCheckpoint = Boolean(
        flags.branch || flags["worktree-path"] || flags["checkpoint-summary"] || flags["progress-stage"],
      );
      const checkpoint = hasCheckpoint
        ? {
            ...(flags.branch ? { workBranch: String(flags.branch) } : {}),
            ...(flags["worktree-path"] ? { worktreePath: String(flags["worktree-path"]) } : {}),
            ...(flags["checkpoint-summary"] ? { completedSummary: String(flags["checkpoint-summary"]) } : {}),
            ...(flags["progress-stage"] ? { progressStage: Number(flags["progress-stage"]) } : {}),
          }
        : undefined;
      return requestJson(baseUrl, token, "POST", `/agent/v1/tasks/${encodeURIComponent(targetId)}/ask`, {
        leaseToken: String(flags["lease-token"] ?? ""),
        question: String(flags.question ?? ""),
        options: mergedOptions,
        ...(flags.recommended !== undefined ? { recommendedIndex: Number(flags.recommended) } : {}),
        ...(flags.context ? { context: String(flags.context) } : {}),
        ...(flags.phase ? { phase: String(flags.phase) } : {}),
        ...(checkpoint ? { checkpoint } : {}),
      });
    }
    case "deliver":
      if (!targetId) throw new Error("deliver requires <taskId>");
      return requestJson(baseUrl, token, "POST", `/agent/v1/tasks/${encodeURIComponent(targetId)}/deliver`, {
        leaseToken: String(flags["lease-token"] ?? ""),
        outcome: String(flags.outcome ?? "delivered"),
        summary: String(flags.summary ?? "已完成交付"),
        ...(flags["changes-since-reject"] ? { changesSinceLastReject: String(flags["changes-since-reject"]) } : {}),
        ...(flags.commit ? { commitSha: String(flags.commit) } : {}),
        ...(flags.branch ? { branch: String(flags.branch) } : {}),
        ...(flags.pr ? { prUrl: String(flags.pr) } : {}),
        ...(multi["changed-file"] ? { changedFiles: multi["changed-file"] } : {}),
        ...(flags["verify-cmd"] ? { verifyCommand: String(flags["verify-cmd"]) } : {}),
        ...(flags["verify-exit"] !== undefined ? { verifyExitCode: Number(flags["verify-exit"]) } : {}),
        ...(flags["verify-summary"] ? { verifySummary: String(flags["verify-summary"]) } : {}),
        ...(flags["reviewer-model"] ? { reviewerModelId: String(flags["reviewer-model"]) } : {}),
        ...(flags["reviewer-verdict"] ? { reviewerVerdict: String(flags["reviewer-verdict"]) } : {}),
        ...(flags["reviewer-notes"] ? { reviewerNotes: String(flags["reviewer-notes"]) } : {}),
      });
    case "release":
      if (!targetId) throw new Error("release requires <taskId>");
      return requestJson(baseUrl, token, "POST", `/agent/v1/tasks/${encodeURIComponent(targetId)}/release`, {
        leaseToken: String(flags["lease-token"] ?? ""),
        ...(flags.reason ? { reason: String(flags.reason) } : {}),
      });
    case "rules":
      if (!targetId) throw new Error("rules requires <projectId>");
      return requestJson(baseUrl, token, "GET", `/agent/v1/projects/${encodeURIComponent(targetId)}/rules`);
    default:
      throw new Error(`Unknown command: ${command}`);
  }
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
