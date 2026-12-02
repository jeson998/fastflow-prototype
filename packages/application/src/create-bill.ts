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
  const occurredOn = input.occurredOn ?? input.date ?? now.toISOString().slice(0, 10);
  const defaultFlowType = input.flowType ?? (input.direction === "in" ? "income" : "expense");
  const bill: Bill = {
    id: dependencies.idGenerator.next(),
    title: input.title.trim() || "随手记一笔",
    amount,
    direction: input.direction,
    flowType: defaultFlowType,
    type: input.type ?? (input.direction === "in" ? "income" : "expense"),
    category:
      input.category?.trim() ||
      (defaultFlowType === "transfer" ? "内部转账" : input.direction === "in" ? "收入" : "其他"),
    projectId: input.projectId ?? null,
    ownerId: input.ownerId,
    date: occurredOn,
    occurredOn,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    sourceNoteId: input.sourceNoteId ?? null,
    version: 1,
    deviceId: dependencies.deviceId ?? null,
    ...(input.scope !== undefined ? { scope: input.scope } : {}),
    ...(input.account !== undefined ? { account: input.account } : {}),
    ...(input.targetAccount !== undefined ? { targetAccount: input.targetAccount } : {}),
    ...(input.reimbursementStatus !== undefined ? { reimbursementStatus: input.reimbursementStatus } : {}),
    ...(input.invoiceNo !== undefined ? { invoiceNo: input.invoiceNo } : {}),
    ...(input.receiptNote !== undefined ? { receiptNote: input.receiptNote } : {}),
    ...(input.payerId !== undefined ? { payerId: input.payerId } : {}),
    ...(input.approvedBy !== undefined ? { approvedBy: input.approvedBy } : {}),
    ...(input.approvedAt !== undefined ? { approvedAt: input.approvedAt } : {}),
    ...(input.paidAt !== undefined ? { paidAt: input.paidAt } : {}),
    ...(input.reconciledAt !== undefined ? { reconciledAt: input.reconciledAt } : {}),
    ...(input.receipts !== undefined ? { receipts: input.receipts } : {}),
  };
  await dependencies.billRepository.save(bill);
  return bill;
}
