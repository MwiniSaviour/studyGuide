// @vitest-environment jsdom
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSavedDiscussion, discussionPreview, restoreRange, serializeRange,
  validateSavedDiscussion, validateSavedDiscussions, type SavedPassage, type SavedTurn,
} from "./discussionNotes";

const passage: SavedPassage = { text: "A cell is the smallest unit of life.", page: 3, markId: "m1" };
const turns: SavedTurn[] = [
  { role: "user", content: "Explain this passage in plain words." },
  { role: "assistant", content: "It is the basic building block." },
  { role: "user", content: "What about tissue?" },
  { role: "assistant", content: "Tissue is a group of cells." },
];

async function freshStore() {
  vi.resetModules();
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
  });
  return await import("./recent");
}

beforeEach(() => {
  vi.unstubAllGlobals();
  if (!globalThis.crypto.randomUUID) {
    Object.defineProperty(globalThis.crypto, "randomUUID", { value: () => `uuid-${Math.random()}`, configurable: true });
  }
});
afterEach(() => vi.unstubAllGlobals());

describe("saved discussion records", () => {
  it("creates a record with an id, timestamps, and every turn", () => {
    const discussion = createSavedDiscussion(passage, turns);
    expect(discussion.id).toBeTruthy();
    expect(discussion.createdAt).toBeGreaterThan(0);
    expect(discussion.updatedAt).toBe(discussion.createdAt);
    expect(discussion.passage).toEqual(passage);
    expect(discussion.turns).toEqual(turns);
    expect(validateSavedDiscussion(JSON.parse(JSON.stringify(discussion)))).toEqual(discussion);
  });

  it("rejects malformed records instead of showing them in the notes panel", () => {
    const discussion = createSavedDiscussion(passage, turns);
    expect(validateSavedDiscussion({ ...discussion, turns: "not an array" })).toBeNull();
    expect(validateSavedDiscussion({ ...discussion, passage: { ...passage, page: "three" } })).toBeNull();
    expect(validateSavedDiscussions({ good: discussion, bad: { ...discussion, id: 7 }, empty: null }))
      .toEqual({ good: discussion });
  });

  it("round-trips discussions through DocNotes without dropping old note data", async () => {
    const { saveNotes, getNotes } = await freshStore();
    const discussion = createSavedDiscussion(passage, turns);
    await saveNotes({
      id: "doc", note: "", marks: [], updatedAt: 1,
      discussions: { [discussion.id]: discussion },
      quiz: { question: "old data" },
    } as never, 0);
    const { value } = await getNotes("doc");
    expect(value?.discussions?.[discussion.id]).toEqual(discussion);
    expect((value as unknown as Record<string, unknown>).quiz).toEqual({ question: "old data" });
  });

  it("keeps a record whose only content is a saved discussion", async () => {
    const { saveNotes, getNotes } = await freshStore();
    const discussion = createSavedDiscussion(passage, turns);
    await saveNotes({ id: "doc", note: "", marks: [], discussions: { [discussion.id]: discussion }, updatedAt: 1 }, 0);
    expect((await getNotes("doc")).value?.discussions?.[discussion.id]).toEqual(discussion);
  });

  it("does not overwrite a newer discussion record with a stale generation", async () => {
    const { saveNotes, getNotes } = await freshStore();
    const discussion = createSavedDiscussion(passage, turns);
    await saveNotes({ id: "doc", note: "", marks: [], discussions: { [discussion.id]: discussion }, updatedAt: 1 }, 0);
    await saveNotes({ id: "doc", note: "stale", marks: [], discussions: {}, updatedAt: 2 }, 9);
    expect((await getNotes("doc")).value?.discussions?.[discussion.id]).toEqual(discussion);
  });

  it("previews the latest user question, falling back to the first answer", () => {
    const discussion = createSavedDiscussion(passage, turns);
    expect(discussionPreview(discussion)).toContain("What about tissue?");
    expect(discussionPreview({ ...discussion, turns: turns.slice(0, 2) })).toContain("It is the basic building block.");
  });
});

describe("selection ranges", () => {
  it("restores a serialized range well enough to select the passage again", () => {
    document.body.innerHTML = "<div><span>The cell is small</span></div>";
    const text = document.querySelector("span")!.firstChild!;
    const range = document.createRange();
    range.setStart(text, 4);
    range.setEnd(text, 8);
    const saved = serializeRange(range);
    expect(saved?.text).toBe("cell");
    const restored = restoreRange(saved);
    expect(restored?.toString()).toBe("cell");
    const selection = document.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(restored!);
    expect(selection.toString()).toBe("cell");
  });

  it("finds the passage on the rendered page, not a note that quotes it", () => {
    document.body.innerHTML = '<div class="notes-panel">cell</div><div class="textLayer"><span>The cell is small</span></div>';
    const node = document.querySelector(".textLayer span")!.firstChild!;
    const range = document.createRange();
    range.setStart(node, 4);
    range.setEnd(node, 8);
    const saved = serializeRange(range)!;
    document.querySelector(".textLayer")!.textContent = "The cell is small";
    const restored = restoreRange({ ...saved, startPath: [99], endPath: [99] });
    expect(restored?.toString()).toBe("cell");
    expect(restored!.startContainer.parentElement!.closest(".textLayer")).toBeTruthy();
  });

  it("returns null for missing or detached ranges", () => {
    expect(restoreRange(null)).toBeNull();
    expect(restoreRange({ startPath: [0, 0, 99], endPath: [0, 0, 99], startOffset: 0, endOffset: 1, text: "gone" })).toBeNull();
  });
});
