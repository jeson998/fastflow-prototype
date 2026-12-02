import type { Bill } from "@fastflow/domain";
import { describe, expect, it, vi } from "vitest";
import { chineseNumber, parseCapture, resolveRelativeChineseDate } from "./capture-parser";
import {
  DEFAULT_AI_CONFIG,
  detectDuplicateBill,
  parseLedgerWithHybridEngine,
  shouldInvokeRemoteVlm,
  type MultimodalLedgerContext,
} from "./multimodal-ledger";

const CONTEXT: MultimodalLedgerContext = {
  todayDate: "2026-11-28",
  currentMemberId: "me",
  currentMemberName: "林致远",
  defaultScope: "team",
  members: [
    { id: "me", name: "林致远", short: "林" },
    { id: "m-chen", name: "陈明", short: "陈" },
    { id: "m-su", name: "苏桐", short: "苏" },
    { id: "m-zhou", name: "周予安", short: "周" },
  ],
  projects: [
    { id: "p-core", name: "快流核心" },
    { id: "p-brand", name: "品牌官网" },
    { id: "p-client", name: "客户交付" },
  ],
};

describe("colloquial Chinese parser & fuzzy entity matching (v0.2.0)", () => {
  it("parses omitted-unit colloquial Chinese numbers and yuan+jiao amounts", () => {
    expect(chineseNumber("四百二")).toBe(420);
    expect(chineseNumber("一千五")).toBe(1500);
    expect(chineseNumber("三万八")).toBe(38000);
    expect(chineseNumber("两块五")).toBe(2.5);
    expect(chineseNumber("三百二十五")).toBe(325);
    expect(chineseNumber("一百零五")).toBe(105);
  });

  it("resolves relative Chinese dates accurately against baseDate", () => {
    // 2026-11-28 is Saturday
    expect(resolveRelativeChineseDate("昨天吃饭", "2026-11-28")?.date).toBe("2026-11-27");
    expect(resolveRelativeChineseDate("前天打车", "2026-11-28")?.date).toBe("2026-11-26");
    expect(resolveRelativeChineseDate("大前天采购", "2026-11-28")?.date).toBe("2026-11-25");
    expect(resolveRelativeChineseDate("上周五聚餐", "2026-11-28")?.date).toBe("2026-11-20");
    expect(resolveRelativeChineseDate("这周一开会", "2026-11-28")?.date).toBe("2026-11-23");
  });

  it("matches members and projects fuzzily without @/# and lowers fieldConfidence for staging confirmation", () => {
    const matched = parseCapture("昨天跟王总吃饭花了四百二老陈垫的算快流项目", CONTEXT);
    expect(matched).toMatchObject({
      kind: "bill",
      amount: 420,
      flowType: "reimbursement",
      resolvedDate: "2026-11-27",
      matchedMemberId: "m-chen",
      matchedProjectId: "p-core",
    });
    expect(matched?.fieldConfidence?.payerId).toBeLessThan(0.8);
    expect(matched?.fieldConfidence?.projectId).toBeLessThan(0.8);

    const unresolved = parseCapture("昨天跟王总吃饭花了四百二老张垫的算快流项目", CONTEXT);
    expect(unresolved?.amount).toBe(420);
    expect(unresolved?.matchedMemberId).toBeNull();
    expect(unresolved?.unresolvedPersonMention).toBe("老张");
    expect(unresolved?.fieldConfidence?.payerId).toBeLessThan(0.6);
    expect(unresolved?.warnings?.join(" ")).toContain("老张");
  });
});

