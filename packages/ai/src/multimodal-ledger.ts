import type { Bill, BillFlowType, BillReceiptAttachment, BillScope } from "@fastflow/domain";
import { parseCapture, type CaptureFieldConfidence, type CaptureParseContext } from "./capture-parser";

export type AiProviderMode = "direct-byok" | "server-proxy";
export type AiProviderPresetId = "qwen-vl" | "gemini-flash" | "gpt-4o-mini" | "custom";

export interface AiEnhancementConfig {
  enabled: boolean; // Default strictly OFF (false)
  mode: AiProviderMode;
  preset: AiProviderPresetId;
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export interface AiProviderPreset {
  id: AiProviderPresetId;
  label: string;
  baseUrl: string;
  model: string;
  description: string;
}

export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  {
    id: "qwen-vl",
    label: "通义千问 Qwen-VL",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-vl-max-latest",
    description: "国内直连，中文发票与微信/支付宝截图识别精准",
  },
  {
    id: "gemini-flash",
    label: "Gemini 2.5 Flash",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
    description: "多图长账单速度与性价比高",
  },
  {
    id: "gpt-4o-mini",
    label: "GPT-4o-mini",
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini",
    description: "OpenAI 轻量多模态模型",
  },
  {
    id: "custom",
    label: "自定义 / Ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "qwen2.5vl",
    description: "OpenAI 兼容接口或本地私有 Ollama 部署",
  },
];

export const DEFAULT_AI_CONFIG: AiEnhancementConfig = {
  enabled: false,
  mode: "direct-byok",
  preset: "qwen-vl",
  baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
  apiKey: "",
  model: "qwen-vl-max-latest",
  timeoutMs: 12000,
};

export interface DuplicateBillMatch {
  billId: string;
  title: string;
  amount: number;
  occurredOn: string;
  category: string;
}

export interface StagingBillDraft {
  id: string;
  title: string;
  amount: number | null;
  flowType: BillFlowType;
  occurredOn: string;
  category: string;
  scope: BillScope;
  projectId: string | null;
  payerId: string | null;
  account: string;
  targetAccount?: string;
  invoiceNo?: string;
  merchant?: string;
  receiptNote: string;
  rawText: string;
  sourceImageIndex?: number | null;
  receipts: BillReceiptAttachment[];
  fieldConfidence: CaptureFieldConfidence;
  warnings: string[];
  duplicateCandidate?: DuplicateBillMatch | null;
  sourceEngine: "local-fast" | "vlm-remote" | "local-fallback";
  latencyMs: number;
  createdAt: string;
}

export interface MultimodalLedgerInput {
  text?: string;
  images?: { dataUrl: string; attachment?: BillReceiptAttachment }[];
}

export interface MultimodalLedgerContext extends CaptureParseContext {
  todayDate: string;
  currentMemberId: string;
  currentMemberName: string;
  defaultScope: BillScope;
  existingBills?: Bill[];
  serverApiUrl?: string;
  authToken?: string | null;
}

export interface HybridLedgerParseResult {
  drafts: StagingBillDraft[];
  engine: "local-fast" | "vlm-remote" | "local-fallback";
  latencyMs: number;
  notice?: string;
}

interface RawVlmBillItem {
  title?: unknown;
  amount?: unknown;
  flowType?: unknown;
  occurredOn?: unknown;
  category?: unknown;
  scope?: unknown;
  projectId?: unknown;
  payerId?: unknown;
  account?: unknown;
  targetAccount?: unknown;
  invoiceNo?: unknown;
  merchant?: unknown;
  receiptNote?: unknown;
  sourceImageIndex?: unknown;
  fieldConfidence?: Partial<Record<keyof CaptureFieldConfidence, unknown>>;
  warnings?: unknown;
}

