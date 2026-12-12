import { describe, expect, it, vi } from "vitest";
import { createMobileAi, MOBILE_DOCUMENT_CHARS, MOBILE_HISTORY_TURNS, MOBILE_IDLE_UNLOAD_MS, type MobilePlugin } from "./mobileAi";

function pluginStub() {
  const listeners = new Set<(event: Record<string, unknown>) => void>();
  return {
    emit: (event: Record<string, unknown>) => { for (const listener of listeners) listener(event); },
    plugin: {
      status: vi.fn(async () => ({ models: [], active: "", budget: { ok: true } })),
      localStatus: vi.fn(async () => [{ kind: "ollama", baseUrl: "file:///models", ok: true, models: [{ id: "qwen3:0.6b", name: "qwen3", bytes: 500_000_000, source: "ollama" }] }]),
      ask: vi.fn(async () => true),
      cancel: vi.fn(async () => true),
      unload: vi.fn(async () => true),
      visionDescribe: vi.fn(async () => ({ ok: true, text: "A chart." })),
      addListener: vi.fn(async (_name: string, callback: (event: Record<string, unknown>) => void) => { listeners.add(callback); return { remove: () => listeners.delete(callback) }; }),
    } as unknown as MobilePlugin,
  };
}

describe("mobile AI adapter", () => {
  it("streams plugin events through the desktop-shaped contract", async () => {
    const { plugin, emit } = pluginStub();
    const ai = createMobileAi(plugin);
    const events: string[] = [];
    ai.onEvent(event => { if (event.type === "delta") events.push(event.text ?? ""); });
    await ai.ask({ id: "a1", provider: "local", model: "qwen3:0.6b", document: { name: "d.pdf", text: "[Page 1]\nhi", truncated: false, recognized: false }, messages: [{ role: "user", content: "Hello" }] });
    emit({ id: "a1", type: "delta", text: "Hello" });
    emit({ id: "a1", type: "done" });
    expect(events).toEqual(["Hello"]);
    expect(plugin.ask).toHaveBeenCalledWith(expect.objectContaining({ id: "a1", provider: "local" }));
  });

  it("exposes detected phone models through localStatus", async () => {
    const { plugin } = pluginStub();
    const result = await createMobileAi(plugin).localStatus([]);
    expect(result[0].models[0].id).toBe("qwen3:0.6b");
  });

  it("forwards cancellation and vision requests", async () => {
    const { plugin } = pluginStub();
    const ai = createMobileAi(plugin);
    await ai.cancel("a1");
    await ai.visionDescribe({ baseUrl: "file:///models", model: "smolvl2", image: "data:image/jpeg;base64,AA" });
    expect(plugin.cancel).toHaveBeenCalledWith("a1");
    expect(plugin.visionDescribe).toHaveBeenCalledWith(expect.objectContaining({ model: "smolvl2" }));
  });

  it("caps document text and history before the phone bridge sees them", async () => {
    const { plugin } = pluginStub();
    const ai = createMobileAi(plugin);
    const text = Array.from({ length: 40 }, (_, index) =>
      `[Page ${index + 1}]\n${"word ".repeat(400)}`).join("\n\n");
    const messages = Array.from({ length: 10 }, (_, index) => ({
      role: (index % 2 ? "assistant" : "user") as "assistant" | "user",
      content: `${index}:${"x".repeat(5_000)}`,
    }));
    await ai.ask({ id: "a1", provider: "local", model: "phone", document: { name: "d.pdf", text, truncated: false, recognized: false }, messages });
    const sent = vi.mocked(plugin.ask).mock.calls[0][0];
    expect(sent.document.text.length).toBeLessThanOrEqual(MOBILE_DOCUMENT_CHARS);
    expect(sent.document.text).toContain("[Page 1]");
    expect(sent.document.text).toContain("[Page 40]");
    expect(sent.document.truncated).toBe(true);
    expect(sent.messages).toHaveLength(MOBILE_HISTORY_TURNS);
    expect(sent.messages.every(message => message.content.length <= 1_200)).toBe(true);
  });

  it("unloads the phone model after an idle finished turn", async () => {
    vi.useFakeTimers();
    try {
      const { plugin, emit } = pluginStub();
      const ai = createMobileAi(plugin);
      const stop = ai.onEvent(() => {});
      await ai.ask({ id: "a1", provider: "local", model: "phone", document: { name: "d.pdf", text: "hello", truncated: false, recognized: false }, messages: [{ role: "user", content: "Hello" }] });
      emit({ id: "a1", type: "done" });
      vi.advanceTimersByTime(MOBILE_IDLE_UNLOAD_MS);
      await Promise.resolve();
      expect(plugin.unload).toHaveBeenCalledOnce();
      stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it("removes a listener that registers after it was dropped", async () => {
    let release!: (value: { remove(): void }) => void;
    const plugin = {
      status: vi.fn(async () => ({ models: [], active: "", budget: { ok: true } })),
      localStatus: vi.fn(async () => []),
      ask: vi.fn(async () => true),
      cancel: vi.fn(async () => true),
      visionDescribe: vi.fn(async () => ({ ok: true })),
      addListener: vi.fn(() => new Promise<{ remove(): void }>(resolve => { release = resolve; })),
    } as unknown as MobilePlugin;
    const stop = createMobileAi(plugin).onEvent(() => {});
    stop();
    const remove = vi.fn();
    release({ remove });
    await Promise.resolve();
    await Promise.resolve();
    expect(remove).toHaveBeenCalledOnce();
  });
});
