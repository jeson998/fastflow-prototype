import { describe, expect, it } from "vitest";
import { guessBillCategory, parseCapture } from "./capture-parser";

describe("parseCapture", () => {
  it("将自然语言任务拆为标题和元数据", () => {
    expect(parseCapture("联系客户 #kefu @阿伟 !高 ^明天")).toEqual({
      kind: "task",
      title: "联系客户",
      projectQuery: "kefu",
      assigneeQuery: "阿伟",
      priority: "high",
      dueText: "明天",
    });
  });

  it("优先识别带金额的账本输入", () => {
    expect(parseCapture("云服务器续费 199 #kefu")).toEqual({
      kind: "bill",
      title: "云服务器续费",
      amount: 199,
      direction: "out",
      projectQuery: "kefu",
    });
  });

  it("将正数前缀识别为收入", () => {
    expect(parseCapture("+5000 客户预付款")).toMatchObject({ kind: "bill", amount: 5000, direction: "in" });
  });

  it("不将单个数字误识别为账本", () => {
    expect(parseCapture("修复 3 个 bug")).toMatchObject({ kind: "task", title: "修复 3 个 bug" });
  });

  it("根据关键词推断账单分类", () => {
    expect(guessBillCategory("云服务器续费", "out")).toBe("服务器");
  });
});
