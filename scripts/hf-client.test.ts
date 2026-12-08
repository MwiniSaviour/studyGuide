import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { createHfClient, validModelId, isOllamaLibraryId } = require("../electron/hf.cjs");

function client(json: unknown, details: Record<string, unknown> = {}) {
  const fetch = vi.fn(async (url: string, _options?: unknown) => {
    expect(url).toContain("huggingface.co/api/models");
    if (url.includes("?") && !url.includes("/api/models/")) return new Response(JSON.stringify(json));
    const id = decodeURIComponent(url.split("/api/models/")[1] || "");
    return new Response(JSON.stringify(details[id] ?? {}));
  });
  return { fetch, hf: createHfClient({ fetch }) };
}

describe("Hugging Face model scan", () => {
  it("returns only small local-runtime models with usable ids", async () => {
    const { fetch, hf } = client([
      { id: "org/tiny-q4", downloads: 1200, tags: ["gguf"] },
      { id: "org/huge", downloads: 9000, tags: ["gguf"] },
      { id: "org/safetensors-only", downloads: 30, tags: ["safetensors"] },
    ], {
      "org/tiny-q4": { gguf: { totalFileSize: 800_000_000 } },
      "org/huge": { gguf: { totalFileSize: 40_000_000_000 } },
    });
    const models = await hf.scan("small chat", 2_000_000_000);
    expect(models.map(model => model.id)).toEqual(["org/tiny-q4"]);
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("search=small+chat"), { cache: "no-store" });
  });

  it("scans live and classifies raw Hugging Face repositories as catalog-only", async () => {
    const { fetch, hf } = client([
      { id: "org/tiny-q4", downloads: 1200, tags: ["gguf"] },
    ], { "org/tiny-q4": { gguf: { totalFileSize: 800_000_000 } } });
    const models = await hf.scan("small chat", 2_000_000_000);
    expect(models[0]).toMatchObject({ id: "org/tiny-q4", ollamaCompatible: false });
    expect(fetch.mock.calls.length).toBeGreaterThan(0);
    for (const call of fetch.mock.calls) expect(call[1]).toEqual({ cache: "no-store" });
  });

  it("classifies plain Ollama library ids as pullable", async () => {
    const { hf } = client([
      { id: "tinyllama", downloads: 1200, tags: ["gguf"] },
    ], { tinyllama: { gguf: { totalFileSize: 800_000_000 } } });
    const models = await hf.scan("tiny", 2_000_000_000);
    expect(models[0]).toMatchObject({ id: "tinyllama", ollamaCompatible: true });
  });

  it("rejects a non-Hugging Face fetch target", async () => {
    const { hf } = client([]);
    await expect(hf.scanFromUrl("https://example.com/api/models")).rejects.toThrow(/hugging face/i);
  });

  it("accepts only plain model ids for the pull command", () => {
    expect(validModelId("org/model:q4")).toBe(true);
    expect(validModelId("org/model;rm -rf")).toBe(false);
    expect(validModelId("")).toBe(false);
  });

  it("refuses raw Hugging Face repository ids for Ollama pulls", () => {
    expect(isOllamaLibraryId("qwen3:1.7b")).toBe(true);
    expect(isOllamaLibraryId("org/model:q4")).toBe(false);
    expect(isOllamaLibraryId("org/model")).toBe(false);
    expect(isOllamaLibraryId("bad;id")).toBe(false);
  });
});