function diffDaysAbs(dateA: string, dateB: string): number {
  const [ya, ma, da] = dateA.split("-").map(Number);
  const [yb, mb, db] = dateB.split("-").map(Number);
  if (!ya || !ma || !da || !yb || !mb || !db) return 999;
  const ta = Date.UTC(ya, ma - 1, da);
  const tb = Date.UTC(yb, mb - 1, db);
  return Math.abs(Math.round((ta - tb) / 86400000));
}

export function detectDuplicateBill(
  draft: Pick<StagingBillDraft, "amount" | "occurredOn" | "category" | "title" | "merchant">,
  existingBills: Bill[],
): DuplicateBillMatch | null {
  if (draft.amount === null || draft.amount <= 0) return null;
  const draftTokens = `${draft.title} ${draft.merchant ?? ""}`.toLowerCase();
  for (const bill of existingBills) {
    if (Math.abs(bill.amount - draft.amount) > 0.01) continue;
    const billDate = bill.occurredOn ?? bill.date;
    if (diffDaysAbs(billDate, draft.occurredOn) > 3) continue;
    const sameCategory = bill.category === draft.category;
    const sameDate = billDate === draft.occurredOn;
    const overlappingTitle =
      bill.title.length >= 2 &&
      (draftTokens.includes(bill.title.toLowerCase().slice(0, 2)) ||
        bill.title.toLowerCase().includes(draft.title.toLowerCase().slice(0, 2)));
    if (sameCategory || sameDate || overlappingTitle) {
      return {
        billId: bill.id,
        title: bill.title,
        amount: bill.amount,
        occurredOn: billDate,
        category: bill.category,
      };
    }
  }
  return null;
}

export function buildLocalStagingDrafts(
  input: MultimodalLedgerInput,
  context: MultimodalLedgerContext,
  engine: "local-fast" | "local-fallback" = "local-fast",
): StagingBillDraft[] {
  const text = (input.text ?? "").trim();
  const images = input.images ?? [];
  const parsed = text ? parseCapture(text, context) : null;
  const nowIso = new Date().toISOString();

  const attachments = images.map((img) => img.attachment).filter((att): att is BillReceiptAttachment => Boolean(att));

  const flowType: BillFlowType =
    parsed?.flowType ?? (parsed?.direction === "in" ? "income" : parsed?.reimbursable ? "reimbursement" : "expense");
  const isReimb = flowType === "reimbursement" || Boolean(parsed?.reimbursable);
  const projectId = parsed?.matchedProjectId ?? null;
  const scope: BillScope = projectId ? "project" : (parsed?.billScope ?? (isReimb ? "team" : context.defaultScope));

  const payerId = parsed?.unresolvedPersonMention ? null : (parsed?.matchedMemberId ?? context.currentMemberId);

  const occurredOn = parsed?.resolvedDate ?? context.todayDate;
  const amount = parsed?.amount ?? null;
  const category = parsed?.category ?? (flowType === "income" ? "项目回款" : isReimb ? "差旅" : "餐饮");
  const account = parsed?.account ?? (isReimb ? "个人垫付" : "对公账户");
  const title = parsed?.title || (images.length > 0 ? "票据凭证记账" : text || "未命名流水");

  const fieldConfidence: CaptureFieldConfidence = parsed?.fieldConfidence ?? {
    amount: amount ? 0.9 : 0.25,
    flowType: 0.78,
    occurredOn: 0.78,
    category: 0.65,
    projectId: projectId ? 0.75 : 0.6,
    payerId: payerId ? 0.78 : 0.45,
    account: 0.72,
  };

  if (images.length > 0 && amount === null) {
    fieldConfidence.amount = 0.2;
  }

  const warnings = [...(parsed?.warnings ?? [])];
  if (amount === null) {
    warnings.push("请核对并补充实付金额");
  }

  const draft: StagingBillDraft = {
    id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    amount,
    flowType,
    occurredOn,
    category,
    scope,
    projectId: flowType === "transfer" ? null : projectId,
    payerId,
    account,
    targetAccount: flowType === "transfer" ? (parsed?.targetAccount ?? "支付宝") : undefined,
    invoiceNo: parsed?.invoiceNo ?? undefined,
    receiptNote: text ? `原句：${text}` : images.length > 0 ? "票据截图凭证" : "",
    rawText: text,
    sourceImageIndex: images.length > 0 ? 0 : null,
    receipts: attachments,
    fieldConfidence,
    warnings,
    sourceEngine: engine,
    latencyMs: 0,
    createdAt: nowIso,
  };

  draft.duplicateCandidate = detectDuplicateBill(draft, context.existingBills ?? []);
  return [draft];
}

