import type { ExamType } from "./examSchema";

export type StudyIntent = "test" | "fill" | "definitions" | "mindmap" | "puzzle";

interface IntentRule {
  intent: StudyIntent;
  pattern: RegExp;
}

const RULES: IntentRule[] = [
  { intent: "fill", pattern: /\b(?:fill(?:\W+in)?\W+(?:the\s+)?blanks?|missing\s+words?|complete\s+the\s+(?:blanks?|sentences?))\b/i },
  { intent: "puzzle", pattern: /\b(?:word\s+scrambles?|scramble|puzzles?)\b/i },
  { intent: "mindmap", pattern: /\b(?:mind\s*maps?|concept\s*maps?)\b/i },
  { intent: "definitions", pattern: /\b(?:defin(?:e|es|ed|ition|itions)|key\s+terms?|glossary)\b/i },
  { intent: "test", pattern: /\b(?:tests?|testing|exams?|quizzes|quiz|practice|practise)\b/i },
];

export const PRACTICE_PROMPTS = [
  "Start a 5-question test",
  "Practice key definitions",
  "Make a concept map",
  "Give me a word puzzle",
] as const;

const PROMPT_BY_INTENT: Record<StudyIntent, string> = {
  test: PRACTICE_PROMPTS[0],
  fill: PRACTICE_PROMPTS[0],
  definitions: PRACTICE_PROMPTS[1],
  mindmap: PRACTICE_PROMPTS[2],
  puzzle: PRACTICE_PROMPTS[3],
};

/** Whole words and phrases only: "contest" is not a test request, and a specific kind wins over a generic quiz. */
export function detectStudyIntent(prompt: string): StudyIntent | null {
  const text = typeof prompt === "string" ? prompt : "";
  for (const rule of RULES) {
    if (rule.pattern.test(text)) return rule.intent;
  }
  return null;
}

export function practicePromptFor(intent: StudyIntent): string {
  return PROMPT_BY_INTENT[intent];
}

export function practicePromptsFor(intent: StudyIntent | null): string[] {
  if (!intent) return [...PRACTICE_PROMPTS];
  const first = practicePromptFor(intent);
  return [first, ...PRACTICE_PROMPTS.filter(prompt => prompt !== first)];
}

const MAX_QUESTIONS = 30;

/** "Start a 5-question test" asks for five items; anything else defaults to five. */
export function questionCountFor(prompt: string, fallback = 5): number {
  const match = /\b(\d{1,2})\s*(?:-|\s)*questions?\b/i.exec(typeof prompt === "string" ? prompt : "");
  if (!match) return fallback;
  const count = Number(match[1]);
  return Number.isFinite(count) ? Math.min(MAX_QUESTIONS, Math.max(1, count)) : fallback;
}

const TEST_CONTEXT = /\b(?:exams?|examinations?|tests?|quizzes|quiz|practice|practise|paper)\b/i;
const BASIC_EXAM = /\b(?:entrance|basic|beginners?|introductory|entry|waec|jamb|objective[- ]only|multiple[- ]choice[- ]only)\b/i;
const STANDARD_EXAM = /\b(?:standard|university|degree|advanced|comprehensive|theor(?:y|ies)|essays?|drawings?|practical|blended)\b/i;

export function examTypeFor(prompt: string): ExamType | null {
  const text = typeof prompt === "string" ? prompt : "";
  if (!TEST_CONTEXT.test(text)) return null;
  if (BASIC_EXAM.test(text)) return "basic";
  if (STANDARD_EXAM.test(text)) return "standard";
  return null;
}
