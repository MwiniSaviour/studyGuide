import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const store = require("../electron/model-store.cjs");

const bytes = Buffer.from("fake gguf model bytes");
const model = {
  id: "tiny-test",
  name: "Tiny test",
  sizeBytes: bytes.length,
  sha256: createHash("sha256").update(bytes).digest("hex"),
  url: "https://huggingface.co/example/tiny.gguf",
};

const response = (body: Buffer, init = {}) => new Response(body, init);

describe("bundled model store", () => {
  it("reports missing, then downloads and verifies a model", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "studyguide-model-"));
    expect(await store.modelStatus(dir, model)).toMatchObject({ state: "missing" });
    const progress = [];
    const result = await store.downloadModel({
      dir, model,
      fetch: async () => response(bytes, { status: 200, headers: { "content-length": String(bytes.length) } }),
      onProgress: value => progress.push(value.at),
    });
    expect(result.ok).toBe(true);
    expect(readFileSync(result.path)).toEqual(bytes);
    expect(progress.at(-1)).toBe(bytes.length);
    expect(await store.modelStatus(dir, model)).toMatchObject({ state: "ready", bytes: bytes.length });
  });

  it("rejects a checksum mismatch and leaves no model behind", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "studyguide-model-"));
    const wrong = Buffer.alloc(bytes.length, 7);
    await expect(store.downloadModel({
      dir, model,
      fetch: async () => response(wrong, { status: 200, headers: { "content-length": String(wrong.length) } }),
    })).rejects.toThrow(/checksum/i);
    expect(existsSync(store.modelPath(dir, model))).toBe(false);
    expect(existsSync(store.modelPath(dir, model) + ".part")).toBe(false);
  });

  it("refuses a download that does not fit on disk", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "studyguide-model-"));
    await expect(store.downloadModel({
      dir, model,
      availableBytes: 100,
      fetch: async () => response(bytes, { status: 200 }),
    })).rejects.toThrow(/disk space/i);
  });

  it("removes downloaded and partial files", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "studyguide-model-"));
    await store.downloadModel({
      dir, model,
      fetch: async () => response(bytes, { status: 200 }),
    });
    await store.removeModel(dir, model);
    expect(existsSync(store.modelPath(dir, model))).toBe(false);
  });
});