export function shouldInvokeRemoteVlm(
  config: AiEnhancementConfig,
  input: MultimodalLedgerInput,
  localDrafts: StagingBillDraft[],
): boolean {
  if (!config.enabled) return false;
  if ((input.images?.length ?? 0) > 0) return true;
  const primary = localDrafts[0];
  if (!primary) return false;
  const fc = primary.fieldConfidence;
  const minCritical = Math.min(fc.amount, fc.flowType, fc.payerId, fc.category);
  return minCritical < 0.75;
}

export function buildLedgerSystemPrompt(context: MultimodalLedgerContext): string {
  const membersJson = JSON.stringify((context.members ?? []).map((m) => ({ id: m.id, name: m.name })));
  const projectsJson = JSON.stringify((context.projects ?? []).map((p) => ({ id: p.id, name: p.name })));
  return [
    "你是 FastFlow 轻量团队账本的多模态票据与模糊口语记账解析器。",
    "你的唯一职责是：从用户提供的【文字】与【票据/账单截图】中提取结构化待确认账单草案，严禁编造不存在的金额。",
    `当前上下文：今天日期 ${context.todayDate}，当前操作成员 ${context.currentMemberName} (id=${context.currentMemberId})。`,
    `团队成员列表：${membersJson}`,
    `团队项目列表：${projectsJson}`,
    `已有分类枚举：["餐饮","交通","差旅","服务费","工具","办公","外包","市场推广","项目回款","收入","内部转账","其他"]`,
    `已有账户枚举：["对公账户","支付宝","微信支付","个人垫付","现金"]`,
    "规则：",
    "1. 多笔独立消费拆成 bills 数组；单笔订单多行商品合并为 1 笔实付总额。",
    "2. 若同时提供截图与补充文字，以文字中的人工纠正为准。",
    "3. 相对日期必须换算为 YYYY-MM-DD。",
    "4. 给出每个关键字段 0.0~1.0 的 fieldConfidence；未匹配的成员/项目置 null 且置信度 < 0.65。",
    '5. 仅输出纯 JSON：{"bills":[...]}，禁止任何 Markdown 包裹或解释。',
  ].join("\n");
}

