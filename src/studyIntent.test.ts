import { describe, expect, it } from "vitest";
import { suggestionsFor } from "./suggestions";
import { detectStudyIntent, practicePromptsFor, questionCountFor } from "./studyIntent";

describe("study intent detection", () => {
  it("maps quiz wording to a test", () => {
    for (const prompt of [
      "Give me a test", "Quiz me on this", "Practice the exam questions", "Can we do a quiz?",
    ]) {
      expect(detectStudyIntent(prompt)).toBe("test");
    }
  });

  it("recognizes each practice kind from its keywords", () => {
    expect(detectStudyIntent("Fill in the blank for each sentence")).toBe("fill");
    expect(detectStudyIntent("Complete the blanks in these notes")).toBe("fill");
    expect(detectStudyIntent("What is the missing word here?")).toBe("fill");
    expect(detectStudyIntent("Define the main terms, then give definitions")).toBe("definitions");
    expect(detectStudyIntent("Show me the key terms")).toBe("definitions");
    expect(detectStudyIntent("Make a mindmap of chapter one")).toBe("mindmap");
    expect(detectStudyIntent("Build a concept map for this topic")).toBe("mindmap");
    expect(detectStudyIntent("Give me a word puzzle")).toBe("puzzle");
    expect(detectStudyIntent("Scramble the vocabulary")).toBe("puzzle");
  });

  it("prefers a specific kind over a generic quiz", () => {
    expect(detectStudyIntent("Practice key definitions")).toBe("definitions");
    expect(detectStudyIntent("Quiz me with a word scramble")).toBe("puzzle");
    expect(detectStudyIntent("Test me on the concept map")).toBe("mindmap");
  });

  it("returns null for ordinary questions and ignores embedded words", () => {
    expect(detectStudyIntent("Why did the Treaty of Versailles cause resentment?")).toBeNull();
    expect(detectStudyIntent("Explain contest theory")).toBeNull();
    expect(detectStudyIntent("")).toBeNull();
  });

  it("reads a requested question count and clamps it", () => {
    expect(questionCountFor("Start a 5-question test")).toBe(5);
    expect(questionCountFor("Give me 8 questions")).toBe(8);
    expect(questionCountFor("Quiz me")).toBe(5);
    expect(questionCountFor("Give me 99 questions")).toBe(10);
    expect(questionCountFor("Give me 0 questions")).toBe(1);
  });

  it("puts the matching practice prompt first when replacing chips", () => {
    expect(practicePromptsFor("test")[0]).toBe("Start a 5-question test");
    expect(practicePromptsFor("definitions")[0]).toBe("Practice key definitions");
    expect(practicePromptsFor("mindmap")[0]).toBe("Make a concept map");
    expect(practicePromptsFor("puzzle")[0]).toBe("Give me a word puzzle");
    expect(practicePromptsFor(null)).toEqual([
      "Start a 5-question test",
      "Practice key definitions",
      "Make a concept map",
      "Give me a word puzzle",
    ]);
  });
});

describe("practice suggestions", () => {
  const text = "[Page 1]\nINTERACTION DESIGN\nFeedback shapes how a person learns an interface.";

  it("replaces topic chips when a prompt carries an intent", () => {
    const chips = suggestionsFor(text, null, "quiz me on this document");
    expect(chips[0]).toBe("Start a 5-question test");
    expect(chips).toHaveLength(4);
    expect(chips.some(chip => chip.includes("INTERACTION DESIGN"))).toBe(false);
  });

  it("adds practice prompts as defaults for an ordinary question", () => {
    const chips = suggestionsFor(text, null, "summarize this document");
    expect(chips.slice(-4)).toEqual([...practicePromptsFor(null)]);
    expect(chips[0]).toContain("INTERACTION DESIGN");
  });

  it("keeps the original three chips when no question is given", () => {
    expect(suggestionsFor(text, null)).toHaveLength(3);
  });
});
