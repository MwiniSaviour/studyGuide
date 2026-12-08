import { describe, expect, it } from "vitest";
import { findWordIndex, indexWords, wordAt, wordStartIn, wordsWithOffsets } from "./readingHighlight";

describe("spoken-word lookup", () => {
  it("finds the word under a speech boundary", () => {
    const text = "A cell is the smallest unit of life.";
    expect(wordAt(text, 0)?.text).toBe("A");
    expect(wordAt(text, 9)?.text).toBe("the");
  });

  it("moves to the next word from whitespace", () => {
    expect(wordAt("Hello, world!", 6)?.text).toBe("world!");
    expect(wordAt("Hello, world!", 13)?.text).toBe("world!");
  });

  it("keeps punctuation in the highlighted span", () => {
    expect(wordsWithOffsets("Read this, then stop.").map(word => word.text))
      .toEqual(["Read", "this,", "then", "stop."]);
  });

  it("matches whole words regardless of case and repeated occurrences", () => {
    const text = "Cell growth is cell division.";
    const first = findWordIndex(text, "cell");
    expect(first).toBe(0);
    expect(findWordIndex(text, "CELL", first + 1)).toBe(15);
    expect(findWordIndex(text, "cell", 21)).toBe(-1);
  });

  it("does not match a word inside another word", () => {
    expect(findWordIndex("A cellular cell.", "cell")).toBe(11);
  });

  it("indexes repeated words once for offset lookups", () => {
    const words = indexWords("Cell growth is cell division.");
    expect(words.get("cell")).toEqual([0, 15]);
    expect(wordStartIn(words, "CELL", 1)).toBe(15);
    expect(wordStartIn(words, "growth,")).toBe(5);
    expect(wordStartIn(words, "missing")).toBe(-1);
  });
});
