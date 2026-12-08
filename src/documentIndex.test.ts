import { describe, expect, it } from "vitest";
import {
  DOCUMENT_INDEX_VERSION,
  buildDocumentIndex,
  indexTokenEstimate,
  retrieveIndexedContext,
} from "./documentIndex";

function sampleIndex() {
  const text = [
    "[Page 1]",
    "Alpha concept one is described here with basic detail.",
    "[Page 2]",
    "Alpha concept two is explained here with deeper detail.",
  ].join("\n");
  return buildDocumentIndex({ docId: "sample", text, pageCount: 2 });
}

describe("document index", () => {
  it("parses page blocks and records page metadata", () => {
    const text = [
      "[Page 1]",
      "Alpha beta gamma.",
      "[Page 2]",
      "Delta epsilon zeta.",
    ].join("\n");
    const index = buildDocumentIndex({ docId: "doc-1", text, pageCount: 2 });

    expect(index.docId).toBe("doc-1");
    expect(index.version).toBe(DOCUMENT_INDEX_VERSION);
    expect(index.pageCount).toBe(2);
    expect(index.pages.map((page) => page.page)).toEqual([1, 2]);
    expect(index.pages[0].summary).toContain("Alpha");
    expect(index.chunks.map((chunk) => chunk.page)).toEqual([1, 2]);
    expect(index.termFreq.gamma).toBe(1);
    expect(index.termFreq.the).toBeUndefined();
    expect(index.termFreq.alpha).toBe(1);
  });

  it("treats text without page markers as page one", () => {
    const index = buildDocumentIndex({ docId: "doc-no-markers", text: "Alpha beta gamma.", pageCount: 0 });
    expect(index.pages.map((page) => page.page)).toEqual([1]);
    expect(index.pageCount).toBe(1);
    expect(index.chunks).toHaveLength(1);
  });

  it("splits long pages into sentence-safe chunks no larger than the limit", () => {
    const sentence = (number: number) =>
      `Sentence ${number} explains the concept in enough detail to reach a reasonable length.`;
    const text = `[Page 1]\n${Array.from({ length: 30 }, (_, index) => sentence(index + 1)).join(" ")}`;
    const index = buildDocumentIndex({ docId: "doc-long", text, pageCount: 1 });

    expect(index.chunks.length).toBeGreaterThan(1);
    for (const chunk of index.chunks) {
      expect(chunk.page).toBe(1);
      expect(chunk.text.length).toBeLessThanOrEqual(900);
      expect(chunk.text.endsWith(".")).toBe(true);
      expect(chunk.tokens).toBe(indexTokenEstimate(chunk.text));
    }
    expect(new Set(index.chunks.map((chunk) => chunk.id)).size).toBe(index.chunks.length);
  });

  it("estimates tokens as four characters per token, rounded up", () => {
    expect(indexTokenEstimate("")).toBe(0);
    expect(indexTokenEstimate("abcd")).toBe(1);
    expect(indexTokenEstimate("abcde")).toBe(2);
    expect(indexTokenEstimate("a".repeat(900))).toBe(225);
  });

  it("detects exam cue words", () => {
    const text = "[Page 1]\nDefine the law and explain why the formula works. Describe the theorem. Show the list.";
    const index = buildDocumentIndex({ docId: "doc-cues", text, pageCount: 1 });
    const cues = index.chunks[0].cues;

    expect(cues).toEqual(expect.arrayContaining(["define", "law", "explain", "why", "formula", "describe", "theorem", "list"]));
    expect(cues).not.toContain("how");
    expect(index.pages[0].cues).toEqual(cues);
    expect(index.pages[0].terms).toContain("formula");
    expect(index.pages[0].summary.length).toBeGreaterThan(0);
  });

  it("prefers selected pages when the budget is tight", () => {
    const index = sampleIndex();
    const result = retrieveIndexedContext(index, "alpha", { maxChars: 90, pages: [2] });

    expect(result.pages).toEqual([2]);
    expect(result.text).toContain("[Page 2]");
    expect(result.text).not.toContain("[Page 1]");
    expect(result.chunks).toBe(1);
  });

  it("returns selected chunks in page order with page markers", () => {
    const index = sampleIndex();
    const result = retrieveIndexedContext(index, "alpha", { maxChars: 500 });

    expect(result.pages).toEqual([1, 2]);
    expect(result.text.indexOf("[Page 1]")).toBeGreaterThanOrEqual(0);
    expect(result.text.indexOf("[Page 1]")).toBeLessThan(result.text.indexOf("[Page 2]"));
    expect(result.chunks).toBe(2);
  });

  it("never exceeds maxChars and reports token estimates", () => {
    const index = sampleIndex();
    const result = retrieveIndexedContext(index, "alpha", { maxChars: 90 });

    expect(result.text.length).toBeLessThanOrEqual(90);
    expect(result.tokens).toBe(indexTokenEstimate(result.text));
    expect(result.chunks).toBeGreaterThan(0);
    expect(retrieveIndexedContext(index, "alpha", { maxChars: 0 })).toEqual({
      text: "",
      pages: [],
      tokens: 0,
      chunks: 0,
    });
  });
});
