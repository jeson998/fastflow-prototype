#!/usr/bin/env node
/* global Buffer, URLSearchParams, fetch, process */
/**
 * FastFlow v0.3.3 Zero-Dependency Native MCP Server (`fastflow-mcp.mjs`)
 *
 * Bridges any MCP-capable coding agent (Claude Code, Codex, Antigravity, Cursor)
 * directly to FastFlow Desktop Loopback (`http://127.0.0.1:18787`) or FastFlow Server
 * using strict `/agent/v1/*` finance-isolated endpoints.
 *
 * Supports both stdio framings automatically:
 *   1. Content-Length header framing (LSP / MCP spec)
 *   2. Newline-delimited JSON-RPC 2.0 (NDJSON)
 *
 * Configuration:
 *   FASTFLOW_API_URL / --url      (default: http://127.0.0.1:18787)
 *   FASTFLOW_AGENT_TOKEN / --token (required: ff_ag_...)
 */

const SERVER_INFO = {
  name: "fastflow-mcp",
  version: "0.3.3",
};

const DEFAULT_PROTOCOL_VERSION = "2024-11-05";

const TOOLS = [
  {
    name: "fastflow_poll_tasks",
    description:
      "0-Token 巡检当前可认领任务、刚获得人类答复的任务与最新增量唤醒事件（仅调用 /agent/v1/poll，严守财务隔离）。",
    inputSchema: {
      type: "object",
      properties: {
        cursor: {
          type: "integer",
          minimum: 0,
          description: "上次巡检返回的增量事件游标（首次传 0）。",
        },
        projectId: {
          type: "string",
          description: "可选项目 ID 过滤。",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "fastflow_claim_task",
    description:
      "原子认领一张研发任务并返回 leaseToken、完整 dispatchBrief、历轮问答记录(clarificationThread)、历史打回记录(deliveryHistory)与写码中途挂起检查点(latestCheckpoint)。",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "目标任务 ID。" },
        leaseSeconds: {
          type: "integer",
          minimum: 60,
          maximum: 3600,
          description: "租约时长（秒），默认 1200 秒（20 分钟）。",
        },
        actorName: { type: "string", description: "可选执行者展示名称。" },
        sessionRef: { type: "string", description: "可选 Agent 会话引用标识。" },
        expectedVersion: { type: "integer", minimum: 1, description: "可选乐观锁版本号。" },
      },
      required: ["taskId"],
      additionalProperties: false,
    },
  },
  {
    name: "fastflow_preflight_handshake",
    description:
      "提交 30s 探路握手：确认拟改方案(ack_plan)、协商改派槽位(request_reassign)或发起首轮业务澄清提问(ask_human)。",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "目标任务 ID。" },
        leaseToken: { type: "string", description: "claim 返回的活跃租约令牌。" },
        mode: {
          type: "string",
          enum: ["ack_plan", "request_reassign", "ask_human"],
          description: "探路动作类型。",
        },
        summary: { type: "string", description: "ack_plan 时的 50 字内拟改方案摘要。" },
        plannedFiles: {
          type: "array",
          items: { type: "string" },
          description: "计划修改的文件路径清单。",
        },
        suggestedStageSlot: {
          type: "string",
          enum: ["triage_decompose", "preflight_handshake", "core_build", "ui_craft", "fast_sprint", "cross_review"],
          description: "request_reassign 时建议改派的目标阶段槽位。",
        },
        reason: { type: "string", description: "request_reassign 原因。" },
        question: { type: "string", description: "ask_human 时向人类提出的核心问题。" },
        options: {
          type: "array",
          items: { type: "string" },
          description: "ask_human 时提供的快捷选项列表（可选）。",
        },
        recommendedIndex: { type: "integer", minimum: 0, description: "推荐选项索引。" },
        context: { type: "string", description: "提问背景补充说明。" },
      },
      required: ["taskId", "leaseToken", "mode"],
      additionalProperties: false,
    },
  },
  {
    name: "fastflow_ask_human",
    description:
      "在探路(preflight)或写码中途(mid_coding)随时发起第 1/2/3...N 轮连续追问：自动释放活跃租约实现 0-Token 等待、安全保存 workBranch/worktree/progress 检查点，且严禁扣除失败重试次数。",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "目标任务 ID。" },
        leaseToken: { type: "string", description: "当前活跃租约令牌。" },
        question: { type: "string", description: "需要人类拍板或澄清的问题。" },
        options: {
          type: "array",
          items: { type: "string" },
          description: "可选快捷选项列表（支持人类直接点选或自由输入）。",
        },
        recommendedIndex: { type: "integer", minimum: 0, description: "可选推荐选项下标。" },
        context: { type: "string", description: "可选上下文背景说明。" },
        phase: {
          type: "string",
          enum: ["preflight", "mid_coding"],
          description: "提问所处阶段（默认自动根据当前进度推断）。",
        },
        checkpoint: {
          type: "object",
          description: "写码中途挂起前保存的代码与进度检查点，下次 claim 原样归还。",
          properties: {
            workBranch: { type: "string", description: "当前未合入的工作分支名（如 feat/xxx）。" },
            worktreePath: { type: "string", description: "当前工作树或仓库路径。" },
            completedSummary: { type: "string", description: "挂起前已完成的工作摘要。" },
            progressStage: {
              type: "integer",
              minimum: 1,
              maximum: 5,
              description: "挂起时所处的 1..5 阶段脉冲。",
            },
          },
          additionalProperties: false,
        },
      },
      required: ["taskId", "leaseToken", "question"],
      additionalProperties: false,
    },
  },
  {
    name: "fastflow_report_progress",
    description: "续期当前任务租约、汇报 1..5 阶段进度脉冲，并实时收取人类发送的中途叮嘱(humanSteer)。",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "目标任务 ID。" },
        leaseToken: { type: "string", description: "当前活跃租约令牌。" },
        stage: {
          type: "integer",
          minimum: 1,
          maximum: 5,
          description: "1=探路确认, 2=编码实现, 3=门禁自测, 4=异构审查, 5=待复核。",
        },
        label: { type: "string", description: "可选自定义阶段标签。" },
        detail: { type: "string", description: "当前阶段进展细节。" },
        extendSeconds: { type: "integer", minimum: 60, maximum: 3600, description: "续期秒数。" },
      },
      required: ["taskId", "leaseToken"],
      additionalProperties: false,
    },
  },
  {
    name: "fastflow_submit_delivery",
    description:
      "提交第 N 版交付反馈单（自动递增版次并归档 deliveryHistory；支持填写 changesSinceLastReject 增量修改说明），或上报门禁失败(gate_failed)。",
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string", description: "目标任务 ID。" },
        leaseToken: { type: "string", description: "当前活跃租约令牌。" },
        summary: { type: "string", description: "本次交付核心摘要。" },
        outcome: {
          type: "string",
          enum: ["delivered", "gate_failed"],
          description: "交付结果，默认 delivered。",
        },
        changesSinceLastReject: {
          type: "string",
          description: "针对上轮人类打回批注的增量修改说明（第 2/3 版强烈建议填写）。",
        },
        commitSha: { type: "string", description: "提交 Commit SHA。" },
        branch: { type: "string", description: "交付分支名。" },
        prUrl: { type: "string", description: "可选 PR 链接。" },
        changedFiles: {
          type: "array",
          items: { type: "string" },
          description: "改动文件清单。",
        },
        verifyCommand: { type: "string", description: "执行的门禁命令。" },
        verifyExitCode: { type: "integer", description: "门禁命令真实退出码（0 为通过）。" },
        verifySummary: { type: "string", description: "门禁验证摘要。" },
        reviewerModelId: { type: "string", description: "异构审查模型 ID。" },
        reviewerVerdict: {
          type: "string",
          enum: ["approved", "changes_requested", "skipped"],
          description: "异构审查结论。",
        },
        reviewerNotes: { type: "string", description: "异构审查备注。" },
        failureReason: { type: "string", description: "outcome=gate_failed 时的失败原因。" },
      },
      required: ["taskId", "leaseToken", "summary"],
      additionalProperties: false,
    },
  },
];

