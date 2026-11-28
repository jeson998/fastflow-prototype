import { describe, expect, it } from "vitest";
import { guessBillCategory, parseCapture } from "./capture-parser";

describe("parseCapture", () => {
  it("识别任务及其元数据", () => {
    const result = parseCapture("联系客户 #kefu @阿伟 !高 ^明天");
    expect(result).toMatchObject({
      kind: "task",
      title: "联系客户",
      projectQuery: "kefu",
      assigneeQuery: "阿伟",
      priority: "high",
      dueText: "明天",
    });
  });

  it("识别带金额和项目的支出", () => {
    expect(parseCapture("云服务器续费 199 元 #kefu")).toMatchObject({
      kind: "bill",
      title: "云服务器续费",
      amount: 199,
      direction: "out",
      projectQuery: "kefu",
    });
  });

  it("识别正数收入和中文金额", () => {
    expect(parseCapture("+5000 客户预付款")).toMatchObject({ kind: "bill", amount: 5000, direction: "in" });
    expect(parseCapture("午饭 三十五元")).toMatchObject({
      kind: "bill",
      amount: 35,
      direction: "out",
      category: "餐饮",
    });
  });

  it("不把普通数字误判成账单", () => {
    expect(parseCapture("修复 3 个 bug")).toMatchObject({ kind: "task", title: "修复 3 个 bug" });
    expect(parseCapture("统计 2026 年完成率")).not.toMatchObject({ kind: "bill" });
  });

  it("识别闪念并保留标签", () => {
    expect(parseCapture("想到一个让客户持续反馈的轻量卡片 #产品")).toMatchObject({ kind: "note", tags: ["产品"] });
  });

  it("对混合输入拆出多个意图", () => {
    const result = parseCapture("买咖啡 35 元，然后提醒我下午报销");
    expect(result?.kind).toBe("mixed");
    expect(result?.components.map((item) => item.kind)).toEqual(["bill", "task"]);
  });

  it("对低信号输入要求确认", () => {
    expect(parseCapture("记录一下")).toMatchObject({ kind: "note", needsConfirmation: true });
  });

  it("无特征短文本默认归为任务且不阻断创建", () => {
    expect(parseCapture("E2E task")).toMatchObject({ kind: "task", needsConfirmation: false });
    expect(parseCapture("买菜")).toMatchObject({ kind: "task", needsConfirmation: false });
  });

  it("识别命令而不写入实体", () => {
    expect(parseCapture("/kanban")).toMatchObject({ kind: "command", command: "kanban", needsConfirmation: false });
  });

  it("根据语义推断账单分类", () => {
    expect(guessBillCategory("云服务器续费", "out")).toBe("服务费");
  });
});
