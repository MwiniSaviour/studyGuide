import { describe, expect, it } from "vitest";
import { buildFallbackPaper } from "./examFallback";
import { ungroundedExamQuestions } from "./examGrounding";

const text = [
  "[Page 1]",
  "A NAND gate is a universal gate because every other logic gate can be built from NAND gates.",
  "A half adder adds two binary bits and produces a sum bit and a carry bit.",
  "A multiplexer selects one of several input signals and forwards it to a single output line.",
  "Boolean algebra uses binary variables and logical operations to describe digital circuits.",
  "A flip-flop stores one bit of state and changes it on a clock edge.",
].join("\n");

describe("fallback exam papers", () => {
  it("builds a grounded quiz from the document", () => {
    const paper = buildFallbackPaper({ mode: "quiz", examType: "basic", count: 3 }, text);
    expect(paper.mode).toBe("quiz");
    expect(paper.questions).toHaveLength(3);
    expect(ungroundedExamQuestions(paper, text)).toEqual([]);
    expect(paper.questions.every(question => question.kind === "mcq")).toBe(true);
  });

  it("builds a grounded standard paper with an objective and a theory item", () => {
    const paper = buildFallbackPaper({ mode: "exam", examType: "standard", count: 2 }, text);
    expect(paper.blueprint.objective).toBe(1);
    expect(paper.blueprint.theory).toBe(1);
    expect(paper.questions.some(question => question.kind === "theory")).toBe(true);
    expect(ungroundedExamQuestions(paper, text)).toEqual([]);
  });
});
