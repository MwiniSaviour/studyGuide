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

describe("vision requests", () => {
  const vision = (overrides: Record<string, unknown> = {}) => ({
    baseUrl: "http://127.0.0.1:8080", model: "SmolVLM2-500M", bytes: 800_000_000,
    image: "data:image/jpeg;base64,QUJD", question: "Describe this page", ...overrides,
  });

  it("accepts an image request to a loopback endpoint", () => {
    expect(ai.validVisionRequest(vision())).toBe(true);
  });

  it("rejects an image request to a remote endpoint", () => {
    expect(ai.validVisionRequest(vision({ baseUrl: "https://example.com" }))).toBe(false);
  });

  it("rejects a request without an image", () => {
    expect(ai.validVisionRequest(vision({ image: "" }))).toBe(false);
  });
});
