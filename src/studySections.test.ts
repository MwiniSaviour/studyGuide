import { describe, expect, it } from "vitest";
import {
  buildSectionSummary,
  buildSummarySections,
  ensureSummaryWindows,
  migrateSummarySections,
  summaryWindows,
} from "./study";

describe("summary windows", () => {
  it("splits documents into fixed ten-page ranges", () => {
    expect(summaryWindows(1)).toEqual([{ startPage: 1, endPage: 1 }]);
    expect(summaryWindows(10)).toEqual([{ startPage: 1, endPage: 10 }]);
    expect(summaryWindows(11)).toEqual([{ startPage: 1, endPage: 10 }, { startPage: 11, endPage: 11 }]);
    expect(summaryWindows(25)).toEqual([
      { startPage: 1, endPage: 10 },
      { startPage: 11, endPage: 20 },
      { startPage: 21, endPage: 25 },
    ]);
  });

  it("never selects a sentence from another window", () => {
    const text = [
      "[Page 3]",
      "Photosynthesis converts sunlight into chemical energy inside chloroplasts.",
      "Chlorophyll absorbs light so the plant can make glucose for growth.",
      "[Page 57]",
      "Bank reserves protect depositors when a lender faces a sudden withdrawal.",
    ].join("\n");
    const lines = buildSectionSummary(text, 1, 10);
    expect(lines.some(line => /bank reserves/i.test(line.text))).toBe(false);
  });

  it("summarizes every page once in reading order", () => {
    const text = [
      "[Page 1]",
      "Cells store genetic information in DNA inside the nucleus.",
      "[Page 2]",
      "Proteins are assembled from amino acids by ribosomes.",
      "[Page 3]",
      "Enzymes speed up reactions without being consumed.",
    ].join("\n");
    const lines = buildSectionSummary(text, 1, 3);
    expect(lines.map(line => line.page)).toEqual([1, 2, 3]);
    expect(new Set(lines.map(line => line.page)).size).toBe(3);
  });

  it("includes a placeholder instead of skipping a page with no text", () => {
    const text = [
      "[Page 1]",
      "Cells store genetic information in DNA inside the nucleus.",
      "[Page 3]",
      "Enzymes speed up reactions without being consumed.",
    ].join("\n");
    const lines = buildSectionSummary(text, 1, 3);
    expect(lines.map(line => line.page)).toEqual([1, 2, 3]);
    expect(lines[1].text).toMatch(/no readable text/i);
  });

  it("links a page that continues the previous page instead of repeating it", () => {
    const text = [
      "[Page 4]",
      "The light reactions capture energy and produce oxygen as the plant",
      "[Page 5]",
      "continues through the Calvin cycle to assemble sugar molecules.",
    ].join("\n");
    const lines = buildSectionSummary(text, 4, 5);
    expect(lines).toHaveLength(1);
    expect(lines[0].page).toBe(4);
    expect(lines[0].endPage).toBe(5);
    expect(lines[0].text).toContain("Calvin cycle");
  });

  it("keeps a page summary focused on that page's own topic", () => {
    const text = [
      "[Page 1]",
      "Photosynthesis converts sunlight into chemical energy inside chloroplasts.",
      "Chlorophyll absorbs light so the plant can make glucose for growth.",
      "The Calvin cycle uses carbon dioxide to assemble sugar molecules.",
      "[Page 2]",
      "Banks hold deposits and lend a portion of that money to borrowers.",
      "A bank run happens when many depositors withdraw funds at once.",
    ].join("\n");
    const lines = buildSectionSummary(text, 1, 2, 2);
    expect(lines).toHaveLength(2);
    expect(lines[0].text).toMatch(/photosynthesis|chlorophyll|calvin|carbon dioxide/i);
    expect(lines[1].text).toMatch(/banks|deposits|depositors/i);
  });

  it("builds one section per page window including the final short window", () => {
    const text = "[Page 12]\nGradient descent changes parameters to reduce the loss.";
    const sections = buildSummarySections(text, 25);
    expect(sections.map(section => [section.startPage, section.endPage]))
      .toEqual([[1, 10], [11, 20], [21, 25]]);
    expect(sections[1].lines.some(line => line.page === 12)).toBe(true);
  });

  it("fills every page-range slot for a 130-page document", () => {
    const legacy = [
      { id: "summary-1-10", startPage: 1, endPage: 10, lines: [{ text: "Early.", page: 1 }], updatedAt: 0, variant: 0 },
      { id: "summary-21-30", startPage: 21, endPage: 30, lines: [{ text: "Middle.", page: 21 }], updatedAt: 0, variant: 0 },
    ];
    const sections = ensureSummaryWindows(legacy, 130);
    expect(sections.map(section => section.startPage))
      .toEqual([1, 11, 21, 31, 41, 51, 61, 71, 81, 91, 101, 111, 121]);
    expect(sections[0].lines).toHaveLength(1);
    expect(sections[1].lines).toEqual([]);
  });
  it("migrates legacy summary lines into their page windows", () => {
    const sections = migrateSummarySections([
      { text: "A sentence from the early pages.", page: 3 },
      { text: "A sentence from a much later page.", page: 57 },
    ]);
    expect(sections.map(section => [section.startPage, section.endPage]))
      .toEqual([[1, 10], [51, 60]]);
    expect(sections[1].lines[0].text).toContain("much later");
  });
});
