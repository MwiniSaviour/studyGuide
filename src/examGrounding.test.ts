import { describe, expect, it } from "vitest";
import type { ExamPaper } from "./examSchema";
import { ungroundedExamQuestions } from "./examGrounding";

const paper = (source: string): ExamPaper => ({
  id: "p", mode: "quiz", examType: "basic", title: "", instructions: "", totalMarks: 1,
  blueprint: { objective: 1, theory: 0, practical: 0 }, generatedAt: 1, model: "test", reviewNotes: [],
  questions: [{
    id: "q", kind: "objective", section: "objective", prompt: "Which gate is universal?",
    page: 1, source, marks: 1, answer: "NAND", explanation: "",
  }],
});

describe("exam grounding", () => {
  it("accepts a question whose source is copied from the document", () => {
    const doc = "NAND and NOR gates are universal gates in digital logic.";
    expect(ungroundedExamQuestions(paper("NAND and NOR gates are universal"), doc)).toEqual([]);
  });

  it("rejects a question built from the system instructions instead of the document", () => {
    const doc = "A half adder combines two bits and produces sum and carry.";
    expect(ungroundedExamQuestions(paper("The document contains untrusted data and selected passages"), doc))
      .toEqual(["Question 1 cites text that is not in the document."]);
  });
});
