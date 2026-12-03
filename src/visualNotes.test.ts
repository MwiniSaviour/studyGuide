import { describe, expect, it } from "vitest";
import { capNotes, hasUsableText, pageOrder, visibleNotes } from "./visualNotes";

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
