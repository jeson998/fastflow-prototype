import type { Bill, CreateBillInput } from "@fastflow/domain";
import type { BillRepository, Clock, IdGenerator } from "./ports";

export class BillAmountInvalidError extends Error {
  constructor() {
    super("金额必须大于 0");
  }
}

export async function createBill(
  input: CreateBillInput,
  dependencies: { billRepository: BillRepository; idGenerator: IdGenerator; clock: Clock; deviceId?: string | null },
): Promise<Bill> {
  const amount = Math.abs(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new BillAmountInvalidError();

  const now = dependencies.clock.now();
  const bill: Bill = {
    id: dependencies.idGenerator.next(),
    title: input.title.trim() || "随手记一笔",
    amount,
    direction: input.direction,
    category: input.category?.trim() || (input.direction === "in" ? "收入" : "其他"),
    projectId: input.projectId ?? null,
    ownerId: input.ownerId,
    date: input.date ?? now.toISOString().slice(0, 10),
    createdAt: now.toISOString(),
    sourceNoteId: input.sourceNoteId ?? null,
    version: 1,
    deviceId: dependencies.deviceId ?? null,
  };
  await dependencies.billRepository.save(bill);
  return bill;
}
