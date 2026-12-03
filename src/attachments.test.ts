import { describe, expect, it } from "vitest";
import { attachmentReference, referencesFor } from "./attachments";

describe("attachments", () => {
  it("keeps only name, size and type as a reference", () => {
    const reference = attachmentReference({ name: "chart.png", size: 24_000, type: "image/png" });
    expect(reference).toEqual({ name: "chart.png", size: 24_000, type: "image/png" });
  });

  it("adds references only when the question asks about them", () => {
    const refs = [{ name: "chart.png", size: 24_000, type: "image/png" }, { name: "notes.txt", size: 80, type: "text/plain" }];
    expect(referencesFor("What does chart.png show?", refs)).toContain("chart.png");
    expect(referencesFor("Explain this page", refs)).toBe("");
    expect(referencesFor("Compare the attached files", refs)).toContain("notes.txt");
  });
});