function clampConfidence(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

export function normalizeVlmBillsResponse(
  rawJson: unknown,
  input: MultimodalLedgerInput,
  context: MultimodalLedgerContext,
  latencyMs: number,
): StagingBillDraft[] | null {
  if (!rawJson || typeof rawJson !== "object") return null;
  const billsRaw = (rawJson as { bills?: unknown }).bills;
  if (!Array.isArray(billsRaw) || billsRaw.length === 0) return null;

  const memberIds = new Set((context.members ?? []).map((m) => m.id));
  const projectIds = new Set((context.projects ?? []).map((p) => p.id));
  const images = input.images ?? [];
  const nowIso = new Date().toISOString();

  const normalized: StagingBillDraft[] = [];
  for (let i = 0; i < Math.min(20, billsRaw.length); i++) {
    const item = billsRaw[i] as RawVlmBillItem;
    if (!item || typeof item !== "object") continue;

    const rawFlow = item.flowType;
    const flowType: BillFlowType =
      rawFlow === "income" || rawFlow === "reimbursement" || rawFlow === "transfer" ? rawFlow : "expense";

    const rawAmount =
      typeof item.amount === "number" && Number.isFinite(item.amount) && item.amount > 0
        ? Math.round(item.amount * 100) / 100
        : null;

    const rawDate =
      typeof item.occurredOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.occurredOn)
        ? item.occurredOn
        : context.todayDate;

    const rawProjectId = typeof item.projectId === "string" && projectIds.has(item.projectId) ? item.projectId : null;
    const rawPayerId = typeof item.payerId === "string" && memberIds.has(item.payerId) ? item.payerId : null;
    const rawScope = item.scope;
    const scope: BillScope = rawProjectId
      ? "project"
      : rawScope === "personal" || rawScope === "team" || rawScope === "project"
        ? rawScope
        : flowType === "reimbursement" || flowType === "transfer"
          ? "team"
          : context.defaultScope;

    const idx =
      typeof item.sourceImageIndex === "number" && Number.isInteger(item.sourceImageIndex)
        ? item.sourceImageIndex
        : images.length === 1
          ? 0
          : null;
    const matchedAttachment = idx !== null && images[idx]?.attachment ? [images[idx]!.attachment!] : [];

    const fc = item.fieldConfidence ?? {};
    const fieldConfidence: CaptureFieldConfidence = {
      amount: rawAmount === null ? 0.2 : clampConfidence(fc.amount, 0.9),
      flowType: clampConfidence(fc.flowType, 0.88),
      occurredOn: clampConfidence(fc.occurredOn, 0.88),
      category: clampConfidence(fc.category, 0.82),
      projectId: rawProjectId ? clampConfidence(fc.projectId, 0.85) : clampConfidence(fc.projectId, 0.6),
      payerId: rawPayerId ? clampConfidence(fc.payerId, 0.85) : clampConfidence(fc.payerId, 0.55),
      account: clampConfidence(fc.account, 0.82),
    };

    const warnings = Array.isArray(item.warnings)
      ? item.warnings.filter((w): w is string => typeof w === "string" && w.trim().length > 0)
      : [];

    const draft: StagingBillDraft = {
      id: `vlm-${Date.now()}-${i}`,
      title: typeof item.title === "string" && item.title.trim() ? item.title.trim().slice(0, 40) : "票据消费",
      amount: rawAmount,
      flowType,
      occurredOn: rawDate,
      category: typeof item.category === "string" && item.category.trim() ? item.category.trim() : "其他",
      scope,
      projectId: flowType === "transfer" ? null : rawProjectId,
      payerId: rawPayerId,
      account:
        typeof item.account === "string" && item.account.trim()
          ? item.account.trim()
          : flowType === "reimbursement"
            ? "个人垫付"
            : "对公账户",
      targetAccount:
        flowType === "transfer" && typeof item.targetAccount === "string" && item.targetAccount.trim()
          ? item.targetAccount.trim()
          : flowType === "transfer"
            ? "支付宝"
            : undefined,
      invoiceNo: typeof item.invoiceNo === "string" && item.invoiceNo.trim() ? item.invoiceNo.trim() : undefined,
      merchant: typeof item.merchant === "string" && item.merchant.trim() ? item.merchant.trim() : undefined,
      receiptNote: typeof item.receiptNote === "string" ? item.receiptNote.trim() : "",
      rawText: (input.text ?? "").trim(),
      sourceImageIndex: idx,
      receipts: matchedAttachment,
      fieldConfidence,
      warnings,
      sourceEngine: "vlm-remote",
      latencyMs,
      createdAt: nowIso,
    };

    draft.duplicateCandidate = detectDuplicateBill(draft, context.existingBills ?? []);
    normalized.push(draft);
  }

  return normalized.length > 0 ? normalized : null;
}

function extractJsonPayloadFromContent(content: string): unknown {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate);
}

