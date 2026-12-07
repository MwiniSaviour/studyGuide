export type StudyInteractionKind = "test" | "fill" | "definitions" | "mindmap" | "puzzle";

export interface StudyActivityState {
  responses?: Record<string, string>;
  results?: Record<string, boolean>;
  viewed?: string[];
  selected?: string;
}

export interface FillQuestion {
  id: string;
  prompt: string;
  answer: string;
  page: number;
  source: string;
}

export interface DefinitionItem {
  id: string;
  term: string;
  definition: string;
  page: number;
  source: string;
}

export interface MindMapNode {
  id: string;
  label: string;
  page?: number;
  snippet?: string;
}

export interface WordPuzzle {
  answer: string;
  scrambled: string;
  hint: string;
  page: number;
  source: string;
}

export interface StudyInteraction {
  kind: StudyInteractionKind;
  title: string;
  empty: false;
  questions?: FillQuestion[];
  definitions?: DefinitionItem[];
  nodes?: MindMapNode[];
  puzzle?: WordPuzzle;
  activity?: StudyActivityState;
}

const KINDS: StudyInteractionKind[] = ["test", "fill", "definitions", "mindmap", "puzzle"];

const TITLES: Record<StudyInteractionKind, string> = {
  test: "Quick test",
  fill: "Fill in the blank",
  definitions: "Key definitions",
  mindmap: "Concept map",
  puzzle: "Word scramble",
};

const SUMMARIES: Record<StudyInteractionKind, string> = {
  test: "Quick test from this document.",
  fill: "Fill-in-the-blank practice from this document.",
  definitions: "Key definitions from this document.",
  mindmap: "Concept map from this document.",
  puzzle: "Word scramble from this document.",
};

const LIMITS = {
  title: 120,
  prompt: 600,
  answer: 200,
  term: 200,
  definition: 600,
  label: 200,
  snippet: 400,
  hint: 300,
  source: 400,
};

const TRANSCRIPT_SUFFIX = "\n[truncated]";

type ParseResult = { ok: true; interaction: StudyInteraction } | { ok: false; error: string };
type Items<T> = { ok: true; items: T[] } | { ok: false; error: string };
type Item<T> = { ok: true; item: T } | { ok: false; error: string };

export function isStudyInteractionKind(value: unknown): value is StudyInteractionKind {
  return typeof value === "string" && (KINDS as string[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(error: string): ParseResult {
  return { ok: false, error };
}

function oneLine(value: unknown, limit: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, limit);
}

function asText(value: unknown, limit: number): string | null {
  const text = oneLine(value, limit);
  return text || null;
}

function asPage(value: unknown, pageCount?: number): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) return null;
  if (typeof pageCount === "number" && Number.isSafeInteger(pageCount) && pageCount >= 1 && value > pageCount) return null;
  return value;
}

function normalize(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function extractObject(raw: unknown): Record<string, unknown> | null {
  if (isRecord(raw)) return raw;
  if (typeof raw !== "string") return null;
  for (let start = 0; start < raw.length; start++) {
    if (raw[start] !== "{") continue;
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index < raw.length; index++) {
      const char = raw[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === "{") depth++;
      else if (char === "}") {
        depth--;
        if (depth !== 0) continue;
        try {
          const parsed: unknown = JSON.parse(raw.slice(start, index + 1));
          if (isRecord(parsed)) return parsed;
        } catch {}
        break;
      }
    }
  }
  return null;
}

function parseQuestions(value: unknown, max: number, pageCount?: number): Items<FillQuestion> {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, error: "No questions in the response." };
  const items: FillQuestion[] = [];
  const answers = new Set<string>();
  const prompts = new Set<string>();
  for (const [index, raw] of value.slice(0, max).entries()) {
    const label = `Question ${index + 1}`;
    if (!isRecord(raw)) return { ok: false, error: `${label} is not an object.` };
    const prompt = asText(raw.prompt, LIMITS.prompt);
    if (prompt === null) return { ok: false, error: `${label} has no prompt.` };
    const answer = asText(raw.answer, LIMITS.answer);
    if (answer === null) return { ok: false, error: `${label} has no answer.` };
    const source = asText(raw.source, LIMITS.source);
    if (source === null) return { ok: false, error: `${label} has no source.` };
    const page = asPage(raw.page, pageCount);
    if (page === null) return { ok: false, error: `${label} has an invalid page number.` };
    if (answers.has(normalize(answer))) return { ok: false, error: `${label} repeats an earlier answer.` };
    if (prompts.has(normalize(prompt))) return { ok: false, error: `${label} repeats an earlier prompt.` };
    answers.add(normalize(answer));
    prompts.add(normalize(prompt));
    items.push({ id: `question-${items.length + 1}`, prompt, answer, page, source });
  }
  return { ok: true, items };
}

