import { describe, expect, it } from "vitest";
import {
  isStudyInteractionKind,
  parseStudyInteraction,
  studyInteractionSummary,
  studyInteractionTranscript,
  type StudyInteraction,
  type StudyInteractionKind,
} from "./studyInteractionSchema";

type Expected = { kind: StudyInteractionKind; count?: number; pageCount?: number };

const question = (n: number) => ({ prompt: `What is item ${n}?`, answer: `Answer ${n}`, page: 3, source: `Source ${n}` });
const definition = (n: number) => ({ term: `Term ${n}`, definition: `Meaning ${n}`, page: 3, source: `Source ${n}` });
const node = (n: number) => ({ label: `Concept ${n}`, page: 3, snippet: `Source ${n}` });

function ok(raw: unknown, expected: Expected): StudyInteraction {
  const result = parseStudyInteraction(raw, expected);
  if (!result.ok) throw new Error(result.error);
  return result.interaction;
}

function bad(raw: unknown, expected: Expected, pattern: RegExp) {
  const result = parseStudyInteraction(raw, expected);
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error).toMatch(pattern);
}

describe("parseStudyInteraction", () => {
  it("extracts a JSON object from plain output, fences and surrounding prose", () => {
    const payload = { kind: "test", questions: [question(1), question(2)] };
    expect(ok(JSON.stringify(payload), { kind: "test" }).questions).toHaveLength(2);
    expect(ok(`Here:\n\`\`\`json\n${JSON.stringify(payload)}\n\`\`\`\nDone.`, { kind: "test" }).questions).toHaveLength(2);
    expect(ok(`Sure! ${JSON.stringify(payload)} Anything else?`, { kind: "test" }).questions).toHaveLength(2);
    bad("No JSON here", { kind: "test" }, /JSON object/);
  });

  it("validates each kind and assigns ids", () => {
    const test = ok({ kind: "test", questions: [question(1)] }, { kind: "test" });
    expect(test).toEqual({ kind: "test", title: "Quick test", empty: false,
      questions: [{ id: "question-1", ...question(1) }] });
    expect(ok({ kind: "fill", questions: [question(2)] }, { kind: "fill" }).questions?.[0].id).toBe("question-1");
    expect(ok({ kind: "definitions", definitions: [definition(1)] }, { kind: "definitions" }).definitions?.[0]).toEqual({ id: "term-1", ...definition(1) });
    const mindmap = ok({ kind: "mindmap", nodes: [{ label: "Root" }, node(1)] }, { kind: "mindmap" });
    expect(mindmap.nodes?.map(item => item.id)).toEqual(["root", "node-1"]);
    expect(mindmap.nodes?.[0].page).toBeUndefined();
    expect(ok({ kind: "puzzle", puzzle: { answer: "Ring Counter", scrambled: "Counter Ring", hint: "Counter type", page: 3, source: "Counters" } },
      { kind: "puzzle" }).puzzle?.answer).toBe("Ring Counter");
  });

  it("discards model ids, titles, activity and extra keys, and caps text", () => {
    const interaction = ok({
      kind: "test", title: "Model title", empty: true, activity: { responses: { x: "y" } },
      questions: [{ ...question(1), id: "model-id", extra: "ignored", answer: `Long ${"x".repeat(500)}`, source: `Long ${"y".repeat(900)}` }],
    }, { kind: "test" });
    expect(interaction.title).toBe("Quick test");
    expect(interaction.empty).toBe(false);
    expect(interaction.activity).toBeUndefined();
    expect(interaction.questions?.[0].id).toBe("question-1");
    expect("extra" in interaction.questions![0]).toBe(false);
    expect(interaction.questions?.[0].answer).toHaveLength(200);
    expect(interaction.questions?.[0].source).toHaveLength(400);
  });

  it("rejects wrong kinds, missing content and invalid pages", () => {
    bad({ kind: "fill", questions: [question(1)] }, { kind: "test" }, /Expected test, got fill/);
    bad({ kind: "other" }, { kind: "test" }, /study activity kind/);
    bad({ kind: "test", questions: [] }, { kind: "test" }, /No questions/);
    bad({ kind: "test", questions: [{ ...question(1), answer: " " }] }, { kind: "test" }, /no answer/);
    bad({ kind: "test", questions: [{ ...question(1), source: "" }] }, { kind: "test" }, /no source/);
    bad({ kind: "definitions", definitions: [{ ...definition(1), term: "" }] }, { kind: "definitions" }, /no term/);
    bad({ kind: "puzzle", puzzle: { answer: "Counter", scrambled: "Retnouc", hint: "h", source: "s", page: 9 } },
      { kind: "puzzle", pageCount: 3 }, /invalid page/);
    bad({ kind: "test", questions: [{ ...question(1), page: "3" }] }, { kind: "test" }, /page number/);
  });

  it("rejects repeated items and a non-permutation scramble", () => {
    bad({ kind: "test", questions: [question(1), { ...question(2), answer: "Answer 1" }] }, { kind: "test" }, /repeats an earlier answer/);
    bad({ kind: "definitions", definitions: [definition(1), { ...definition(2), term: "Term 1" }] }, { kind: "definitions" }, /repeats the term/);
    bad({ kind: "mindmap", nodes: [node(0), node(1), { ...node(2), label: "Concept 1" }] }, { kind: "mindmap" }, /repeats the concept/);
    bad({ kind: "puzzle", puzzle: { answer: "Ring Counter", scrambled: "Wrong Words", hint: "h", page: 3, source: "s" } },
      { kind: "puzzle" }, /permutation/);
  });

  it("clamps counts per kind", () => {
    const questions = Array.from({ length: 12 }, (_, index) => question(index + 1));
    expect(ok({ kind: "test", questions }, { kind: "test", count: 2 }).questions).toHaveLength(2);
    expect(ok({ kind: "fill", questions }, { kind: "fill" }).questions).toHaveLength(5);
    expect(ok({ kind: "test", questions }, { kind: "test", count: 50 }).questions).toHaveLength(10);
    const definitions = Array.from({ length: 12 }, (_, index) => definition(index + 1));
    expect(ok({ kind: "definitions", definitions }, { kind: "definitions" }).definitions).toHaveLength(8);
    const nodes = Array.from({ length: 13 }, (_, index) => node(index));
    expect(ok({ kind: "mindmap", nodes }, { kind: "mindmap" }).nodes).toHaveLength(11);
  });
});

