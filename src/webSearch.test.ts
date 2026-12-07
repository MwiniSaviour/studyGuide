import { describe, expect, it } from "vitest";
import { effectiveWebMode, nextWebSearchMode, webSearchUnavailable } from "./webSearch";

describe("web search mode rules", () => {
  it("keeps an off mode off for every provider", () => {
    expect(effectiveWebMode("off", "chatgpt", false)).toBe("off");
    expect(webSearchUnavailable("off", "chatgpt", false, false)).toBe("");
  });

  it("disables every web mode with local AI", () => {
    expect(effectiveWebMode("endpoint", "local", true)).toBe("off");
    expect(effectiveWebMode("native", "bundled", true)).toBe("off");
    expect(webSearchUnavailable("endpoint", "local", true, true)).toMatch(/local AI/);
  });

  it("allows native mode only with Gemini", () => {
    expect(effectiveWebMode("native", "gemini", false)).toBe("native");
    expect(effectiveWebMode("native", "chatgpt", false)).toBe("off");
    expect(webSearchUnavailable("native", "chatgpt", false, true)).toMatch(/Gemini/);
    expect(webSearchUnavailable("native", "gemini", false, true)).toBe("");
  });

  it("allows endpoint mode with any cloud provider when configured", () => {
    expect(effectiveWebMode("endpoint", "claude", false)).toBe("endpoint");
    expect(webSearchUnavailable("endpoint", "claude", false, true)).toBe("");
    expect(webSearchUnavailable("endpoint", "claude", false, false)).toMatch(/Settings/);
  });

  it("cycles the Web control off, endpoint, native, off", () => {
    expect(nextWebSearchMode("off")).toBe("endpoint");
    expect(nextWebSearchMode("endpoint")).toBe("native");
    expect(nextWebSearchMode("native")).toBe("off");
  });
});
