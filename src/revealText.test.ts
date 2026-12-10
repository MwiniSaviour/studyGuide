// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { findRevealTargets, revealPages, revealTerms } from "./revealText";

describe("hint reveal targets", () => {
  it("includes pages named in the source as well as the question page", () => {
    expect(revealPages("See p. 3 and pages 5-7 for the answer.", 2)).toEqual([2, 3, 5, 6, 7]);
  });

  it("keeps only meaningful terms from a source extract", () => {
    expect(revealTerms("The passage names ALPHA and the LOGIC GATE.")).toEqual(["alpha", "logic", "gate"]);
  });

  it("highlights every text span that matches the source", () => {
    document.body.innerHTML = `<div class="page" data-page-number="3"><div class="textLayer"><span>Ring</span><span>counter</span><span>shift register</span></div></div>`;
    expect(findRevealTargets([3], "Ring counter").map(node => node.textContent)).toEqual(["Ring", "counter"]);
  });

  it("marks the whole page when the source covers most of its text", () => {
    document.body.innerHTML = `<div class="page" data-page-number="3"><div class="textLayer"><span>A ring counter is a shift register</span><span>with one hot bit moving around the loop</span></div></div>`;
    const targets = findRevealTargets([3], "A ring counter is a shift register with one hot bit moving around the loop");
    expect(targets).toHaveLength(1);
    expect(targets[0].classList.contains("page")).toBe(true);
  });
});