describe("studyInteractionTranscript", () => {
  const test: StudyInteraction = {
    kind: "test", title: "Quick test", empty: false,
    questions: [{ ...question(1), id: "question-1" }, { ...question(2), id: "question-2" }],
    activity: { responses: { "question-1": "Shift Register" }, results: { "question-1": false } },
  };

  it("shows prompts, correct answers, user answers and check results deterministically", () => {
    const text = studyInteractionTranscript(test);
    expect(text).toMatch(/^\[Study activity: Quick test\]/);
    expect(text).toMatch(/1\. What is item 1\? \.\.\. \(p\. 3\)/);
    expect(text).toContain("Correct answer: Answer 1");
    expect(text).toContain("User answer: Shift Register — checked incorrect");
    expect(text).toContain("User answer: (not answered)");
    expect(studyInteractionTranscript(test)).toBe(text);
    expect(studyInteractionTranscript(test, 60)).toHaveLength(60);
    expect(studyInteractionTranscript(test, 60)).toContain("[truncated]");
  });

  it("shows revealed definitions, the selected concept and the puzzle result", () => {
    const definitions: StudyInteraction = {
      kind: "definitions", title: "Key definitions", empty: false,
      definitions: [{ ...definition(1), id: "term-1" }], activity: { viewed: ["term-1"] },
    };
    expect(studyInteractionTranscript(definitions)).toContain("Term 1: Meaning 1 (p. 3)");
    expect(studyInteractionTranscript({ ...definitions, activity: {} })).toContain("(none)");
    const mindmap: StudyInteraction = {
      kind: "mindmap", title: "Concept map", empty: false,
      nodes: [{ id: "root", label: "Root" }, { ...node(1), id: "node-1" }], activity: { selected: "node-1" },
    };
    expect(studyInteractionTranscript(mindmap)).toContain("Selected concept: Concept 1 (p. 3) — Source 1");
    const puzzle: StudyInteraction = {
      kind: "puzzle", title: "Word scramble", empty: false,
      puzzle: { answer: "Ring Counter", scrambled: "Counter Ring", hint: "Counter type", page: 3, source: "Counters" },
      activity: { responses: { puzzle: "Ring Counter" }, results: { puzzle: true } },
    };
    expect(studyInteractionTranscript(puzzle)).toContain("User answer: Ring Counter — checked correct");
    expect(studyInteractionSummary(puzzle)).toBe("Word scramble from this document.");
    expect(isStudyInteractionKind("test")).toBe(true);
    expect(isStudyInteractionKind("flashcard")).toBe(false);
  });
});
