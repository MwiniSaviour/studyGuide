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

  it("speaks dollar amounts but never a raw dollar sign", () => {
    expect(speechText("$12.50")).toBe("12.50 dollars");
    expect(speechText("Only $5 left.")).toBe("Only 5 dollars left.");
    expect(speechText("Cost $1,000.50 today")).toBe("Cost 1,000.50 dollars today");
    expect(speechText("Price: $5 and $x$ and $ left")).toBe("Price: 5 dollars and x and left");
    expect(speechText("A $ B")).not.toContain("$");
  });

  it("strips math delimiters and speaks minimal LaTeX", () => {
    expect(speechText("$x^2$")).toBe("x squared");
    expect(speechText("\\(\\frac{1}{2}\\)")).toBe("1 over 2");
    expect(speechText("$$\\frac{1}{2}$$")).toBe("1 over 2");
    expect(speechText("\\[x^2\\]")).toBe("x squared");
    expect(speechText("\\(\\alpha \\leq \\beta\\)")).toBe("alpha less than or equal to beta");
    expect(speechText("\\(\\sqrt{x}\\)")).toBe("square root of x");
  });

  it("maps ASCII symbols and braces to spoken words", () => {
    expect(speechText("R&D")).toBe("R and D");
    expect(speechText("Issue #42")).toBe("Issue number 42");
    expect(speechText("mail@site x=2 a<b c>d p|q x~y a^b {z}")).toBe(
      "mail at site x equals 2 a less than b c greater than d p bar q x tilde y a caret b left brace z right brace",
    );
    expect(speechText("It is ~ 5 degrees.")).toBe("It is tilde 5 degrees.");
  });

  it("caps output at 4000 characters after cleaning", () => {
    expect(MAX_SPEECH_CHARS).toBe(4000);
    expect(speechText("a".repeat(5000)).length).toBe(4000);
    expect(speechText(`<think>${"x".repeat(5000)}</think>Hi`)).toBe("Hi");
    expect(speechText("$12.50 " + "a".repeat(5000)).length).toBe(4000);
  });

  it("returns an empty string for empty input", () => {
    expect(speechText("")).toBe("");
  });

  it("exposes cleanSpeechText as an alias", () => {
    expect(cleanSpeechText("**Hello** 😊")).toBe("Hello");
  });
});