export async function parseLedgerWithHybridEngine(
  input: MultimodalLedgerInput,
  context: MultimodalLedgerContext,
  config: AiEnhancementConfig,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<HybridLedgerParseResult> {
  const startedAt = Date.now();
  const localDrafts = buildLocalStagingDrafts(input, context, "local-fast");

  if (!shouldInvokeRemoteVlm(config, input, localDrafts)) {
    const hasImages = (input.images?.length ?? 0) > 0;
    return {
      drafts: localDrafts,
      engine: "local-fast",
      latencyMs: Math.max(0, Date.now() - startedAt),
      notice:
        hasImages && !config.enabled ? "当前为纯本地极速模式 · 如需自动识图填金额可在头像菜单开启 AI 识图" : undefined,
    };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), Math.max(2000, config.timeoutMs || 12000));

  try {
    let rawJson: unknown;
    if (config.mode === "server-proxy") {
      const apiBase = (context.serverApiUrl ?? "").replace(/\/+$/, "");
      if (!apiBase) throw new Error("未配置同步服务地址，无法使用服务端 AI 代理");
      const headers: Record<string, string> = { "content-type": "application/json" };
      if (context.authToken) headers.authorization = `Bearer ${context.authToken}`;
      const res = await fetchImpl(`${apiBase}/ai/parse-ledger`, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          text: input.text ?? "",
          images: (input.images ?? []).map((img) => img.dataUrl),
          workspaceContext: {
            todayDate: context.todayDate,
            currentMember: { id: context.currentMemberId, name: context.currentMemberName },
            members: context.members ?? [],
            projects: context.projects ?? [],
          },
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || `服务端 AI 接口返回 ${res.status}`);
      }
      rawJson = await res.json();
    } else {
      const baseUrl = config.baseUrl.replace(/\/+$/, "");
      if (!baseUrl) throw new Error("未配置视觉模型 API 地址");
      const isLocalOllama = /127\.0\.0\.1|localhost/i.test(baseUrl);
      if (!config.apiKey.trim() && !isLocalOllama) {
        throw new Error("未填写视觉模型 API Key");
      }

      const userParts: unknown[] = [];
      if (input.text?.trim()) {
        userParts.push({ type: "text", text: `用户补充说明：${input.text.trim()}` });
      } else {
        userParts.push({ type: "text", text: "请识别以下票据/账单截图并输出结构化待确认账单 JSON。" });
      }
      for (const img of input.images ?? []) {
        userParts.push({ type: "image_url", image_url: { url: img.dataUrl } });
      }

      const headers: Record<string, string> = { "content-type": "application/json" };
      if (config.apiKey.trim()) headers.authorization = `Bearer ${config.apiKey.trim()}`;

      const res = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          model: config.model || "qwen-vl-max-latest",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: buildLedgerSystemPrompt(context) },
            { role: "user", content: userParts },
          ],
        }),
      });

      if (!res.ok) {
        throw new Error(`视觉模型接口返回 ${res.status}`);
      }
      const data = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const content = data.choices?.[0]?.message?.content;
      if (!content) throw new Error("视觉模型未返回有效内容");
      rawJson = extractJsonPayloadFromContent(content);
    }

    const latencyMs = Math.max(1, Date.now() - startedAt);
    const parsedDrafts = normalizeVlmBillsResponse(rawJson, input, context, latencyMs);
    if (!parsedDrafts) {
      throw new Error("模型返回格式不符合账单草案协议");
    }
    return {
      drafts: parsedDrafts,
      engine: "vlm-remote",
      latencyMs,
    };
  } catch (error) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const fallbackDrafts = localDrafts.map((d) => ({
      ...d,
      sourceEngine: "local-fallback" as const,
      latencyMs,
    }));
    const reason =
      error instanceof Error
        ? error.name === "AbortError"
          ? "视觉模型超时，已自动回退本地极速解析"
          : `${error.message}，已自动回退本地解析`
        : "视觉模型不可用，已自动回退本地解析";
    return {
      drafts: fallbackDrafts,
      engine: "local-fallback",
      latencyMs,
      notice: reason,
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}
