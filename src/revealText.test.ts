import { describe, expect, it } from "vitest";
import { revealPages, revealTerms } from "./revealText";

describe("hint reveal targets", () => {
  it("includes pages named in the source as well as the question page", () => {
    expect(revealPages("See p. 3 and pages 5-7 for the answer.", 2)).toEqual([2, 3, 5, 6, 7]);
  });

  it("keeps only meaningful terms from a source extract", () => {
    expect(revealTerms("The passage names ALPHA and the LOGIC GATE.")).toEqual(["alpha", "logic", "gate"]);
  });
});
