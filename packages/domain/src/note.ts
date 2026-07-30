export type NoteId = string;
export type NoteStatus = "inbox" | "linked" | "converted" | "archived";

export interface NoteLink {
  type: "project" | "task" | "bill";
  id: string;
}

export interface NoteConversion {
  type: "task" | "bill";
  id: string;
}

export interface Note {
  id: NoteId;
  content: string;
  tags: string[];
  pinned: boolean;
  status: NoteStatus;
  links: NoteLink[];
  convertedTo: NoteConversion[];
  createdAt: string;
  updatedAt: string;
  version: number;
  deviceId: string | null;
}

export interface CreateNoteInput {
  content: string;
  tags?: string[];
}
