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

  it("不把普通数字和日期周期误判成账单", () => {
    expect(parseCapture("修复 3 个 bug")).toMatchObject({ kind: "task", title: "修复 3 个 bug", amount: null });
    expect(parseCapture("统计 2026 年完成率")).toMatchObject({
      kind: "task",
      title: "统计 2026 年完成率",
      amount: null,
    });
    expect(parseCapture("整理 11 月差旅报销凭证并同步财务 #行政")).toMatchObject({
      kind: "task",
      title: "整理 11 月差旅报销凭证并同步财务",
      projectQuery: "行政",
      amount: null,
      direction: null,
      needsConfirmation: false,
    });
    expect(parseCapture("3日提交报销单 #财务")).toMatchObject({
      kind: "task",
      title: "3日提交报销单",
      projectQuery: "财务",
      amount: null,
    });
    expect(parseCapture("Q4 预算核对 #行政")).toMatchObject({
      kind: "task",
      title: "Q4 预算核对",
      projectQuery: "行政",
      amount: null,
    });
    expect(parseCapture("第3周迭代复盘并整理费用清单 #快流")).toMatchObject({
      kind: "task",
      title: "第3周迭代复盘并整理费用清单",
      projectQuery: "快流",
      amount: null,
    });
    expect(parseCapture("跟进客户交付 ^11-28 #品牌官网")).toMatchObject({
      kind: "task",
      title: "跟进客户交付",
      dueText: "11-28",
      amount: null,
    });
  });

  it("准确解析带报销与无币种单位的日常账单", () => {
    expect(parseCapture("阿里云服务器 1200 #快流 报销 @张三")).toMatchObject({
      kind: "bill",
      title: "阿里云服务器",
      amount: 1200,
      direction: "out",
      category: "服务费",
      projectQuery: "快流",
      assigneeQuery: "张三",
      reimbursable: true,
    });
    expect(parseCapture("午饭 48.5 #团建")).toMatchObject({
      kind: "bill",
      title: "午饭",
      amount: 48.5,
      direction: "out",
      category: "餐饮",
      projectQuery: "团建",
      reimbursable: false,
    });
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

  it("解析工时估算（~2h / ~1.5h / ~4小时 / ~1天）且不误判金额", () => {
    expect(parseCapture("重构排期视图 ~2h #快流核心")).toMatchObject({
      kind: "task",
      title: "重构排期视图",
      estimateHours: 2,
      projectQuery: "快流核心",
      amount: null,
    });
    expect(parseCapture("核对月度报销单 ~1.5h #财务")).toMatchObject({
      kind: "task",
      title: "核对月度报销单",
      estimateHours: 1.5,
      projectQuery: "财务",
      amount: null,
    });
    expect(parseCapture("完成客户端打包验证 ~4小时 @陈明")).toMatchObject({
      kind: "task",
      title: "完成客户端打包验证",
      estimateHours: 4,
      assigneeQuery: "陈明",
      amount: null,
    });
    expect(parseCapture("官网视觉改版联调 ~1天 #品牌官网")).toMatchObject({
      kind: "task",
      title: "官网视觉改版联调",
      estimateHours: 8,
      projectQuery: "品牌官网",
      amount: null,
    });
  });

  it("解析周期重复规则（每天 / 每周 / 每月）", () => {
    expect(parseCapture("每天 晨会同步 ~0.5h")).toMatchObject({
      kind: "task",
      title: "晨会同步",
      estimateHours: 0.5,
      recurrence: { frequency: "daily", interval: 1 },
      amount: null,
    });
    expect(parseCapture("每周 核对团队报销单 #客户交付")).toMatchObject({
      kind: "task",
      title: "核对团队报销单",
      recurrence: { frequency: "weekly", interval: 1 },
      amount: null,
    });
    expect(parseCapture("每月 财务对账归档 ~2h #快流核心")).toMatchObject({
      kind: "task",
      title: "财务对账归档",
      estimateHours: 2,
      recurrence: { frequency: "monthly", interval: 1 },
      amount: null,
    });
  });

  it("解析里程碑标记（#里程碑 与 里程碑:）且不覆盖项目标签", () => {
    expect(parseCapture("v1.0 正式发布验收 #快流核心 #里程碑 ~2h")).toMatchObject({
      kind: "task",
      title: "v1.0 正式发布验收",
      projectQuery: "快流核心",
      isMilestone: true,
      estimateHours: 2,
      amount: null,
    });
    expect(parseCapture("里程碑：Q4 客户交付验收 #客户交付")).toMatchObject({
      kind: "task",
      title: "Q4 客户交付验收",
      projectQuery: "客户交付",
      isMilestone: true,
      amount: null,
    });
  });

  it("解析起止排期区间（12月1日-12月5日 / 12-01~12-05）且不误判金额", () => {
    expect(parseCapture("完成排期时间轴开发 12月1日-12月5日 ~1天 #快流核心")).toMatchObject({
      kind: "task",
      title: "完成排期时间轴开发",
      startDateText: "12-01",
      dueText: "12-05",
      estimateHours: 8,
      projectQuery: "快流核心",
      amount: null,
    });
    expect(parseCapture("报销凭证审计 12-01~12-05 #客户交付")).toMatchObject({
      kind: "task",
      title: "报销凭证审计",
      startDateText: "12-01",
      dueText: "12-05",
      projectQuery: "客户交付",
      amount: null,
    });
  });

  it("支持中英文分号一次拆解多条任务", () => {
    const result = parseCapture("整理发布清单 ~1h #快流核心；执行冒烟回归 ~2h @陈明; 里程碑：正式发版 #里程碑");
    expect(result?.kind).toBe("mixed");
    expect(result?.components).toHaveLength(3);
    expect(result?.components[0]).toMatchObject({
      kind: "task",
      title: "整理发布清单",
      estimateHours: 1,
      projectQuery: "快流核心",
    });
    expect(result?.components[1]).toMatchObject({
      kind: "task",
      title: "执行冒烟回归",
      estimateHours: 2,
      assigneeQuery: "陈明",
    });
    expect(result?.components[2]).toMatchObject({
      kind: "task",
      title: "正式发版",
      isMilestone: true,
    });
  });

  it("识别小团队四类财务流水、支付账户、作用域、经手人与发票号且绝不误判日期", () => {
    // 1. Reimbursement + personal advance + invoice number (digits in invoiceNo must NOT trigger amount)
    expect(parseCapture("垫付 差旅高铁票 553.5 #客户交付 @林致远 发票#FP20261127")).toMatchObject({
      kind: "bill",
      title: "差旅高铁票",
      amount: 553.5,
      direction: "out",
      flowType: "reimbursement",
      reimbursable: true,
      billScope: "project",
      account: "个人垫付",
      projectQuery: "客户交付",
      assigneeQuery: "林致远",
      invoiceNo: "FP20261127",
      category: "差旅",
    });

    // 2. Internal transfer with source & target accounts
    expect(parseCapture("对公账户转账到支付宝 3000 备用金划转")).toMatchObject({
      kind: "bill",
      amount: 3000,
      direction: "out",
      flowType: "transfer",
      reimbursable: false,
      billScope: "team",
      account: "对公账户",
      targetAccount: "支付宝",
      category: "内部转账",
    });

    // 3. Project income with account & category
    expect(parseCapture("收到客户尾款 18500 对公账户 #客户交付")).toMatchObject({
      kind: "bill",
      amount: 18500,
      direction: "in",
      flowType: "income",
      reimbursable: false,
      billScope: "project",
      account: "对公账户",
      category: "项目回款",
    });

    // 4. Team expense via WeChat Pay & office category
    expect(parseCapture("微信支付 办公采购打印耗材 280 公账")).toMatchObject({
      kind: "bill",
      amount: 280,
      direction: "out",
      flowType: "expense",
      billScope: "team",
      account: "微信支付",
      category: "办公",
    });

    // 5. Marketing & Outsourcing categories + Cash account
    expect(parseCapture("现金 市场推广物料 460 团队")).toMatchObject({
      kind: "bill",
      amount: 460,
      flowType: "expense",
      account: "现金",
      billScope: "team",
      category: "市场推广",
    });

    // 6. Iron rule: month/day dates + invoice numbers WITHOUT real amount must remain task!
    expect(parseCapture("核对 11月报销 单据 发票#INV-20261128")).toMatchObject({
      kind: "task",
      amount: null,
      flowType: null,
    });
    expect(parseCapture("12月5日 提交报销单 @周予安")).toMatchObject({
      kind: "task",
      amount: null,
      flowType: null,
    });
  });
});