function parseDefinitions(value: unknown, pageCount?: number): Items<DefinitionItem> {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, error: "No definitions in the response." };
  const items: DefinitionItem[] = [];
  const terms = new Set<string>();
  for (const [index, raw] of value.slice(0, 8).entries()) {
    const label = `Definition ${index + 1}`;
    if (!isRecord(raw)) return { ok: false, error: `${label} is not an object.` };
    const term = asText(raw.term, LIMITS.term);
    if (term === null) return { ok: false, error: `${label} has no term.` };
    if (terms.has(normalize(term))) return { ok: false, error: `${label} repeats the term "${term}".` };
    const definition = asText(raw.definition, LIMITS.definition);
    if (definition === null) return { ok: false, error: `${label} has no definition.` };
    const source = asText(raw.source, LIMITS.source);
    if (source === null) return { ok: false, error: `${label} has no source.` };
    const page = asPage(raw.page, pageCount);
    if (page === null) return { ok: false, error: `${label} has an invalid page number.` };
    terms.add(normalize(term));
    items.push({ id: `term-${items.length + 1}`, term, definition, page, source });
  }
  return { ok: true, items };
}

function parseNodes(value: unknown, pageCount?: number): Items<MindMapNode> {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, error: "No concept map nodes in the response." };
  const items: MindMapNode[] = [];
  const labels = new Set<string>();
  for (const [index, raw] of value.slice(0, 11).entries()) {
    const label = `Concept ${index + 1}`;
    if (!isRecord(raw)) return { ok: false, error: `${label} is not an object.` };
    const text = asText(raw.label, LIMITS.label);
    if (text === null) return { ok: false, error: `${label} has no label.` };
    if (labels.has(normalize(text))) return { ok: false, error: `${label} repeats the concept "${text}".` };
    labels.add(normalize(text));
    const page = raw.page === undefined ? null : asPage(raw.page, pageCount);
    if (raw.page !== undefined && page === null) return { ok: false, error: `${label} has an invalid page number.` };
    if (index === 0) {
      const snippet = asText(raw.snippet, LIMITS.snippet);
      items.push({ id: "root", label: text, ...(page === null ? {} : { page }), ...(snippet === null ? {} : { snippet }) });
      continue;
    }
    if (page === null) return { ok: false, error: `${label} has no page number.` };
    const snippet = asText(raw.snippet, LIMITS.snippet);
    if (snippet === null) return { ok: false, error: `${label} has no source snippet.` };
    items.push({ id: `node-${index}`, label: text, page, snippet });
  }
  return { ok: true, items };
}

function letters(value: string): string[] {
  return [...value.toLowerCase()].filter(char => /[\p{L}\p{N}]/u.test(char)).sort();
}

function parsePuzzle(value: unknown, pageCount?: number): Item<WordPuzzle> {
  if (!isRecord(value)) return { ok: false, error: "The response has no puzzle object." };
  const answer = asText(value.answer, LIMITS.answer);
  if (answer === null) return { ok: false, error: "The puzzle has no answer." };
  const scrambled = asText(value.scrambled, LIMITS.answer);
  if (scrambled === null) return { ok: false, error: "The puzzle has no scrambled letters." };
  const first = letters(answer);
  const second = letters(scrambled);
  if (!first.length || first.length !== second.length || first.some((char, index) => char !== second[index])) {
    return { ok: false, error: "Scrambled letters must be a permutation of the answer." };
  }
  const hint = asText(value.hint, LIMITS.hint);
  if (hint === null) return { ok: false, error: "The puzzle has no hint." };
  const source = asText(value.source, LIMITS.source);
  if (source === null) return { ok: false, error: "The puzzle has no source." };
  const page = asPage(value.page, pageCount);
  if (page === null) return { ok: false, error: "The puzzle has an invalid page number." };
  return { ok: true, item: { answer, scrambled, hint, page, source } };
}

export function parseStudyInteraction(
  raw: unknown,
  expected: { kind: StudyInteractionKind; count?: number; pageCount?: number },
): ParseResult {
  if (!expected || !isStudyInteractionKind(expected.kind)) return fail("Unknown study activity.");
  const object = extractObject(raw);
  if (object === null) return fail("The response did not contain a JSON object.");
  if (!isStudyInteractionKind(object.kind)) return fail("The response has no study activity kind.");
  if (object.kind !== expected.kind) return fail(`Expected ${expected.kind}, got ${object.kind}.`);
  const pageCount = expected.pageCount;
  const requested = expected.count;
  const count = Number.isSafeInteger(requested) ? Math.min(10, Math.max(1, requested as number)) : 5;
  const interaction: StudyInteraction = { kind: expected.kind, title: TITLES[expected.kind], empty: false };

  if (expected.kind === "test" || expected.kind === "fill") {
    const parsed = parseQuestions(object.questions, count, pageCount);
    if (!parsed.ok) return fail(parsed.error);
    interaction.questions = parsed.items;
    return { ok: true, interaction };
  }
  if (expected.kind === "definitions") {
    const parsed = parseDefinitions(object.definitions, pageCount);
    if (!parsed.ok) return fail(parsed.error);
    interaction.definitions = parsed.items;
    return { ok: true, interaction };
  }
  if (expected.kind === "mindmap") {
    const parsed = parseNodes(object.nodes, pageCount);
    if (!parsed.ok) return fail(parsed.error);
    interaction.nodes = parsed.items;
    return { ok: true, interaction };
  }
  const parsed = parsePuzzle(object.puzzle, pageCount);
  if (!parsed.ok) return fail(parsed.error);
  interaction.puzzle = parsed.item;
  return { ok: true, interaction };
}

