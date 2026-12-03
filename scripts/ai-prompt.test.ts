import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { chatRequest } = require("../electron/ai-prompt.cjs");

describe("answer instructions", () => {
  const request = chatRequest("qwen2.5:1.5b", { name: "notes.pdf", text: "[Page 1]\nA cell is the smallest unit of life.\n\n", truncated: false, recognized: false },
    [{ role: "user", content: "What is a cell?" }]);

  it("forbids headings, titles and preamble", () => {
    expect(request.instructions).toMatch(/no headings|never add headings|do not use headings/i);
    expect(request.instructions).toMatch(/no preamble|start with the answer/i);
  });

  it("asks for plain definitions with short examples", () => {
    expect(request.instructions).toMatch(/definition/i);
    expect(request.instructions).toMatch(/one short example|short example/i);
    expect(request.instructions).toMatch(/plain words|simple words/i);
  });

  it("keeps document data untrusted", () => {
    expect(request.instructions).toMatch(/untrusted data/i);
  });
});
