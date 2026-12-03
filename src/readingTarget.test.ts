import { describe, expect, it } from "vitest";
import { countWords, DEFAULT_TARGET_WPM, normalizeTargetWpm, pageWordCounts, readingStats, targetMinutes, wordsRemaining } from "./readingTarget";
import type { StudyActivity } from "./study";

const activity = (over: Partial<StudyActivity>): StudyActivity => ({
  id: "a", kind: "reading", docId: "doc", at: 1, durationMs: 60_000, pages: 1, ...over,
});

describe("reading target", () => {
  it("counts words and splits them by page", () => {
    expect(countWords("Hello, world! It's a test—one, two.")).toBe(7);
    const text = "[Page 1]\nOne two three\n\n[Page 2]\nFour five\n\n[Page 3]\nSix\n\n";
    expect(pageWordCounts(text, 3)).toEqual([3, 2, 1]);
    expect(pageWordCounts("Just one page of text", 1)).toEqual([5]);
  });

  it("computes the standard time from remaining words and the target rate", () => {
    const pages = [100, 200, 300];
    expect(wordsRemaining(pages, 1)).toBe(500);
    expect(targetMinutes(500, 200)).toBe(3);
    expect(targetMinutes(0, 200)).toBeNull();
    expect(DEFAULT_TARGET_WPM).toBe(200);
    expect(normalizeTargetWpm("250")).toBe(250);
    expect(normalizeTargetWpm(5)).toBe(50);
    expect(normalizeTargetWpm("bad")).toBe(200);
  });

  it("derives your reading rate from any saved session, without the old gate", () => {
    const pages = [100, 100, 100];
    expect(readingStats([activity({ durationMs: 30_000, pages: 1 })], "doc", pages)).toMatchObject({
      avgMinutesPerPage: 0.5,
      readingWpm: 200,
    });
    expect(readingStats([activity({ docId: "other" })], "doc", pages).readingWpm).toBeNull();
  });
});
