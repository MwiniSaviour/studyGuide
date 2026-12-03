import { describe, expect, it } from "vitest";
import { suggestionsFor } from "./suggestions";

describe("prompt suggestions", () => {
  it("suggests explaining a document topic instead of summarizing it again", () => {
    const text = "[Page 1]\nINTERACTION DESIGN\nFeedback and affordances shape how a person learns an interface.\n\n[Page 2]\nCOGNITIVE LOAD\nWorking memory limits how much a reader can hold at once.";
    const suggestions = suggestionsFor(text, null);
    expect(suggestions).toHaveLength(3);
    expect(suggestions[0]).toBe('Explain "INTERACTION DESIGN"');
    expect(suggestions.some(s => /Summarize/i.test(s))).toBe(false);
  });

  it("uses passage-specific prompts when text is selected", () => {
    expect(suggestionsFor("[Page 1]\nSome text", { page: 1, text: "affordances shape learning" })[0]).toMatch(/passage/i);
  });
});
