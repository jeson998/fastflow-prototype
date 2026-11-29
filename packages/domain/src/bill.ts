import type { ProjectId } from "./project";

export type BillId = string;
export type BillDirection = "in" | "out";

export type BillScope = "personal" | "team" | "project";
export type BillReimbursementStatus = "none" | "pending" | "approving" | "payout" | "reimbursed" | "reconciled";

export interface Bill {
  id: BillId;
  title: string;
  amount: number;
  direction: BillDirection;
  category: string;
  projectId: ProjectId | null;
  ownerId: string;
  date: string;
  createdAt: string;
  sourceNoteId: string | null;
  version: number;
  deviceId: string | null;
  scope?: BillScope;
  reimbursementStatus?: BillReimbursementStatus;
  receiptNote?: string;
  payerId?: string;
  updatedAt?: string;
}

export interface CreateBillInput {
  title: string;
  amount: number;
  direction: BillDirection;
  category?: string;
  projectId?: ProjectId | null;
  ownerId: string;
  date?: string;
  sourceNoteId?: string | null;
}
