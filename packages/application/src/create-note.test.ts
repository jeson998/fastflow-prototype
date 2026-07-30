import { describe, expect, it } from "vitest";
import { createNote, NoteContentRequiredError } from "./create-note";
import type { NoteRepository } from "./ports";

describe("createNote", () => {
  const repository = (): NoteRepository => ({
    list: async () => [],
    getById: async () => null,
    save: async () => undefined,
  });

  it("保存默认位于收件箱的闪念", async () => {
    const note = await createNote(
      { content: "  下周联系设计师  ", tags: ["工作"] },
      {
        noteRepository: repository(),
        idGenerator: { next: () => "note_001" },
        clock: { now: () => new Date("2026-07-29T08:00:00.000Z") },
      },
    );

    expect(note).toMatchObject({ content: "下周联系设计师", tags: ["工作"], status: "inbox" });
  });

  it("拒绝空闪念", async () => {
    await expect(
      createNote(
        { content: " " },
        { noteRepository: repository(), idGenerator: { next: () => "unused" }, clock: { now: () => new Date() } },
      ),
    ).rejects.toBeInstanceOf(NoteContentRequiredError);
  });
});
