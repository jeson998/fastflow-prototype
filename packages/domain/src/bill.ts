import type { ProjectId } from "./project";

export type BillId = string;
export type BillDirection = "in" | "out";
export type BillFlowType = "expense" | "income" | "transfer" | "reimbursement";
export type BillLegacyType = "income" | "expense";

export type BillScope = "personal" | "team" | "project";

export type CanonicalReimbursementStatus =
  "none" | "draft" | "pending_approval" | "pending_payout" | "reimbursed" | "rejected" | "reconciled";

export type LegacyReimbursementStatus = "pending" | "approving" | "payout" | "approved" | "paid";

export type BillReimbursementStatus = CanonicalReimbursementStatus | LegacyReimbursementStatus;

export interface BillReceiptAttachment {
  id: string;
  sha256: string;
  mime: string;
  sizeBytes: number;
  width: number;
  height: number;
  thumbDataUrl: string;
  localPath?: string;
  remoteKey?: string;
  createdAt: string;
}

export interface Bill {
  id: BillId;
  title: string;
  amount: number;
  direction: BillDirection;
  flowType?: BillFlowType;
  type?: BillLegacyType;
  category: string;
  projectId: ProjectId | null;
  ownerId: string;
  date: string;
  occurredOn?: string;
  createdAt: string;
  sourceNoteId: string | null;
  version: number;
  deviceId: string | null;
  scope?: BillScope;
  account?: string;
  targetAccount?: string;
  reimbursementStatus?: BillReimbursementStatus;
  invoiceNo?: string;
  receiptNote?: string;
  payerId?: string;
  approvedBy?: string;
  approvedAt?: string;
  paidAt?: string;
  reconciledAt?: string;
  updatedAt?: string;
  receipts?: BillReceiptAttachment[];
}

export interface CreateBillInput {
  title: string;
  amount: number;
  direction: BillDirection;
  flowType?: BillFlowType;
  type?: BillLegacyType;
  category?: string;
  projectId?: ProjectId | null;
  ownerId: string;
  date?: string;
  occurredOn?: string;
  sourceNoteId?: string | null;
  scope?: BillScope;
  account?: string;
  targetAccount?: string;
  reimbursementStatus?: BillReimbursementStatus;
  invoiceNo?: string;
  receiptNote?: string;
  payerId?: string;
  approvedBy?: string;
  approvedAt?: string;
  paidAt?: string;
  reconciledAt?: string;
  receipts?: BillReceiptAttachment[];
}
