// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { capNotes, hasUsableText, pageOrder, renderPageImage, visibleNotes } from "./visualNotes";

describe("visual note scheduling", () => {
  it("prioritizes the current page, then its nearest neighbors", () => {
    expect(pageOrder(3, 5)).toEqual([3, 4, 2, 5, 1]);
    expect(pageOrder(1, 3)).toEqual([1, 2, 3]);
  });
});

describe("page text detection", () => {
  it("treats a page with only a short caption as needing vision", () => {
    expect(hasUsableText("[Page 1]\n\n[Page 2]\nFig. 2\n\n")).toBe(false);
  });

  it("treats a page with a real paragraph as text-backed", () => {
    expect(hasUsableText("[Page 1]\nThe keeper climbed the spiral stairs each night and polished the lens.\n\n")).toBe(true);
  });
});

describe("notes in answers", () => {
  const notes = [
    { page: 1, text: "A chart of tidal heights rises toward the right.", createdAt: 1 },
    { page: 2, text: "A photograph of a lighthouse at dusk.", createdAt: 2 },
    { page: 3, text: "A table of quarterly sales.", createdAt: 3 },
  ];

  it("includes notes for text-poor pages and pages matching the question", () => {
    const text = "[Page 1]\n\n[Page 2]\nA long paragraph of ordinary document text with plenty of words to read.\n\n[Page 3]\nAnother long paragraph with plenty of words to read here and keep reading.\n\n";
    expect(visibleNotes(text, "What does the chart show?", notes)).toEqual([notes[0]]);
    expect(visibleNotes(text, "Describe the lighthouse photograph", notes).map(note => note.page)).toEqual(expect.arrayContaining([2]));
  });

  it("caps notes and characters", () => {
    expect(capNotes(notes, 2, 100)).toEqual(notes.slice(0, 2));
    expect(capNotes([{ page: 1, text: "x".repeat(100), createdAt: 1 }], 8, 40)[0].text.length).toBeLessThanOrEqual(40);
  });
});

function fakePdf(size: { width: number; height: number }, handlers: {
  onRender?: (canvas: HTMLCanvasElement) => void;
  onCancel?: () => void;
  promise?: () => Promise<void>;
} = {}) {
  const page = {
    getViewport({ scale }: { scale: number }) {
      return { width: size.width * scale, height: size.height * scale };
    },
    render({ canvas }: { canvas: HTMLCanvasElement }) {
      handlers.onRender?.(canvas);
      return { cancel: () => handlers.onCancel?.(), promise: handlers.promise?.() ?? Promise.resolve() };
    },
  };
  return { getPage: async () => page };
}

describe("background page rendering", () => {
  afterEach(() => vi.restoreAllMocks());

  it("caps the page image and releases its canvas after encoding", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => "data:image/jpeg;base64,AAAA");
    let rendered: HTMLCanvasElement | undefined;
    let dimensions: number[] = [];
    const pdf = fakePdf({ width: 3000, height: 2000 }, {
      onRender: canvas => { rendered = canvas; dimensions = [canvas.width, canvas.height]; },
    });
    const image = await renderPageImage(pdf as never, 1, 1500);
    expect(dimensions).toEqual([1500, 1000]);
    expect(image).toContain("data:image/jpeg");
    expect(rendered!.width).toBe(0);
    expect(rendered!.height).toBe(0);
  });

  it("cancels the page render and releases its canvas on abort", async () => {
    let cancelled = 0;
    let rendered: HTMLCanvasElement | undefined;
    let rejectRender: (() => void) | undefined;
    let started!: () => void;
    const rendering = new Promise<void>(resolve => { started = resolve; });
    const pdf = fakePdf({ width: 1000, height: 800 }, {
      onRender: canvas => { rendered = canvas; started(); },
      onCancel: () => { cancelled++; rejectRender?.(); },
      promise: () => new Promise<void>((_, reject) => { rejectRender = () => reject(new Error("Rendering cancelled")); }),
    });
    const controller = new AbortController();
    const pending = renderPageImage(pdf as never, 1, 1500, controller.signal);
    await rendering;
    controller.abort();
    await expect(pending).rejects.toThrow(/abort|cancel/i);
    expect(cancelled).toBe(1);
    expect(rendered!.width).toBe(0);
    expect(rendered!.height).toBe(0);
  });

  it("does not render a page when the signal was already aborted", async () => {
    let pages = 0;
    const pdf = { getPage: async () => { pages++; throw new Error("unexpected"); } };
    const controller = new AbortController();
    controller.abort();
    await expect(renderPageImage(pdf as never, 1, 1500, controller.signal)).rejects.toThrow();
    expect(pages).toBe(0);
  });
});
