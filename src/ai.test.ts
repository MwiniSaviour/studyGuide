// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { savedLocalEndpoints, savedMode, savedVisionEnabled, savedVisionModel, saveLocalEndpoints, saveMode, saveVisionEnabled, saveVisionModel } from "./ai";

beforeEach(() => localStorage.clear());

describe("Ask AI mode", () => {
  it("defaults to offline with no saved setting", () => {
    expect(savedMode()).toBe("offline");
  });

  it("remembers an explicit switch to online", () => {
    saveMode("online");
    expect(savedMode()).toBe("online");
    saveMode("offline");
    expect(savedMode()).toBe("offline");
  });
});

describe("vision settings", () => {
  it("defaults to no vision model and background vision off", () => {
    expect(savedVisionModel()).toBe("");
    expect(savedVisionEnabled()).toBe(false);
  });

  it("remembers a chosen vision model and enabling background work", () => {
    saveVisionModel("SmolVLM2-500M");
    saveVisionEnabled(true);
    expect(savedVisionModel()).toBe("SmolVLM2-500M");
    expect(savedVisionEnabled()).toBe(true);
  });
});

describe("local endpoints", () => {
  it("defaults to the standard Ollama loopback address only", () => {
    expect(savedLocalEndpoints()).toEqual([
      { kind: "ollama", baseUrl: "http://127.0.0.1:11434" },
    ]);
  });

  it("keeps a llama-server endpoint the user added", () => {
    saveLocalEndpoints([{ kind: "llama-server", baseUrl: "http://127.0.0.1:8080" }]);
    expect(savedLocalEndpoints()).toEqual([{ kind: "llama-server", baseUrl: "http://127.0.0.1:8080" }]);
  });

  it("keeps only valid loopback endpoints", () => {
    saveLocalEndpoints([
      { kind: "ollama", baseUrl: "http://127.0.0.1:9999" },
      { kind: "ollama", baseUrl: "https://example.com" },
      { kind: "llama-server", baseUrl: "not a url" },
    ]);
    expect(savedLocalEndpoints()).toEqual([{ kind: "ollama", baseUrl: "http://127.0.0.1:9999" }]);
  });
});
