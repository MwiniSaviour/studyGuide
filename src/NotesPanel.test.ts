// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotesPanel } from "./NotesPanel";
import { createSavedDiscussion, type SavedDiscussion, type SavedPassage, type SavedTurn } from "./discussionNotes";
import { notesJson, notesMarkdown } from "./noteExport";
import type { MarkupState } from "./markup";
import type { PDFDocumentProxy } from "./pdf";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const textTurns: SavedTurn[] = [
  { role: "user", content: "Explain this passage in plain words." },
  { role: "assistant", content: "It describes a cell." },
  { role: "user", content: "And the nucleus?" },
  { role: "assistant", content: "The nucleus holds DNA." },
];
const imagePassage: SavedPassage = {
  text: "", page: 4,
  image: {
    dataUrl: "data:image/png;base64,AA",
    mime: "image/png",
    pageNumber: 4,
    region: { left: 0.1, top: 0.2, right: 0.6, bottom: 0.8 },
  },
};
const text = createSavedDiscussion({ text: "A cell has a nucleus.", page: 2 }, textTurns, { id: "text-disc", createdAt: 1000 });
const image = createSavedDiscussion(imagePassage, textTurns.slice(0, 2), { id: "image-disc", createdAt: 2000 });
const standalone = { id: "standalone-note", page: 3, text: "A note with no source", html: "<p>A note with no source</p><img class=\"note-inline-image\" src=\"data:image/png;base64,AA\" alt=\"Pasted image\">", title: "A note with no source", createdAt: 3000 };
const state: MarkupState = {
  marks: [], note: "Document note", bookmarkedPages: [],
  discussions: { [text.id]: text, [image.id]: image },
  standaloneNotes: [standalone], noteImages: { [standalone.id]: ["data:image/png;base64,AA"] },
};

let root: Root;
let container: HTMLElement;
let onContinueDiscussion: ReturnType<typeof vi.fn<(discussion: SavedDiscussion) => void>>;
let onDeleteDiscussion: ReturnType<typeof vi.fn<(id: string) => void>>;
let onGoToPage: ReturnType<typeof vi.fn<(page: number) => void>>;
let onNewNote: ReturnType<typeof vi.fn<() => void>>;
let onDiscussNote: ReturnType<typeof vi.fn<(text: string, page: number) => void>>;
let onAskNote: ReturnType<typeof vi.fn<(text: string, page: number) => void>>;
let onDocNote: ReturnType<typeof vi.fn<(note: string) => void>>;
let onStandaloneNote: ReturnType<typeof vi.fn<(id: string, text: string, html: string) => void>>;

