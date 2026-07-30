import { describe, expect, it } from "vitest";
import { BillAmountInvalidError, createBill } from "./create-bill";
import type { BillRepository } from "./ports";

describe("createBill", () => {
  const repository = (): BillRepository => ({
    list: async () => [],
    getById: async () => null,
    save: async () => undefined,
  });

  it("规范化金额并为支出补充默认分类", async () => {
    const bill = await createBill(
      { title: "午饭", amount: -35, direction: "out", ownerId: "me" },
      {
        billRepository: repository(),
        idGenerator: { next: () => "bill_001" },
        clock: { now: () => new Date("2026-07-29T08:00:00.000Z") },
      },
    );

    expect(bill).toMatchObject({ amount: 35, category: "其他", date: "2026-07-29" });
  });

  it("拒绝零金额", async () => {
    await expect(
      createBill(
        { title: "无效", amount: 0, direction: "out", ownerId: "me" },
        { billRepository: repository(), idGenerator: { next: () => "unused" }, clock: { now: () => new Date() } },
      ),
    ).rejects.toBeInstanceOf(BillAmountInvalidError);
  });
});
