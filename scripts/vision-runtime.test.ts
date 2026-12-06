import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const local = require("../electron/local-runtime.cjs");

function imageResponse() {
  return new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"A chart of tidal heights."},"finish_reason":"stop"}]}\n\n'));
      controller.close();
    },
  }));
}

function runtime(fetch, availableBytes = 8 * 1024 ** 3) {
  return local.createLocalRuntime({ fetch, availableBytes, endpoints: [{ kind: "llama-server", baseUrl: "http://127.0.0.1:8080" }] });
}

const request = {
  baseUrl: "http://127.0.0.1:8080",
  model: "SmolVLM2-500M",
  bytes: 800_000_000,
  image: "data:image/jpeg;base64,QUJD",
  question: "Describe the page",
};

describe("local vision", () => {
  it("describes an image through an OpenAI-style message with image_url", async () => {
    const fetch = vi.fn(async () => imageResponse());
    const emitted: string[] = [];
    await runtime(fetch).describe(request, text => emitted.push(text), new AbortController().signal);
    expect(emitted.join("")).toBe("A chart of tidal heights.");
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.messages.at(-1).content).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: "image_url", image_url: expect.objectContaining({ url: request.image }) }),
    ]));
  });

  it("refuses a non-loopback vision endpoint before sending the image", async () => {
    const fetch = vi.fn();
    await expect(runtime(fetch).describe({ ...request, baseUrl: "https://example.com" }, () => {}, new AbortController().signal))
      .rejects.toThrow(/loopback/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("surfaces the vision runtime error instead of inventing a memory failure", async () => {
    const fetch = vi.fn(async () => new Response("vision model failed", { status: 500 }));
    await expect(runtime(fetch, 100_000_000).describe(request, () => {}, new AbortController().signal))
      .rejects.toThrow(/500.*vision model failed/i);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