describe("hybrid multimodal ledger engine (default-OFF VLM + 3-day duplicate guard)", () => {
  const existingBills: Bill[] = [
    {
      id: "b-exist-1",
      title: "外婆家客户晚餐",
      amount: 420,
      direction: "out",
      flowType: "reimbursement",
      category: "餐饮",
      projectId: "p-core",
      ownerId: "me",
      date: "2026-11-27",
      occurredOn: "2026-11-27",
      createdAt: "2026-11-27T12:00:00.000Z",
      sourceNoteId: null,
      version: 1,
      deviceId: null,
    },
  ];

  it("detects 3-day duplicate bills with matching amount and category/date", () => {
    const hit = detectDuplicateBill(
      { amount: 420, occurredOn: "2026-11-28", category: "餐饮", title: "晚餐招待" },
      existingBills,
    );
    expect(hit?.billId).toBe("b-exist-1");

    const farDate = detectDuplicateBill(
      { amount: 420, occurredOn: "2026-11-10", category: "餐饮", title: "晚餐招待" },
      existingBills,
    );
    expect(farDate).toBeNull();
  });

  it("keeps AI enhancement OFF by default and never calls remote fetch when disabled", async () => {
    expect(DEFAULT_AI_CONFIG.enabled).toBe(false);
    const mockFetch = vi.fn();
    const result = await parseLedgerWithHybridEngine(
      {
        text: "昨天吃饭花了四百二",
        images: [{ dataUrl: "data:image/png;base64,iVBORw0KGgo=" }],
      },
      { ...CONTEXT, existingBills },
      DEFAULT_AI_CONFIG,
      mockFetch as unknown as typeof fetch,
    );

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result.engine).toBe("local-fast");
    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0]?.amount).toBe(420);
    expect(result.drafts[0]?.duplicateCandidate?.billId).toBe("b-exist-1");
    expect(result.notice).toContain("本地极速模式");
  });

  it("invokes OpenAI-compatible VLM when enabled with images and supports multi-bill extraction", async () => {
    const enabledConfig = {
      ...DEFAULT_AI_CONFIG,
      enabled: true,
      apiKey: "test-key",
    };
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                bills: [
                  {
                    title: "滴滴快车行程",
                    amount: 38.5,
                    flowType: "reimbursement",
                    occurredOn: "2026-11-27",
                    category: "交通",
                    scope: "project",
                    projectId: "p-core",
                    payerId: "m-chen",
                    account: "个人垫付",
                    fieldConfidence: { amount: 0.98, payerId: 0.92, projectId: 0.9 },
                  },
                  {
                    title: "星巴克咖啡",
                    amount: 64,
                    flowType: "expense",
                    occurredOn: "2026-11-27",
                    category: "餐饮",
                    scope: "team",
                    projectId: null,
                    payerId: "me",
                    account: "微信支付",
                    fieldConfidence: { amount: 0.95 },
                  },
                ],
              }),
            },
          },
        ],
      }),
    });

    const result = await parseLedgerWithHybridEngine(
      {
        text: "老陈报销两张票",
        images: [{ dataUrl: "data:image/png;base64,iVBORw0KGgo=" }],
      },
      CONTEXT,
      enabledConfig,
      mockFetch as unknown as typeof fetch,
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result.engine).toBe("vlm-remote");
    expect(result.drafts).toHaveLength(2);
    expect(result.drafts[0]).toMatchObject({ title: "滴滴快车行程", amount: 38.5, payerId: "m-chen" });
    expect(result.drafts[1]).toMatchObject({ title: "星巴克咖啡", amount: 64 });
  });

  it("gracefully falls back to local parser when VLM fails or times out", async () => {
    const enabledConfig = {
      ...DEFAULT_AI_CONFIG,
      enabled: true,
      apiKey: "test-key",
    };
    const failingFetch = vi.fn().mockRejectedValue(new Error("network down"));
    const result = await parseLedgerWithHybridEngine(
      {
        text: "打车花了一千五",
        images: [{ dataUrl: "data:image/png;base64,iVBORw0KGgo=" }],
      },
      CONTEXT,
      enabledConfig,
      failingFetch as unknown as typeof fetch,
    );

    expect(result.engine).toBe("local-fallback");
    expect(result.drafts[0]?.amount).toBe(1500);
    expect(result.notice).toContain("回退本地解析");
  });

  it("skips remote VLM on clear text-only bill even when AI is enabled", () => {
    const clearDrafts = [
      {
        id: "d1",
        title: "午饭",
        amount: 48.5,
        flowType: "expense" as const,
        occurredOn: "2026-11-28",
        category: "餐饮",
        scope: "team" as const,
        projectId: "p-core",
        payerId: "me",
        account: "微信支付",
        receiptNote: "",
        rawText: "午饭 48.5 #快流核心 @林致远",
        receipts: [],
        fieldConfidence: {
          amount: 0.95,
          flowType: 0.9,
          occurredOn: 0.9,
          category: 0.88,
          projectId: 0.96,
          payerId: 0.96,
          account: 0.94,
        },
        warnings: [],
        sourceEngine: "local-fast" as const,
        latencyMs: 0,
        createdAt: "2026-11-28T00:00:00.000Z",
      },
    ];
    expect(
      shouldInvokeRemoteVlm({ ...DEFAULT_AI_CONFIG, enabled: true, apiKey: "k" }, { text: "午饭 48.5" }, clearDrafts),
    ).toBe(false);
  });
});
