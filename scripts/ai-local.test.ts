import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const ai = require("../electron/ai.cjs");

const request = (overrides: Record<string, unknown> = {}) => ({
  id: "answer-1",
  provider: "local",
  model: "qwen3:1.7b",
  baseUrl: "http://127.0.0.1:11434",
  document: { name: "notes.pdf", text: "[Page 1]\nHello.\n\n", truncated: false, recognized: false },
  messages: [{ role: "user", content: "What is this about?" }],
  ...overrides,
});

describe("local provider requests", () => {
  it("accepts a local request with a loopback endpoint", () => {
    expect(ai.validRequest(request())).toBe(true);
  });

  it("rejects a local request without a model", () => {
    expect(ai.validRequest(request({ model: "" }))).toBe(false);
  });

  it("rejects a local request without a loopback endpoint", () => {
    expect(ai.validRequest(request({ baseUrl: "https://example.com" }))).toBe(false);
  });
});
