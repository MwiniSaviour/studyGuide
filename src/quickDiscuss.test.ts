import { describe, expect, it } from "vitest";
import { buildQuickMessages } from "./quickDiscuss";

describe("passage discussion", () => {
  const passage = { text: "A cell is the smallest unit of life.", page: 3 };

  it("starts with a short explanation request for the passage", () => {
    const messages = buildQuickMessages(passage, []);
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toContain("[Page 3]");
    expect(messages[0].content).toMatch(/explain/i);
  });

  it("adds follow-up clarifications in order", () => {
    const messages = buildQuickMessages(passage, ["What about tissue?"]);
    expect(messages.at(-1)).toMatchObject({ role: "user", content: "What about tissue?" });
  });
});
