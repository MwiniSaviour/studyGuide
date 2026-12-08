// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_MAX_OUTPUT, MAX_MAX_OUTPUT, MAX_OUTPUT_KEY, MIN_MAX_OUTPUT, savedMaxOutputTokens } from "./ai";
import { writeSetting } from "./preferences";

describe("Ask AI response length setting", () => {
  beforeEach(() => { localStorage.clear(); });

  it("uses the default when the setting has not been saved", () => {
    expect(savedMaxOutputTokens()).toBe(DEFAULT_MAX_OUTPUT);
  });

  it("reads the shared settings key and rounds the value", () => {
    writeSetting(MAX_OUTPUT_KEY, "6000.6");
    expect(savedMaxOutputTokens()).toBe(6001);
  });

  it("keeps the value inside the settings range", () => {
    writeSetting(MAX_OUTPUT_KEY, "12");
    expect(savedMaxOutputTokens()).toBe(MIN_MAX_OUTPUT);
    writeSetting(MAX_OUTPUT_KEY, "999999");
    expect(savedMaxOutputTokens()).toBe(MAX_MAX_OUTPUT);
  });

  it("falls back to the default for values that are not numbers", () => {
    writeSetting(MAX_OUTPUT_KEY, "not a number");
    expect(savedMaxOutputTokens()).toBe(DEFAULT_MAX_OUTPUT);
    writeSetting(MAX_OUTPUT_KEY, "  ");
    expect(savedMaxOutputTokens()).toBe(DEFAULT_MAX_OUTPUT);
  });
});
