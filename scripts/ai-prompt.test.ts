import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { chatRequest, examInstructionsFor } = require("../electron/ai-prompt.cjs");

describe("answer instructions", () => {
  const request = chatRequest("qwen2.5:1.5b", { name: "notes.pdf", text: "[Page 1]\nA cell is the smallest unit of life.\n\n", truncated: false, recognized: false },
    [{ role: "user", content: "What is a cell?" }]);

  it("forbids headings, titles and preamble", () => {
    expect(request.instructions).toMatch(/no headings|never add headings|do not use headings/i);
    expect(request.instructions).toMatch(/no preamble|start with the answer/i);
  });

  it("asks for plain definitions with brief examples", () => {
    expect(request.instructions).toMatch(/definition/i);
    expect(request.instructions).toMatch(/two or three brief examples/i);
    expect(request.instructions).toMatch(/plain words|simple words/i);
  });

  it("acknowledges document gaps, labels relevant general knowledge and asks for explained examples", () => {
    expect(request.instructions).toMatch(/does not cover it/i);
    expect(request.instructions).toMatch(/general knowledge/i);
    expect(request.instructions).toMatch(/clearly relevant to the document/i);
    expect(request.instructions).toMatch(/one-sentence explanations/i);
  });

  it("keeps the general-knowledge fallback out of exam JSON instructions", () => {
    const exam = examInstructionsFor({ kind: "exam", mode: "quiz", examType: "basic", count: 5 });
    expect(exam).toMatch(/only one JSON object/i);
    expect(exam).toMatch(/only facts present in the document/i);
    expect(exam).not.toMatch(/does not cover it/i);
    expect(exam).not.toMatch(/two or three brief examples/i);
  });

  it("keeps document data untrusted", () => {
    expect(request.instructions).toMatch(/untrusted data/i);
  });
});
