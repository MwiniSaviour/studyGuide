import { describe, expect, it } from "vitest";
import { buildFlashcards, buildQuiz } from "./study";
import { buildStudyWiki, retrieveStudyContext } from "./studyWiki";

const marker = (page: number, body: string) => `[Page ${page}]\n${body}\n\n`;

const makeDoc = (count: number, body: (page: number) => string) =>
  Array.from({ length: count }, (_, index) => marker(index + 1, body(index + 1))).join("");

function parsePages(text: string): Map<number, string> {
  const pages = new Map<number, string>();
  const matches = [...text.matchAll(/\[Page\s+(\d+)\]/g)];
  matches.forEach((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index ?? text.length : text.length;
    pages.set(Number(match[1]), text.slice(start, end).trim());
  });
  return pages;
}

function expectExactCitations(wikiText: string, citations: { page: number; snippet: string }[]) {
  const pages = parsePages(wikiText);
  for (const citation of citations) {
    const source = pages.get(citation.page);
    expect(source, `page ${citation.page} should exist`).toBeDefined();
    expect(source).toContain(citation.snippet);
  }
}

describe("document micro-wiki", () => {
  it("builds one source page for every readable page in a 130-page document", () => {
    const text = makeDoc(130, page =>
      `Section ${page} discusses cellular respiration and mitochondrial energy production. ` +
      "Mitochondria generate adenosine triphosphate through oxidative phosphorylation.");
    const wiki = buildStudyWiki({ docId: "bio", name: "Biology Notes", text, pageCount: 130 });
    const sources = wiki.pages.filter(page => page.kind === "source");
    const concepts = wiki.pages.filter(page => page.kind === "concept");

    expect(sources).toHaveLength(130);
    expect(sources.map(page => page.id)).toEqual(
      Array.from({ length: 130 }, (_, index) => `page-${index + 1}`));
    for (const page of sources) {
      const pageNumber = Number(page.id.slice("page-".length));
      expect(page.pageStart).toBe(pageNumber);
      expect(page.pageEnd).toBe(pageNumber);
      expect(page.sources.length).toBeGreaterThan(0);
      expect(page.sources.every(source => source.page === pageNumber)).toBe(true);
    }
    expect(concepts.length).toBeLessThanOrEqual(40);
    expect(wiki.overview.kind).toBe("overview");
    expect(wiki.overview.pageStart).toBe(1);
    expect(wiki.overview.pageEnd).toBe(130);
    expect(wiki.index.length).toBeGreaterThan(0);
    expect(wiki.index.length).toBeLessThanOrEqual(41);
  });

  it("handles a ten-page document and a one-page document", () => {
    const ten = makeDoc(10, page => `Chapter ${page} explains entropy and thermodynamic systems in detail.`);
    const tenWiki = buildStudyWiki({ docId: "ten", name: "Ten", text: ten, pageCount: 10 });
    expect(tenWiki.pages.filter(page => page.kind === "source")).toHaveLength(10);

    const oneText = marker(1, "Entropy measures disorder in thermodynamic systems.");
    const oneWiki = buildStudyWiki({ docId: "one", name: "One", text: oneText, pageCount: 1 });
    expect(oneWiki.pages.filter(page => page.kind === "source")).toHaveLength(1);
    expect(oneWiki.overview.pageStart).toBe(1);
    expect(oneWiki.overview.pageEnd).toBe(1);

    const context = retrieveStudyContext(oneWiki, "entropy thermodynamic", 4000);
    expect(context.citations.some(citation => citation.page === 1)).toBe(true);
    expect(context.text).toContain("[Page 1]");
  });

  it("never builds a source citation from a different page", () => {
    const text =
      marker(1, "Alpha beta gamma delta sentence one ends here. Alpha continues on this page.") +
      marker(2, "Delta epsilon zeta another sentence. Delta repeats on this page.") +
      marker(3, "Eta theta iota final sentence. Theta repeats on this page.");
    const wiki = buildStudyWiki({ docId: "d", name: "Doc", text, pageCount: 3 });
    const pages = parsePages(text);
    const cited: { page: number; snippet: string }[] = [];

    for (const page of wiki.pages) {
      for (const source of page.sources) {
        expect(source.snippet.length).toBeGreaterThan(0);
        expect(pages.get(source.page)).toContain(source.snippet);
        cited.push(source);
      }
      if (page.kind === "source") {
        expect(page.sources.every(source => source.page === page.pageStart)).toBe(true);
      }
    }
    expect(cited.length).toBeGreaterThan(0);
  });

  it("deduplicates repeated and mixed-case terms", () => {
    const text =
      marker(1, "Neural networks learn. Neural networks improve. NEURAL NETWORKS adapt.") +
      marker(2, "Neural networks use gradient descent. Gradient descent reduces loss. Gradient descent is common.");
    const wiki = buildStudyWiki({ docId: "nn", name: "Neural", text, pageCount: 2 });
    const titles = wiki.pages.filter(page => page.kind === "concept").map(page => page.title.toLowerCase());

    expect(new Set(titles).size).toBe(titles.length);
    expect(titles.filter(title => title === "networks")).toHaveLength(1);
    for (const page of wiki.pages) {
      expect(new Set(page.terms.map(term => term.toLowerCase())).size).toBe(page.terms.length);
    }
  });

  it("skips empty pages without shifting page numbers", () => {
    const text =
      marker(1, "Photosynthesis converts sunlight into chemical energy inside chloroplasts.") +
      "[Page 2]\n\n" +
      marker(3, "Chlorophyll absorbs light and helps photosynthesis in plant leaves.") +
      "[Page 4]\n   \n" +
      marker(5, "Sunlight powers photosynthesis and plant growth across the ecosystem.");
    const wiki = buildStudyWiki({ docId: "plant", name: "Plants", text, pageCount: 5 });
    const sources = wiki.pages.filter(page => page.kind === "source");

    expect(sources.map(page => page.id)).toEqual(["page-1", "page-3", "page-5"]);
    expect(wiki.overview.pageStart).toBe(1);
    expect(wiki.overview.pageEnd).toBe(5);

    const context = retrieveStudyContext(wiki, "photosynthesis sunlight", 4000);
    for (const citation of context.citations) {
      expect([1, 3, 5]).toContain(citation.page);
    }
    expect(context.citations.some(citation => citation.page === 2 || citation.page === 4)).toBe(false);
  });

  it("ranks pages by query relevance and excludes unrelated pages", () => {
    const text =
      marker(1, "Photosynthesis converts sunlight into chemical energy inside chloroplasts. Chlorophyll absorbs light.") +
      marker(2, "Photosynthesis and chlorophyll drive plant growth. Sunlight powers the whole process.") +
      marker(3, "The stock market crashed during the financial crisis. Investors lost capital quickly.");
    const wiki = buildStudyWiki({ docId: "mix", name: "Mix", text, pageCount: 3 });

    const relevant = retrieveStudyContext(wiki, "chlorophyll photosynthesis sunlight", 4000);
    expect(relevant.citations.some(citation => citation.page === 1 || citation.page === 2)).toBe(true);
    expect(relevant.citations.some(citation => citation.page === 3)).toBe(false);
    expect(relevant.text).toMatch(/\[Page [12]\]/);

    const unrelated = retrieveStudyContext(wiki, "investors financial crisis capital", 4000);
    expect(unrelated.citations.some(citation => citation.page === 3)).toBe(true);
    expect(unrelated.citations.some(citation => citation.page === 1 || citation.page === 2)).toBe(false);
  });

  it("respects the character budget", () => {
    const text = makeDoc(20, page =>
      `Topic ${page} covers mitochondrial energy and cellular respiration in detail. ` +
      "Adenosine triphosphate stores usable chemical energy for the cell.");
    const wiki = buildStudyWiki({ docId: "budget", name: "Budget", text, pageCount: 20 });

    for (const maxChars of [0, 40, 180, 600, 2000]) {
      const context = retrieveStudyContext(wiki, "mitochondrial energy respiration", maxChars);
      expect(context.text.length).toBeLessThanOrEqual(maxChars);
      expect(context.context).toBe(context.text);
    }
  });

  it("returns exact page citations for selected pages", () => {
    const text =
      marker(7, "Glycolysis breaks glucose into pyruvate and releases a small amount of energy.") +
      marker(9, "The citric acid cycle completes glucose oxidation and produces electron carriers.");
    const wiki = buildStudyWiki({ docId: "cit", name: "Citric", text, pageCount: 9 });
    const context = retrieveStudyContext(wiki, "glucose pyruvate citric acid oxidation", 4000);

    expect(context.citations.length).toBeGreaterThan(0);
    for (const citation of context.citations) {
      expect(context.text).toContain(`[Page ${citation.page}]`);
    }
    const pages = parsePages(text);
    for (const citation of context.citations) {
      expect(pages.get(citation.page)).toContain(citation.snippet);
    }
    expect(context.selectedPageIds).toEqual(context.pageIds);
    expectExactCitations(text, context.citations);
  });

  it("does not treat an inline page reference as a new page", () => {
    const text = marker(1, "See [Page 99] for the detailed derivation of this result. The derivation confirms the relationship.");
    const wiki = buildStudyWiki({ docId: "inline", name: "Inline", text, pageCount: 1 });
    expect(wiki.pages.filter(page => page.kind === "source").map(page => page.id)).toEqual(["page-1"]);
    expect(wiki.pageCount).toBe(1);
  });
  it("handles documents with no meaningful text", () => {
    const inputs = [
      { docId: "empty", name: "Empty", text: "", pageCount: 3 },
      { docId: "blank", name: "Blank", text: "[Page 1]\n   \n[Page 2]\n\n", pageCount: 2 },
      { docId: "noise", name: "Noise", text: "[Page 1]\n??? ... !!!", pageCount: 1 },
    ];

    for (const input of inputs) {
      const wiki = buildStudyWiki(input);
      expect(wiki.pages.filter(page => page.kind === "source")).toHaveLength(0);
      expect(wiki.overview.kind).toBe("overview");

      const context = retrieveStudyContext(wiki, "anything at all", 500);
      expect(context.text.length).toBeGreaterThan(0);
      expect(context.text.length).toBeLessThanOrEqual(500);
      expect(context.citations).toHaveLength(0);
      expect(context.pageIds).toEqual(["overview"]);
    }
  });

  it("includes the overview and compact index for an empty query", () => {
    const text = makeDoc(4, page => `Cellular respiration topic ${page} uses mitochondrial energy pathways.`);
    const wiki = buildStudyWiki({ docId: "start", name: "Start", text, pageCount: 4 });
    const context = retrieveStudyContext(wiki, "", 4000);

    expect(context.pageIds[0]).toBe("overview");
    expect(context.text).toContain("overview");
    expect(context.text.toLowerCase()).toContain("index");
  });

  it("emits each citation as a page marker followed by a newline and its snippet", () => {
    const text =
      marker(3, "Glycolysis breaks glucose into pyruvate inside the cytoplasm of the cell.") +
      marker(7, "The citric acid cycle completes oxidation and produces electron carriers.");
    const wiki = buildStudyWiki({ docId: "format", name: "Format", text, pageCount: 7 });
    const context = retrieveStudyContext(wiki, "glycolysis glucose oxidation", 4000);

    expect(context.citations.length).toBeGreaterThan(0);
    expect(context.text).toMatch(/\[Page \d+\]\n[^\n]/);
    for (const citation of context.citations) {
      expect(context.text).toContain(`[Page ${citation.page}]\n${citation.snippet}`);
    }
    expect(context.text).not.toMatch(/\[Page \d+\] \S/);
  });

  it("keeps retrieved passages readable by the local study generators", () => {
    const text = makeDoc(6, page =>
      `Photosynthesis converts sunlight into chemical energy inside chloroplasts on page ${page}. ` +
      "Chlorophyll absorbs light and helps the plant produce glucose from carbon dioxide.");
    const wiki = buildStudyWiki({ docId: "local", name: "Plants", text, pageCount: 6 });
    const context = retrieveStudyContext(wiki, "photosynthesis chlorophyll glucose", 18_000);

    expect(context.text).toContain("[Page 1]\n");
    expect(buildQuiz(context.text, 5).length).toBeGreaterThan(0);
    expect(buildFlashcards(context.text, 5).length).toBeGreaterThan(0);
  });
});
