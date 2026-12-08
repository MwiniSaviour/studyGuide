import { describe, expect, it } from "vitest";
import { cleanSpeechText, MAX_SPEECH_CHARS, speechText } from "./speechText";

describe("speechText", () => {
  it("turns markdown into plain spoken text", () => {
    const input = [
      "## Title",
      "**Bold** and *italic* and `code`.",
      "- item 1",
      "* item 2",
      "[link](https://example.com) and ![image](pic.png)",
    ].join("\n");
    expect(speechText(input)).toBe(
      "Title Bold and italic and code. item 1 item 2 link and",
    );
  });

  it("drops fenced code blocks", () => {
    expect(speechText("Before\n```js\nconst x = 1;\n```\nAfter.")).toBe("Before After.");
  });

  it("removes completed and unfinished think blocks", () => {
    expect(speechText("Before <think>hidden</think> after.")).toBe("Before after.");
    expect(speechText("<thinking>a</thinking>B<reasoning>c</reasoning>D")).toBe("BD");
    expect(speechText("<THINK>secret</THINK>Visible.")).toBe("Visible.");
    expect(speechText("<think>never finished")).toBe("");
  });

  it("removes emoji without touching other scripts", () => {
    expect(speechText("How can I help? 😊")).toBe("How can I help?");
    expect(speechText("日本語も大丈夫です。✅")).toBe("日本語も大丈夫です。");
    expect(speechText("Tamam 🚀 hazırım")).toBe("Tamam hazırım");
  });

  it("preserves numbers and version strings", () => {
    const text = "Use version 16.2.0 of Qwen3.5 on 2026-12-08. Try `v1.2.3`.";
    expect(speechText(text)).toBe(
      "Use version 16.2.0 of Qwen3.5 on 2026-12-08. Try v1.2.3.",
    );
  });

  it("caps output at 4000 characters after cleaning", () => {
    expect(MAX_SPEECH_CHARS).toBe(4000);
    expect(speechText("a".repeat(5000)).length).toBe(4000);
    expect(speechText(`<think>${"x".repeat(5000)}</think>Hi`)).toBe("Hi");
  });

  it("returns an empty string for empty input", () => {
    expect(speechText("")).toBe("");
  });

  it("exposes cleanSpeechText as an alias", () => {
    expect(cleanSpeechText("**Hello** 😊")).toBe("Hello");
  });
});
