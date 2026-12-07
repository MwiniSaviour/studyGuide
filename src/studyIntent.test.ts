import { describe, expect, it } from "vitest";
import { suggestionsFor } from "./suggestions";
import { detectStudyIntent, examTypeFor, practicePromptsFor, questionCountFor } from "./studyIntent";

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
    expect(questionCountFor("Give me 99 questions")).toBe(30);
    expect(questionCountFor("Give me 25 questions")).toBe(25);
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

describe("exam type detection", () => {
  it("recognises entrance and basic papers", () => {
    for (const prompt of [
      "Give me an entrance examination", "Make a basic test", "Set an objective-only quiz",
      "Create a JAMB paper", "Practice with WAEC questions",
    ]) {
      expect(examTypeFor(prompt)).toBe("basic");
    }
  });

  it("recognises standard university-style papers", () => {
    for (const prompt of [
      "Make a standard examination", "Give me a university exam", "Set a paper with essays",
      "Test my drawing skills", "Practise advanced theory questions",
    ]) {
      expect(examTypeFor(prompt)).toBe("standard");
    }
  });

  it("stays null for untyped or unrelated prompts", () => {
    for (const prompt of ["Start a 5-question test", "Quiz me on this", "Explain mitosis", "", "A basic idea in biology"]) {
      expect(examTypeFor(prompt)).toBeNull();
    }
  });

  it("clamps question counts to the blueprint maximum instead of ten", () => {
    expect(questionCountFor("Start a 5-question test")).toBe(5);
    expect(questionCountFor("Give me 99 questions")).toBe(30);
    expect(questionCountFor("Give me 12 questions for the exam")).toBe(12);
    expect(questionCountFor("Give me 99 questions", 7)).toBe(30);
    expect(examTypeFor("Give me 99 exam questions")).toBeNull();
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
