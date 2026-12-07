import { beforeEach, describe, expect, it } from "vitest";
import {
  WIKI_QUESTION_CHARS,
  buildStudyInteraction,
  clearDocumentWikiCache,
  getDocumentWiki,
  isCorrectAnswer,
  retrieveDocumentContext,
  scrambleWord,
} from "./assistantContext";
import { buildStudyWiki } from "./studyWiki";

const text = [
  "[Page 1]\nPhotosynthesis converts sunlight into chemical energy inside chloroplasts. Chlorophyll absorbs light energy and helps plants produce glucose.",
  "[Page 2]\nMitochondria generate adenosine triphosphate through cellular respiration. Glucose oxidation releases energy for the cell.",
  "[Page 3]\nChlorophyll and chloroplasts capture sunlight for photosynthesis. Cellular respiration uses glucose to make ATP.",
].join("\n\n") + "\n\n";

const input = { docId: "bio", name: "Biology Notes", text, pageCount: 3 };

beforeEach(() => clearDocumentWikiCache());

describe("cached document wiki", () => {
  it("reuses one wiki for the same document text", () => {
    const first = getDocumentWiki(input);
    expect(getDocumentWiki({ ...input })).toBe(first);
    expect(getDocumentWiki({ ...input, text: `${text}Extra sentence.` })).not.toBe(first);
  });

  it("keeps at most four document versions, evicting the least recently used", () => {
    const first = getDocumentWiki(input);
    const secondInput = { ...input, docId: "two", text: `${text} A.` };
    const second = getDocumentWiki(secondInput);
    getDocumentWiki({ ...input, docId: "three", text: `${text} B.` });
    getDocumentWiki({ ...input, docId: "four", text: `${text} C.` });
    expect(getDocumentWiki(input)).toBe(first);

    getDocumentWiki({ ...input, docId: "five", text: `${text} D.` });
    expect(getDocumentWiki(secondInput)).not.toBe(second);
    expect(getDocumentWiki(input)).toBe(first);
  });

  it("retrieves about a question's worth of text with newline page citations", () => {
    const context = retrieveDocumentContext(input, "chlorophyll photosynthesis glucose", WIKI_QUESTION_CHARS);
    expect(context.charCount).toBeLessThanOrEqual(WIKI_QUESTION_CHARS);
    expect(context.text).toMatch(/\[Page \d+\]\n[^\n]/);
    expect(context.citations.length).toBeGreaterThan(0);
    for (const citation of context.citations) {
      expect(context.text).toContain(`[Page ${citation.page}]\n${citation.snippet}`);
    }
  });
});

describe("local study interactions", () => {
  it("builds fill-in-the-blank questions with typed answers and page citations", () => {
    const interaction = buildStudyInteraction(getDocumentWiki(input), "test", "Start a 3-question test");
    expect(interaction.empty).toBe(false);
    expect(interaction.questions).toHaveLength(3);
    for (const question of interaction.questions ?? []) {
      expect(question.prompt).toContain("_____");
      expect(question.answer.length).toBeGreaterThan(2);
      expect(question.page).toBeGreaterThan(0);
      expect(question.source.toLowerCase()).toContain(question.answer.toLowerCase());
    }
    expect(new Set((interaction.questions ?? []).map(question => question.answer)).size).toBe(3);
  });

  it("reuses the same question UI for an explicit fill-in-the-blank request", () => {
    const fill = buildStudyInteraction(getDocumentWiki(input), "fill", "Fill in the blank twice");
    expect(fill.kind).toBe("fill");
    expect(fill.questions?.length).toBeGreaterThan(0);
  });

  it("builds reveal cards for key definitions", () => {
    const interaction = buildStudyInteraction(getDocumentWiki(input), "definitions", "Define the key terms");
    expect(interaction.definitions?.length).toBeGreaterThan(0);
    for (const item of interaction.definitions ?? []) {
      expect(item.term).toBeTruthy();
      expect(item.definition.length).toBeGreaterThan(20);
      expect(item.page).toBeGreaterThan(0);
    }
  });

  it("builds an accessible concept map whose nodes carry source snippets", () => {
    const interaction = buildStudyInteraction(getDocumentWiki(input), "mindmap", "Make a concept map");
    expect(interaction.nodes?.[0].label).toBe("Biology Notes");
    const concepts = (interaction.nodes ?? []).slice(1);
    expect(concepts.length).toBeGreaterThan(1);
    for (const node of concepts) {
      expect(node.snippet?.length).toBeGreaterThan(20);
      expect(node.page).toBeGreaterThan(0);
    }
  });

  it("builds a scrambled word whose answer is a real concept", () => {
    const interaction = buildStudyInteraction(getDocumentWiki(input), "puzzle", "Give me a word puzzle");
    expect(interaction.puzzle?.answer.length).toBeGreaterThanOrEqual(4);
    expect(scrambleWord(interaction.puzzle!.answer)).toBe(interaction.puzzle!.scrambled);
    expect(interaction.puzzle!.scrambled.toLowerCase()).not.toBe(interaction.puzzle!.answer.toLowerCase());
    expect(interaction.puzzle!.source.toLowerCase()).toContain(interaction.puzzle!.answer.toLowerCase());
  });

  it("checks typed answers without punishing case, articles or punctuation", () => {
    expect(isCorrectAnswer("Photosynthesis", "photosynthesis")).toBe(true);
    expect(isCorrectAnswer("the photosynthesis!", "Photosynthesis")).toBe(true);
    expect(isCorrectAnswer("mitochondria", "photosynthesis")).toBe(false);
    expect(isCorrectAnswer("  ", "photosynthesis")).toBe(false);
  });

  it("offers a clear empty state when no usable text exists", () => {
    const wiki = buildStudyWiki({ docId: "blank", name: "Blank", text: "", pageCount: 2 });
    for (const intent of ["test", "fill", "definitions", "mindmap", "puzzle"] as const) {
      const interaction = buildStudyInteraction(wiki, intent, "Quiz me");
      expect(interaction.empty).toBe(true);
      expect(interaction.message).toMatch(/readable text/i);
    }
  });
});
