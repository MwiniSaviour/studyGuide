import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const runtime = require("../electron/runtime-manager.cjs");

class FakeChild extends EventEmitter {
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  exitCode = null;
  killed = false;
  kill() { this.killed = true; this.exitCode = 0; this.emit("exit", 0, null); }
}

describe("bundled llama-server runtime", () => {
  it("builds a loopback-only server command with a session token", () => {
    const args = runtime.buildArgs({
      modelPath: "C:/models/model.gguf", port: 43123, token: "secret", contextTokens: 4096,
    });
    expect(args).toEqual(expect.arrayContaining([
      "--host", "127.0.0.1", "--port", "43123", "--model", "C:/models/model.gguf",
      "--ctx-size", "4096", "--api-key", "secret",
    ]));
  });

  it("resolves the packaged binary per platform", () => {
    expect(runtime.binaryPath({ resourcesPath: "C:/app/resources", platform: "win32", arch: "x64" }))
      .toMatch(/llama-server[\\/]win32-x64[\\/]studyguide-runtime\.exe$/);
    expect(runtime.binaryPath({ resourcesPath: "/app/resources", platform: "darwin", arch: "arm64" }))
      .toMatch(/llama-server[\\/]darwin-arm64[\\/]llama-server$/);
  });

  it("starts a healthy server and stops it cleanly", async () => {
    const child = new FakeChild();
    const spawn = vi.fn(() => child);
    const manager = runtime.createRuntimeManager({
      binaryPath: runtime.binaryPath({ resourcesPath: "/app/resources", platform: "linux", arch: "x64" }),
      modelPath: "/models/model.gguf",
      spawn,
      findPort: async () => 43123,
      token: "token-1",
      fetch: async url => url.endsWith("/health") ? new Response("ok", { status: 200 }) : new Response("{}", { status: 200 }),
      pollMs: 1,
      timeoutMs: 100,
      retryDelayMs: 1,
    });
    await manager.ensureStarted();
    expect(manager.status()).toMatchObject({ state: "ready", baseUrl: "http://127.0.0.1:43123", token: "token-1" });
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn.mock.calls[0][1]).toEqual(expect.arrayContaining(["--port", "43123", "--api-key", "token-1"]));
    await manager.stop();
    expect(child.killed).toBe(true);
    expect(manager.status().state).toBe("stopped");
  });

  it("surfaces a missing runtime binary", async () => {
    const child = new FakeChild();
    const manager = runtime.createRuntimeManager({
      binaryPath: "C:/missing/llama-server.exe", modelPath: "/models/model.gguf",
      spawn: () => {
        setTimeout(() => child.emit("error", Object.assign(new Error("spawn llama-server ENOENT"), { code: "ENOENT" })), 1);
        return child;
      },
      findPort: async () => 43123, token: "token-1",
      fetch: async () => new Response("no", { status: 500 }),
      pollMs: 1, timeoutMs: 30, retryDelayMs: 1, attempts: 1,
    });
    await expect(manager.ensureStarted()).rejects.toThrow(/ENOENT/);
  });
  it("surfaces the runtime stderr when startup fails", async () => {
    const child = new FakeChild();
    const manager = runtime.createRuntimeManager({
      binaryPath: "/app/llama-server", modelPath: "/models/model.gguf",
      spawn: () => {
        setTimeout(() => { child.stderr.emit("data", "model failed to load"); child.exitCode = 1; child.emit("exit", 1, null); }, 2);
        return child;
      },
      findPort: async () => 43123,
      token: "token-1",
      fetch: async () => new Response("server error", { status: 500 }),
      pollMs: 1, timeoutMs: 30, retryDelayMs: 1, attempts: 1,
    });
    await expect(manager.ensureStarted()).rejects.toThrow(/model failed to load/);
    expect(manager.status().state).toBe("failed");
  });
});