// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InteractiveStudyCard } from "./InteractiveStudyCard";
import type { StudyActivityState, StudyInteraction } from "./studyInteractionSchema";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLElement;
let onActivityChange: ReturnType<typeof vi.fn<(patch: Partial<StudyActivityState>) => void>>;
let onGoToPage: ReturnType<typeof vi.fn<(page: number) => void>>;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  onActivityChange = vi.fn<(patch: Partial<StudyActivityState>) => void>();
  onGoToPage = vi.fn<(page: number) => void>();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mount = async (interaction: StudyInteraction) => {
  await act(async () => {
    root.render(createElement(InteractiveStudyCard, { interaction, onGoToPage, onActivityChange }));
  });
};
const inputFor = (label: string) => {
  const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!input) throw new Error(`No input labelled ${label}`);
  return input;
};
const typeInto = async (label: string, value: string) => {
  const input = inputFor(label);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const click = async (selector: string) => {
  const button = container.querySelector<HTMLButtonElement>(selector);
  if (!button) throw new Error(`No button matching ${selector}`);
  await act(async () => { button.click(); });
};

const testInteraction: StudyInteraction = {
  kind: "test", title: "Quick test", empty: false,
  questions: [
    { id: "question-1", prompt: "The _____ converts sunlight into energy.", answer: "chloroplast", page: 3, source: "The chloroplast converts sunlight into energy." },
    { id: "question-2", prompt: "Cellular _____ releases energy.", answer: "respiration", page: 4, source: "Cellular respiration releases energy." },
  ],
};

describe("InteractiveStudyCard activity state", () => {
  it("reports typed answers and check results without a model call", async () => {
    await mount(testInteraction);
    await typeInto("Answer for question 1", "chloroplast");
    expect(onActivityChange).toHaveBeenLastCalledWith({ responses: { "question-1": "chloroplast" } });
    await click(".study-card-question:first-child .btn");
    expect(onActivityChange).toHaveBeenLastCalledWith({ results: { "question-1": true } });
    expect(container.textContent).toContain("Correct!");
    expect(inputFor("Answer for question 1").value).toBe("chloroplast");
    await click(".study-card-question:first-child .study-card-page");
    expect(onGoToPage).toHaveBeenCalledWith(3);
  });

  it("keeps earlier answers and reports a wrong result for another question", async () => {
    await mount(testInteraction);
    await typeInto("Answer for question 1", "chloroplast");
    await typeInto("Answer for question 2", "photosynthesis");
    expect(onActivityChange).toHaveBeenLastCalledWith({
      responses: { "question-1": "chloroplast", "question-2": "photosynthesis" },
    });
    await click(".study-card-question:last-child .btn");
    expect(onActivityChange).toHaveBeenLastCalledWith({
      results: { "question-2": false },
    });
    expect(container.textContent).toContain("Not quite. The answer is “respiration”.");
  });

  it("restores answers, results and revealed definitions from saved activity", async () => {
    await mount({
      kind: "definitions", title: "Key definitions", empty: false,
      definitions: [{ id: "term-1", term: "Chlorophyll", definition: "A green pigment.", page: 2, source: "Chlorophyll is a green pigment." }],
      activity: { responses: { "question-1": "chloroplast" }, results: { "question-1": true }, viewed: ["term-1"] },
    });
    expect(container.textContent).toContain("A green pigment.");
    expect(container.querySelector(".study-card-reveal")!.getAttribute("aria-expanded")).toBe("true");
  });

  it("reports which definition ids are revealed and hides them again", async () => {
    await mount({
      kind: "definitions", title: "Key definitions", empty: false,
      definitions: [
        { id: "term-1", term: "Chlorophyll", definition: "A green pigment.", page: 2, source: "Chlorophyll is a green pigment." },
        { id: "term-2", term: "ATP", definition: "An energy carrier.", page: 3, source: "ATP is an energy carrier." },
      ],
    });
    await click(".study-card-definitions li:first-child .study-card-reveal");
    expect(onActivityChange).toHaveBeenLastCalledWith({ viewed: ["term-1"] });
    await click(".study-card-definitions li:last-child .study-card-reveal");
    expect(onActivityChange).toHaveBeenLastCalledWith({ viewed: ["term-1", "term-2"] });
    await click(".study-card-definitions li:first-child .study-card-reveal");
    expect(onActivityChange).toHaveBeenLastCalledWith({ viewed: ["term-2"] });
  });

  it("reports the selected concept label and keeps its citation", async () => {
    await mount({
      kind: "mindmap", title: "Concept map", empty: false,
      nodes: [
        { id: "root", label: "Photosynthesis", page: 1, snippet: "Plants make glucose." },
        { id: "node-1", label: "Chlorophyll", page: 2, snippet: "Chlorophyll absorbs light." },
      ],
    });
    await click('button[aria-label="Concept: Chlorophyll"]');
    expect(onActivityChange).toHaveBeenLastCalledWith({ selected: "Chlorophyll" });
    expect(container.querySelector(".study-card-map-detail")!.textContent).toContain("Chlorophyll absorbs light.");
    await click(".study-card-map-detail .study-card-page");
    expect(onGoToPage).toHaveBeenCalledWith(2);
  });

  it("reports the puzzle answer and its check result", async () => {
    await mount({
      kind: "puzzle", title: "Word scramble", empty: false,
      puzzle: { answer: "chloroplast", scrambled: "rolopaclsothc", hint: "Starts with c", page: 3, source: "The chloroplast converts sunlight." },
    });
    await typeInto("Unscramble the word", "chloroplast");
    expect(onActivityChange).toHaveBeenLastCalledWith({ responses: { puzzle: "chloroplast" } });
    await click(".study-card-puzzle .btn");
    expect(onActivityChange).toHaveBeenLastCalledWith({
      responses: { puzzle: "chloroplast" },
      results: { puzzle: true },
    });
    expect(container.textContent).toContain("Correct!");
    await click(".study-card-puzzle .study-card-page");
    expect(onGoToPage).toHaveBeenCalledWith(3);
  });
});
