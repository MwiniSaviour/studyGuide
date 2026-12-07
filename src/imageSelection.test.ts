import { describe, expect, it } from "vitest";
import { buildQuickMessages } from "./quickDiscuss";
import {
  buildImageDocumentText,
  cropRectForRegion,
  displayRectFor,
  isUsableRegion,
  normalizeRegion,
  pageTextFromDocument,
  surroundingPageText,
} from "./imageSelection";

describe("image selection geometry", () => {
  it("normalizes a drag from any direction", () => {
    expect(normalizeRegion({ x: 0.6, y: 0.7 }, { x: 0.2, y: 0.3 }))
      .toEqual({ left: 0.2, top: 0.3, right: 0.6, bottom: 0.7 });
  });

  it("clamps a drag that leaves the image", () => {
    expect(normalizeRegion({ x: -0.2, y: 0.1 }, { x: 1.3, y: 0.95 }))
      .toEqual({ left: 0, top: 0.1, right: 1, bottom: 0.95 });
  });

  it("separates clicks from areas worth asking about", () => {
    expect(isUsableRegion({ left: 0.2, top: 0.2, right: 0.2, bottom: 0.2 })).toBe(false);
    expect(isUsableRegion({ left: 0.2, top: 0.2, right: 0.3, bottom: 0.3 })).toBe(true);
  });

  it("maps a normalized region back onto the displayed image", () => {
    expect(displayRectFor(
      { left: 0.25, top: 0.5, right: 0.75, bottom: 0.75 },
      { left: 100, top: 50, width: 400, height: 200 },
    )).toEqual({ left: 200, top: 150, width: 200, height: 50 });
  });
});

describe("crop math", () => {
  it("turns a normalized region into whole-pixel source bounds", () => {
    expect(cropRectForRegion({ left: 0.25, top: 0.5, right: 0.5, bottom: 0.75 }, 800, 600))
      .toEqual({ sx: 200, sy: 300, sw: 200, sh: 150 });
  });

  it("keeps the crop inside the canvas and at least one pixel wide", () => {
    expect(cropRectForRegion({ left: 0, top: 0, right: 1, bottom: 1 }, 1000, 500))
      .toEqual({ sx: 0, sy: 0, sw: 1000, sh: 500 });
    expect(cropRectForRegion({ left: 0.999, top: 0.999, right: 1, bottom: 1 }, 10, 10))
      .toEqual({ sx: 9, sy: 9, sw: 1, sh: 1 });
  });
});

describe("image context payload", () => {
  const region = { left: 0.25, top: 0.1, right: 0.6, bottom: 0.4 };

  it("includes the region coordinates and the page text", () => {
    const text = buildImageDocumentText({ pageNumber: 4, region, pageText: "The membrane controls what enters the cell." });
    expect(text).toContain("page 4");
    expect(text).toContain("left 0.250");
    expect(text).toContain("The membrane controls what enters the cell.");
  });

  it("says plainly when no vision model could see the image", () => {
    const text = buildImageDocumentText({ pageNumber: 4, region, pageText: "Cell diagram." });
    expect(text).toContain("could not be visually interpreted");
    expect(text).not.toMatch(/data:image/);
  });

  it("uses a vision description when one is available", () => {
    const text = buildImageDocumentText({ pageNumber: 4, region, pageText: "Cell diagram.",
      description: "A labeled diagram of a plant cell." });
    expect(text).toContain("A labeled diagram of a plant cell.");
    expect(text).not.toContain("could not be visually interpreted");
  });

  it("says the attached crop is only the selected region", () => {
    const text = buildImageDocumentText({ pageNumber: 4, region, pageText: "Cell diagram.", imageAttached: true });
    expect(text).toContain("attached to the question");
    expect(text).toContain("not the whole page");
    expect(text).toContain("only the selected region");
    expect(text).not.toContain("could not be visually interpreted");
  });

  it("labels the selected page and cites surrounding excerpts", () => {
    const text = buildImageDocumentText({ pageNumber: 4, region, pageText: "Selected page words.",
      surroundingText: "[Page 3]\nPrevious page words.\n\n[Page 5]\nNext page words." });
    expect(text).toContain("[Page 4 — selected page text]\nSelected page words.");
    expect(text).toContain("[Surrounding page text]\n[Page 3]");
    expect(text).toContain("[Page 5]\nNext page words.");
  });

  it("asks about the selected region without putting image bytes in the chat", () => {
    const messages = buildQuickMessages({ text: "", page: 4,
      image: { dataUrl: "data:image/png;base64,AAAA", mime: "image/png", pageNumber: 4, region } });
    expect(messages[0].content).toContain("selected image region");
    expect(messages[0].content).toContain("not the whole page");
    expect(messages[0].content).not.toContain("base64");
  });
});

describe("surrounding page text", () => {
  const document = "[Page 1]\nFirst page text.\n\n[Page 2]\n\n\n[Page 3]\nSelected page text.\n\n[Page 4]\nFourth page text.\n\n[Page 5]\nFifth page text.\n\n";

  it("takes the nearest readable page on each side, with [Page N] citations", () => {
    const around = surroundingPageText(document, 3);
    expect(around).toContain("[Page 1]\nFirst page text.");
    expect(around).toContain("[Page 4]\nFourth page text.");
    expect(around).not.toContain("[Page 2]");
    expect(around).not.toContain("[Page 5]");
    expect(around.split("[Page ").length - 1).toBe(2);
  });

  it("caps the result to three pages including the selection", () => {
    expect(surroundingPageText(document, 3, 1)).toBe("[Page 1]\nFirst page text.");
  });

  it("skips empty pages when looking for neighbors", () => {
    expect(surroundingPageText(document, 1)).toBe("[Page 3]\nSelected page text.");
  });

  it("returns nothing when there are no readable neighbors", () => {
    expect(surroundingPageText("[Page 1]\nOnly.", 1)).toBe("");
    expect(surroundingPageText(document, 99)).toBe("");
  });

  it("trims long excerpts", () => {
    const long = "[Page 1]\n" + "a".repeat(1400) + "\n\n[Page 2]\nSelected.\n\n";
    const around = surroundingPageText(long, 2);
    expect(around.length).toBeLessThan(1300);
    expect(around.endsWith("…")).toBe(true);
  });
});

describe("page text lookup", () => {
  const document = "[Page 1]\nOne\n\n[Page 2]\nTwo\n\n[Page 10]\nTen\n\n";

  it("returns only the requested page", () => {
    expect(pageTextFromDocument(document, 2)).toBe("Two");
    expect(pageTextFromDocument(document, 10)).toBe("Ten");
  });

  it("returns an empty string when the page has no text block", () => {
    expect(pageTextFromDocument(document, 3)).toBe("");
  });
});
