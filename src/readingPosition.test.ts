import { describe, expect, it } from "vitest";
import { formatClock, readingPosition } from "./readingPosition";

const chunk = (page: number, words: number) => ({ page, text: Array.from({ length: words }, () => "word").join(" ") });

describe("readingPosition", () => {
  it("measures the text before the current chunk", () => {
    const position = readingPosition([chunk(1, 180), chunk(2, 180)], 1, 1);
    expect(position.fraction).toBeCloseTo(0.5);
    expect(position.elapsed).toBeCloseTo(60);
    expect(position.total).toBeCloseTo(120);
  });

  it("shortens the estimate at a faster reading speed", () => {
    const position = readingPosition([chunk(1, 180), chunk(2, 180)], 1, 2);
    expect(position.elapsed).toBeCloseTo(30);
    expect(position.total).toBeCloseTo(60);
  });

  it("clamps stale indexes instead of reporting impossible progress", () => {
    const position = readingPosition([chunk(1, 90)], 9, 1);
    expect(position.fraction).toBe(1);
    expect(position.elapsed).toBeCloseTo(30);
    expect(readingPosition([chunk(1, 90)], -4, 1).fraction).toBe(0);
  });

  it("is empty for a document with no chunks", () => {
    expect(readingPosition([], 0, 1)).toEqual({ fraction: 0, elapsed: 0, total: 0 });
  });
});

describe("formatClock", () => {
  it("keeps the minutes:seconds form for short readings", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(-9)).toBe("0:00");
  });

  it("adds hours only when the estimate needs them", () => {
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(3723)).toBe("1:02:03");
  });
});
