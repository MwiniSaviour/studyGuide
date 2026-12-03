// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { savedLocalEndpoints, savedMode, saveLocalEndpoints, saveMode } from "./ai";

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

describe("local endpoints", () => {
  it("defaults to the standard Ollama and llama-server loopback addresses", () => {
    expect(savedLocalEndpoints()).toEqual([
      { kind: "ollama", baseUrl: "http://127.0.0.1:11434" },
      { kind: "llama-server", baseUrl: "http://127.0.0.1:8080" },
    ]);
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
