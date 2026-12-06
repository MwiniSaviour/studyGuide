import { describe, expect, it } from "vitest";
import {
  buildSectionSummary,
  buildSummarySections,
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
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every(line => line.page >= 1 && line.page <= 10)).toBe(true);
    expect(lines.some(line => /bank reserves/i.test(line.text))).toBe(false);
  });

  it("keeps selected sentences in reading order", () => {
    const text = [
      "[Page 1]",
      "Cells store genetic information in DNA inside the nucleus.",
      "[Page 2]",
      "Proteins are assembled from amino acids by ribosomes.",
      "[Page 3]",
      "Enzymes speed up reactions without being consumed.",
    ].join("\n");
    const lines = buildSectionSummary(text, 1, 10);
    const pages = lines.map(line => line.page);
    expect(pages).toEqual([...pages].sort((a, b) => a - b));
  });

  it("keeps a related thread instead of combining unrelated topics", () => {
    const text = [
      "[Page 1]",
      "Photosynthesis converts sunlight into chemical energy inside chloroplasts.",
      "Chlorophyll absorbs light so the plant can make glucose for growth.",
      "The light reactions release oxygen as a byproduct of splitting water.",
      "The Calvin cycle uses carbon dioxide to assemble sugar molecules.",
      "[Page 2]",
      "Stomata let carbon dioxide enter the leaf and oxygen leave it.",
      "Thylakoid membranes hold the pigments that capture light energy.",
      "The plant stores glucose as starch for later use.",
      "[Page 3]",
      "Banks hold deposits and lend a portion of that money to borrowers.",
      "A bank run happens when many depositors withdraw funds at once.",
    ].join("\n");
    const lines = buildSectionSummary(text, 1, 10, 4);
    const plantLines = lines.filter(line => /photosynthesis|chlorophyll|glucose|carbon dioxide|light|leaf|plant|starch/i.test(line.text));
    expect(plantLines.length).toBeGreaterThanOrEqual(3);
  });

  it("builds one section per page window including the final short window", () => {
    const text = "[Page 12]\nGradient descent changes parameters to reduce the loss.";
    const sections = buildSummarySections(text, 25);
    expect(sections.map(section => [section.startPage, section.endPage]))
      .toEqual([[1, 10], [11, 20], [21, 25]]);
    expect(sections[1].lines.some(line => line.page === 12)).toBe(true);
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