function responseFor(responses: Record<string, unknown> | undefined, keys: string[]): string {
  if (!isRecord(responses)) return "";
  for (const key of keys) {
    const value = responses[key];
    if (typeof value === "string" && value.trim()) return oneLine(value, LIMITS.answer);
  }
  if (keys.includes("puzzle")) {
    for (const value of Object.values(responses)) {
      if (typeof value === "string" && value.trim()) return oneLine(value, LIMITS.answer);
    }
  }
  return "";
}

function resultFor(results: Record<string, unknown> | undefined, keys: string[]): boolean | undefined {
  if (!isRecord(results)) return undefined;
  for (const key of keys) {
    const value = results[key];
    if (typeof value === "boolean") return value;
  }
  if (keys.includes("puzzle")) {
    for (const value of Object.values(results)) {
      if (typeof value === "boolean") return value;
    }
  }
  return undefined;
}

function checked(result: boolean | undefined): string {
  return result === undefined ? "" : ` — checked ${result ? "correct" : "incorrect"}`;
}

export function studyInteractionTranscript(interaction: StudyInteraction, maxChars = 4000): string {
  const limit = Number.isFinite(maxChars) ? Math.max(0, Math.floor(maxChars)) : 4000;
  if (limit === 0) return "";
  const title = oneLine(interaction.title || TITLES[interaction.kind] || "Study activity", LIMITS.title);
  const lines = [`[Study activity: ${title}]`];
  const activity = interaction.activity;
  const responses = activity?.responses;
  const results = activity?.results;
  const viewed = activity?.viewed;

  if (interaction.kind === "test" || interaction.kind === "fill") {
    for (const [index, question] of (interaction.questions ?? []).entries()) {
      lines.push(`${index + 1}. ${oneLine(question.prompt, LIMITS.prompt)} ... (p. ${question.page})`);
      lines.push(`   Correct answer: ${oneLine(question.answer, LIMITS.answer)}`);
      lines.push(`   User answer: ${responseFor(responses, [question.id]) || "(not answered)"}${checked(resultFor(results, [question.id]))}`);
    }
  } else if (interaction.kind === "definitions") {
    const revealed = new Set(Array.isArray(viewed) ? viewed.filter((value): value is string => typeof value === "string") : []);
    const shown = (interaction.definitions ?? []).filter(item => revealed.has(item.id));
    lines.push("Revealed definitions:");
    if (!shown.length) lines.push("(none)");
    for (const item of shown) {
      lines.push(`- ${oneLine(item.term, LIMITS.term)}: ${oneLine(item.definition, LIMITS.definition)} (p. ${item.page})`);
    }
  } else if (interaction.kind === "mindmap") {
    const selected = typeof activity?.selected === "string" ? activity.selected : "";
    const node = (interaction.nodes ?? []).find(item => item.id === selected);
    lines.push(node
      ? `- Selected concept: ${oneLine(node.label, LIMITS.label)}${node.page ? ` (p. ${node.page})` : ""}${node.snippet ? ` — ${oneLine(node.snippet, LIMITS.snippet)}` : ""}`
      : "- Selected concept: (none)");
  } else if (interaction.puzzle) {
    const puzzle = interaction.puzzle;
    const keys = ["puzzle", "puzzle-answer", "answer"];
    lines.push(`Answer: ${oneLine(puzzle.answer, LIMITS.answer)} (p. ${puzzle.page})`);
    lines.push(`User answer: ${responseFor(responses, keys) || "(not answered)"}${checked(resultFor(results, keys))}`);
  }

  const body = lines.join("\n");
  if (body.length <= limit) return body;
  return body.slice(0, Math.max(0, limit - TRANSCRIPT_SUFFIX.length)) + TRANSCRIPT_SUFFIX.slice(0, limit);
}

export function studyInteractionSummary(interaction: StudyInteraction): string {
  return SUMMARIES[interaction.kind] || "Study activity from this document.";
}