function parseCliConfig(argv) {
  let url = null;
  let token = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--url" && argv[i + 1]) {
      url = argv[i + 1];
      i += 1;
    } else if (arg === "--token" && argv[i + 1]) {
      token = argv[i + 1];
      i += 1;
    }
  }
  const baseUrl = String(
    url ??
      process.env.FASTFLOW_API_URL ??
      process.env.FASTFLOW_ENDPOINT ??
      process.env.FASTFLOW_URL ??
      "http://127.0.0.1:18787",
  ).replace(/\/+$/, "");
  const agentToken = String(token ?? process.env.FASTFLOW_AGENT_TOKEN ?? process.env.FASTFLOW_TOKEN ?? "").trim();
  return { baseUrl, agentToken };
}

const CONFIG = parseCliConfig(process.argv.slice(2));

async function callFastFlowApi(method, path, body) {
  if (!path.startsWith("/agent/v1/")) {
    return {
      ok: false,
      status: 403,
      data: { code: "AGENT_FINANCE_FORBIDDEN", error: "MCP 桥仅允许调用 /agent/v1/* 研发接口" },
    };
  }
  if (!CONFIG.agentToken || !CONFIG.agentToken.startsWith("ff_ag_")) {
    return {
      ok: false,
      status: 401,
      data: {
        code: "INVALID_AGENT_TOKEN",
        error: "缺少有效的 ff_ag_ Token：请设置 FASTFLOW_AGENT_TOKEN 或传入 --token ff_ag_...",
      },
    };
  }
  const headers = {
    authorization: `Bearer ${CONFIG.agentToken}`,
    accept: "application/json",
  };
  if (body !== undefined) {
    headers["content-type"] = "application/json";
  }
  try {
    const response = await fetch(`${CONFIG.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    let parsed;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }
    return { ok: response.ok, status: response.status, data: parsed };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: {
        code: "NETWORK_ERROR",
        error: `无法连接 FastFlow (${CONFIG.baseUrl}): ${err instanceof Error ? err.message : String(err)}`,
      },
    };
  }
}

async function dispatchTool(name, rawArgs) {
  const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};

  switch (name) {
    case "fastflow_poll_tasks": {
      const qs = new URLSearchParams();
      if (args.cursor !== undefined && args.cursor !== null) qs.set("cursor", String(args.cursor));
      if (typeof args.projectId === "string" && args.projectId.trim()) qs.set("projectId", args.projectId.trim());
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return callFastFlowApi("GET", `/agent/v1/poll${suffix}`);
    }
    case "fastflow_claim_task": {
      const taskId = typeof args.taskId === "string" ? args.taskId.trim() : "";
      if (!taskId) return { ok: false, status: 400, data: { code: "INVALID_ARGS", error: "缺少 taskId" } };
      const payload = {};
      if (args.leaseSeconds !== undefined) payload.leaseSeconds = Number(args.leaseSeconds);
      if (typeof args.actorName === "string" && args.actorName.trim()) payload.actorName = args.actorName.trim();
      if (typeof args.sessionRef === "string" && args.sessionRef.trim()) payload.sessionRef = args.sessionRef.trim();
      if (args.expectedVersion !== undefined) payload.expectedVersion = Number(args.expectedVersion);
      return callFastFlowApi("POST", `/agent/v1/tasks/${encodeURIComponent(taskId)}/claim`, payload);
    }
    case "fastflow_preflight_handshake": {
      const taskId = typeof args.taskId === "string" ? args.taskId.trim() : "";
      if (!taskId) return { ok: false, status: 400, data: { code: "INVALID_ARGS", error: "缺少 taskId" } };
      const payload = { ...args };
      delete payload.taskId;
      return callFastFlowApi("POST", `/agent/v1/tasks/${encodeURIComponent(taskId)}/preflight`, payload);
    }
    case "fastflow_ask_human": {
      const taskId = typeof args.taskId === "string" ? args.taskId.trim() : "";
      if (!taskId) return { ok: false, status: 400, data: { code: "INVALID_ARGS", error: "缺少 taskId" } };
      const payload = { ...args };
      delete payload.taskId;
      return callFastFlowApi("POST", `/agent/v1/tasks/${encodeURIComponent(taskId)}/ask`, payload);
    }
    case "fastflow_report_progress": {
      const taskId = typeof args.taskId === "string" ? args.taskId.trim() : "";
      if (!taskId) return { ok: false, status: 400, data: { code: "INVALID_ARGS", error: "缺少 taskId" } };
      const payload = { ...args };
      delete payload.taskId;
      return callFastFlowApi("POST", `/agent/v1/tasks/${encodeURIComponent(taskId)}/progress`, payload);
    }
    case "fastflow_submit_delivery": {
      const taskId = typeof args.taskId === "string" ? args.taskId.trim() : "";
      if (!taskId) return { ok: false, status: 400, data: { code: "INVALID_ARGS", error: "缺少 taskId" } };
      const payload = { ...args };
      delete payload.taskId;
      return callFastFlowApi("POST", `/agent/v1/tasks/${encodeURIComponent(taskId)}/deliver`, payload);
    }
    default:
      return null;
  }
}

function sendMessage(payload, framing) {
  const json = JSON.stringify(payload);
  if (framing === "content-length") {
    const byteLength = Buffer.byteLength(json, "utf8");
    process.stdout.write(`Content-Length: ${byteLength}\r\n\r\n${json}`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}

async function handleJsonRpc(msg, framing) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    if (msg && msg.id !== undefined) {
      sendMessage({ jsonrpc: "2.0", id: msg.id, error: { code: -32600, message: "Invalid Request" } }, framing);
    }
    return;
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
  const method = msg.method;
  const params = msg.params ?? {};

  // Notifications have no id and must not receive a response
  if (!hasId) {
    return;
  }

  if (method === "initialize") {
    const protocolVersion =
      typeof params.protocolVersion === "string" && params.protocolVersion.trim()
        ? params.protocolVersion.trim()
        : DEFAULT_PROTOCOL_VERSION;
    sendMessage(
      {
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion,
          capabilities: {
            tools: {},
          },
          serverInfo: SERVER_INFO,
        },
      },
      framing,
    );
    return;
  }

  if (method === "ping") {
    sendMessage({ jsonrpc: "2.0", id: msg.id, result: {} }, framing);
    return;
  }

  if (method === "tools/list") {
    sendMessage({ jsonrpc: "2.0", id: msg.id, result: { tools: TOOLS } }, framing);
    return;
  }

  if (method === "tools/call") {
    const toolName = typeof params.name === "string" ? params.name : "";
    const toolResult = await dispatchTool(toolName, params.arguments);
    if (!toolResult) {
      sendMessage(
        {
          jsonrpc: "2.0",
          id: msg.id,
          error: { code: -32602, message: `Unknown tool: ${toolName}` },
        },
        framing,
      );
      return;
    }
    sendMessage(
      {
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                toolResult.ok ? toolResult.data : { status: toolResult.status, ...toolResult.data },
                null,
                2,
              ),
            },
          ],
          isError: !toolResult.ok,
        },
      },
      framing,
    );
    return;
  }

  sendMessage(
    {
      jsonrpc: "2.0",
      id: msg.id,
      error: { code: -32601, message: `Method not found: ${String(method)}` },
    },
    framing,
  );
}

// Dual-framing stdio parser: seamlessly supports Content-Length framing and NDJSON
let incomingBuffer = Buffer.alloc(0);
let queue = Promise.resolve();

function scheduleMessage(rawJson, framing) {
  queue = queue.then(async () => {
    let parsed;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      sendMessage({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, framing);
      return;
    }
    await handleJsonRpc(parsed, framing);
  });
}

function drainBuffer() {
  while (incomingBuffer.length > 0) {
    // Trim leading blank CR/LF before inspecting framing
    let leading = 0;
    while (leading < incomingBuffer.length && (incomingBuffer[leading] === 0x0d || incomingBuffer[leading] === 0x0a)) {
      leading += 1;
    }
    if (leading > 0) {
      incomingBuffer = incomingBuffer.subarray(leading);
      if (incomingBuffer.length === 0) return;
    }

    const prefix = incomingBuffer.subarray(0, Math.min(32, incomingBuffer.length)).toString("utf8");
    if (/^content-length:/i.test(prefix)) {
      const headerEndCrlf = incomingBuffer.indexOf("\r\n\r\n");
      const headerEndLf = incomingBuffer.indexOf("\n\n");
      let headerEnd = -1;
      let sepLen = 4;
      if (headerEndCrlf !== -1 && (headerEndLf === -1 || headerEndCrlf < headerEndLf)) {
        headerEnd = headerEndCrlf;
        sepLen = 4;
      } else if (headerEndLf !== -1) {
        headerEnd = headerEndLf;
        sepLen = 2;
      }
      if (headerEnd === -1) return;

      const headerStr = incomingBuffer.subarray(0, headerEnd).toString("utf8");
      const match = headerStr.match(/content-length:\s*(\d+)/i);
      if (!match) {
        incomingBuffer = incomingBuffer.subarray(headerEnd + sepLen);
        continue;
      }
      const contentLen = Number(match[1]);
      const bodyStart = headerEnd + sepLen;
      if (incomingBuffer.length < bodyStart + contentLen) return;

      const body = incomingBuffer.subarray(bodyStart, bodyStart + contentLen).toString("utf8");
      incomingBuffer = incomingBuffer.subarray(bodyStart + contentLen);
      scheduleMessage(body, "content-length");
    } else {
      // Newline-delimited JSON-RPC 2.0
      const nlIdx = incomingBuffer.indexOf(0x0a);
      if (nlIdx === -1) return;
      const line = incomingBuffer.subarray(0, nlIdx).toString("utf8").trim();
      incomingBuffer = incomingBuffer.subarray(nlIdx + 1);
      if (line) {
        scheduleMessage(line, "ndjson");
      }
    }
  }
}

process.stdin.on("data", (chunk) => {
  incomingBuffer = Buffer.concat([incomingBuffer, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)]);
  drainBuffer();
});

process.stdin.on("end", () => {
  queue.finally(() => process.exit(0));
});