beforeEach(() => {
  if (!globalThis.crypto.randomUUID) {
    Object.defineProperty(globalThis.crypto, "randomUUID", { value: () => "test-id", configurable: true });
  }
  onContinueDiscussion = vi.fn<(discussion: SavedDiscussion) => void>();
  onDeleteDiscussion = vi.fn<(id: string) => void>();
  onGoToPage = vi.fn<(page: number) => void>();
  onNewNote = vi.fn();
  onDiscussNote = vi.fn<(text: string, page: number) => void>();
  onAskNote = vi.fn<(text: string, page: number) => void>();
  onDocNote = vi.fn<(note: string) => void>();
  onStandaloneNote = vi.fn<(id: string, text: string, html: string) => void>();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mount = async () => {
  await act(async () => {
    root.render(createElement(NotesPanel, {
      state, persisted: true, onExport: vi.fn(), onReveal: vi.fn(), onNote: vi.fn(), onRemove: vi.fn(),
      onDocNote, onAsk: vi.fn(), onDiscussNote, onAskNote, onNewNote,
      onStandaloneNote, onStandaloneTitle: vi.fn(), onRemoveStandaloneNote: vi.fn(),
      onContinueDiscussion, onDeleteDiscussion, onGoToPage,
    }));
  });
};

describe("saved discussions in the notes panel", () => {
  it("lists text and image discussions with their page and a preview", async () => {
    await mount();
    expect(container.textContent).toContain("Discussions");
    expect(container.textContent).toContain("And the nucleus?");
    expect(container.querySelectorAll(".discussion-card")).toHaveLength(2);
    const pages = [...container.querySelectorAll(".discussion-card .mark-page")].map(el => el.textContent);
    expect(pages).toEqual(["p. 2", "p. 4"]);
  });

  it("continues the discussion that was clicked", async () => {
    await mount();
    const card = container.querySelectorAll(".discussion-card")[0];
    await act(async () => { card.querySelector<HTMLButtonElement>(".card-toggle")!.click(); });
    await act(async () => { card.querySelector<HTMLButtonElement>("[aria-label='Continue discussion']")!.click(); });
    expect(onContinueDiscussion).toHaveBeenCalledTimes(1);
    expect(onContinueDiscussion.mock.calls[0][0]).toEqual(text);
  });

  it("deletes the discussion that was clicked", async () => {
    await mount();
    const card = container.querySelectorAll(".discussion-card")[1];
    await act(async () => { card.querySelector<HTMLButtonElement>(".card-toggle")!.click(); });
    await act(async () => { card.querySelector<HTMLButtonElement>("[aria-label='Delete discussion']")!.click(); });
    expect(onDeleteDiscussion).toHaveBeenCalledWith(image.id);
  });

  it("links a discussion's page", async () => {
    await mount();
    const card = container.querySelectorAll(".discussion-card")[1];
    await act(async () => { card.querySelector<HTMLButtonElement>(".card-reveal")!.click(); });
    expect(onGoToPage).toHaveBeenCalledWith(4);
  });

  it("shows unattached notes as rich cards with three actions", async () => {
    await mount();
    const card = container.querySelectorAll(".standalone-note")[1];
    expect(card.querySelector<HTMLInputElement>(".note-title")?.value).toContain("A note with no source");
    expect(card.querySelector(".note-editor")).toBeFalsy();
    await act(async () => { card.querySelector<HTMLButtonElement>(".card-toggle")!.click(); });
    expect(card.querySelector(".note-editor img.note-inline-image")).toBeTruthy();
    expect(card.querySelectorAll(".mark-actions .pill-btn")).toHaveLength(3);
    await act(async () => { card.querySelector<HTMLButtonElement>("[aria-label='Discuss']")!.click(); });
    expect(onDiscussNote).toHaveBeenCalledWith("A note with no source", 3);
  });

  it("opens a note image enlarged and removes it from the note", async () => {
    await mount();
    const card = container.querySelectorAll(".standalone-note")[1];
    await act(async () => { card.querySelector<HTMLButtonElement>(".card-toggle")!.click(); });
    await act(async () => { card.querySelector<HTMLImageElement>(".note-inline-image")!.click(); });
    const dialog = document.body.querySelector<HTMLElement>('[aria-label="Note image"]')!;
    expect(dialog).toBeTruthy();
    await act(async () => {
      [...dialog.querySelectorAll("button")].find(button => button.textContent === "Remove image")!.click();
    });
    expect(onStandaloneNote).toHaveBeenCalledWith("standalone-note", "A note with no source", "<p>A note with no source</p>");
  });

  it("offers a new-note button beside Export", async () => {
    await mount();
    const button = container.querySelector<HTMLButtonElement>("[aria-label='New note']")!;
    expect(button).toBeTruthy();
    await act(async () => { button.click(); });
    expect(onNewNote).toHaveBeenCalledTimes(1);
  });

  it("does not resurrect a pending document note when the panel unmounts after a clear", async () => {
    await mount();
    await act(async () => { container.querySelector<HTMLButtonElement>(".standalone-note .card-toggle")!.click(); });
    const editor = container.querySelector<HTMLDivElement>(".standalone-note .note-editor")!;
    await act(async () => {
      editor.innerHTML = "<p>Unsaved draft</p>";
      editor.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { root.unmount(); });
    expect(onDocNote).not.toHaveBeenCalledWith("Unsaved draft", "<p>Unsaved draft</p>");
  });

  it("includes discussions in Markdown and JSON note exports", async () => {
    const markdown = notesMarkdown("Chapter.pdf", state);
    expect(markdown).toContain("## Discussions");
    expect(markdown).toContain("The nucleus holds DNA.");
    expect(markdown).toContain("p. 4");
    const pdf = { numPages: 10, getOutline: async () => [] } as unknown as PDFDocumentProxy;
    const json = JSON.parse(await notesJson({ name: "Chapter.pdf", id: "doc", pdf }, state));
    expect(json.discussions).toHaveLength(2);
    expect(json.discussions.find((d: { id: string }) => d.id === text.id).turns).toEqual(textTurns);
    expect(json.discussions.find((d: { id: string }) => d.id === image.id).passage.image).toEqual(imagePassage.image);
  });
});
