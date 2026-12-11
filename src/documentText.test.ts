import { describe, expect, it } from "vitest";
import { spreadDocumentText } from "./documentText";

describe("spreadDocumentText", () => {
  it("samples pages across the document instead of only the opening pages", () => {
    const text = Array.from({ length: 20 }, (_, index) => `[Page ${index + 1}]\nPage ${index + 1} covers logic gates and counters in detail.`).join("\n\n");
    const spread = spreadDocumentText(text, 1_200);
    expect(spread).toContain("[Page 1]");
    expect(spread).toContain("[Page 20]");
    expect((spread.match(/\[Page \d+\]/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(spread.length).toBeLessThanOrEqual(1_200);
  });

  it("respects an explicit page selection", () => {
    const text = "[Page 1]\nIntro\n\n[Page 2]\nCounters\n\n[Page 3]\nRegisters";
    expect(spreadDocumentText(text, 1_000, [2])).toContain("Counters");
    expect(spreadDocumentText(text, 1_000, [2])).not.toContain("Intro");
  });
});
