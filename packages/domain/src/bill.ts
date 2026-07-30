import type { ProjectId } from "./project";

export type BillId = string;
export type BillDirection = "in" | "out";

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
