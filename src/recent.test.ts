import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { contentKey } from "./recent";

afterEach(() => vi.unstubAllGlobals());

describe("contentKey with Web Crypto", () => {
  it("keeps the existing SHA-256 identifier", async () => {
    vi.stubGlobal("crypto", webcrypto);
    const bytes = new TextEncoder().encode("abc");
    expect(await contentKey(bytes)).toBe(
      "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad:3"
    );
  });
});

describe("contentKey without Web Crypto", () => {
  it("uses the software SHA-256 fallback", async () => {
    vi.stubGlobal("crypto", { subtle: undefined });
    const bytes = new TextEncoder().encode("abc");
    expect(await contentKey(bytes)).toBe(
      "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad:3"
    );
  });
});
