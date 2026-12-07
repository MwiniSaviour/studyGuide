import { describe, expect, it } from "vitest";
import { buildQuickMessages, canAskWithImage, placeQuickDiscuss, sendsQuickMessage } from "./quickDiscuss";

describe("passage discussion", () => {
  const passage = { text: "A cell is the smallest unit of life.", page: 3 };

  it("starts with a short explanation request for the passage", () => {
    const messages = buildQuickMessages(passage, []);
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toContain("[Page 3]");
    expect(messages[0].content).toMatch(/explain/i);
  });

  it("keeps the assistant replies and follow-up clarifications in order", () => {
    const messages = buildQuickMessages(passage, [
      { role: "assistant", content: "A cell is the basic building block." },
      { role: "user", content: "What about tissue?" },
    ]);
    expect(messages.at(-2)).toMatchObject({ role: "assistant", content: "A cell is the basic building block." });
    expect(messages.at(-1)).toMatchObject({ role: "user", content: "What about tissue?" });
  });

  it("drops failed or empty assistant turns", () => {
    const messages = buildQuickMessages(passage, [
      { role: "assistant", content: "", error: "No model" },
      { role: "assistant", content: "Useful answer" },
    ]);
    expect(messages).toHaveLength(2);
    expect(messages.at(-1)).toEqual({ role: "assistant", content: "Useful answer" });
  });

  it("sends on Enter but keeps Shift+Enter and IME composition for the text", () => {
    expect(sendsQuickMessage("Enter", false, false)).toBe(true);
    expect(sendsQuickMessage("Enter", true, false)).toBe(false);
    expect(sendsQuickMessage("Enter", false, true)).toBe(false);
    expect(sendsQuickMessage("a", false, false)).toBe(false);
  });
});

describe("image-capable providers", () => {
  it("sends the crop only to online providers that can inspect images", () => {
    for (const provider of ["gemini", "openrouter", "custom"] as const) {
      expect(canAskWithImage("online", provider)).toBe(true);
    }
  });

  it("keeps local and unsupported online providers on the text/vision-description path", () => {
    for (const provider of ["local", "chatgpt", "claude", "agy"] as const) {
      expect(canAskWithImage("online", provider)).toBe(false);
    }
    expect(canAskWithImage("offline", "gemini")).toBe(false);
  });
});

describe("placing the discussion", () => {
  const bounds = { width: 900, height: 700 };

  it("opens to the right with its top beside the selection", () => {
    const placed = placeQuickDiscuss({ left: 430, right: 470, top: 180, bottom: 204 }, bounds);
    expect(placed.side).toBe("right");
    expect(placed.left).toBe(484);
    expect(placed.top).toBe(156);
    expect(placed.width).toBe(384);
    expect(placed.pointer).toEqual({ edge: "left", offset: 36 });
  });

  it("falls back to the bottom-right, above the page controls", () => {
    const placed = placeQuickDiscuss({ left: 700, right: 860, top: 180, bottom: 204 }, bounds);
    expect(placed.side).toBe("bottom");
    expect(placed.left).toBe(504);
    expect(placed.bottom).toBe(64);
    expect(placed.pointer).toEqual({ edge: "top", offset: 276 });
  });

  it("keeps the tip on the passage when the selection is near the bottom", () => {
    const placed = placeQuickDiscuss({ left: 430, right: 470, top: 610, bottom: 634 }, bounds);
    expect(placed.side).toBe("right");
    expect(placed.top).toBe(488);
    expect(placed.maxHeight).toBe(200);
    expect(placed.pointer).toEqual({ edge: "left", offset: 134 });
  });

  it("clamps the pointer inside the panel at the stage edge", () => {
    const placed = placeQuickDiscuss({ left: 890, right: 900, top: 220, bottom: 246 }, bounds);
    expect(placed.pointer.edge).toBe("top");
    expect(placed.pointer.offset).toBe(placed.width - 26);
    expect(placed.left + placed.width).toBeLessThanOrEqual(bounds.width - 12);
  });

  it("shrinks to fit a narrow stage and stays above the page controls", () => {
    const placed = placeQuickDiscuss({ left: 160, right: 200, top: 180, bottom: 204 }, { width: 340, height: 700 });
    expect(placed.side).toBe("bottom");
    expect(placed.width).toBe(316);
    expect(placed.bottom).toBe(64);
  });
});