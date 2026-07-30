import type { CreateNoteInput, Note } from "@fastflow/domain";
import type { Clock, IdGenerator, NoteRepository } from "./ports";

export class NoteContentRequiredError extends Error {
  constructor() {
    super("闪念内容不能为空");
  }
}

export async function createNote(
  input: CreateNoteInput,
  dependencies: { noteRepository: NoteRepository; idGenerator: IdGenerator; clock: Clock; deviceId?: string | null },
): Promise<Note> {
  const content = input.content.trim();
  if (!content) throw new NoteContentRequiredError();

  const now = dependencies.clock.now().toISOString();
  const note: Note = {
    id: dependencies.idGenerator.next(),
    content,
    tags: input.tags ?? [],
    pinned: false,
    status: "inbox",
    links: [],
    convertedTo: [],
    createdAt: now,
    updatedAt: now,
    version: 1,
    deviceId: dependencies.deviceId ?? null,
  };
  await dependencies.noteRepository.save(note);
  return note;
}
