import { detectStudyIntent, questionCountFor, type StudyIntent } from "./studyIntent";
import {
  buildStudyWiki,
  retrieveStudyContext,
  type StudyContext,
  type StudyWiki,
  type StudyWikiInput,
} from "./studyWiki";
import {
  buildDocumentIndex,
  retrieveIndexedContext,
  type DocumentIndex,
} from "./documentIndex";
import type {
  DefinitionItem,
  FillQuestion,
  MindMapNode,
  StudyActivityState,
  StudyInteraction,
  StudyInteractionKind,
  WordPuzzle,
} from "./studyInteractionSchema";

export type {
  DefinitionItem,
  FillQuestion,
  MindMapNode,
  StudyActivityState,
  StudyInteraction,
  StudyInteractionKind,
  WordPuzzle,
} from "./studyInteractionSchema";
export {
  isStudyInteractionKind,
  parseStudyInteraction,
  studyInteractionSummary,
  studyInteractionTranscript,
} from "./studyInteractionSchema";

export const WIKI_QUESTION_CHARS = 18_000;
const WIKI_CACHE_LIMIT = 4;
const wikiCache = new Map<string, StudyWiki>();

function cacheKey(input: StudyWikiInput): string {
  return `${input.docId}\u0000${input.text.length}\u0000${input.text.slice(0, 64)}`;
}

/** One micro-wiki per document version; the oldest of four entries is dropped on a miss. */
export function getDocumentWiki(input: StudyWikiInput): StudyWiki {
  const key = cacheKey(input);
  const hit = wikiCache.get(key);
  if (hit) {
    wikiCache.delete(key);
    wikiCache.set(key, hit);
    return hit;
  }
  const wiki = buildStudyWiki(input);
  wikiCache.set(key, wiki);
  while (wikiCache.size > WIKI_CACHE_LIMIT) {
    const oldest = wikiCache.keys().next().value;
    if (oldest === undefined) break;
    wikiCache.delete(oldest);
  }
  return wiki;
}

export function clearDocumentWikiCache() {
  wikiCache.clear();
}

const INDEX_CACHE_LIMIT = 4;
const indexCache = new Map<string, DocumentIndex>();

function touchIndex(key: string, index: DocumentIndex): DocumentIndex {
  indexCache.delete(key);
  indexCache.set(key, index);
  while (indexCache.size > INDEX_CACHE_LIMIT) {
    const oldest = indexCache.keys().next().value;
    if (oldest === undefined) break;
    indexCache.delete(oldest);
  }
  return index;
}

/** Returns the cached index for this document version, or null while the background build is pending. */
export function getCachedDocumentIndex(input: StudyWikiInput): DocumentIndex | null {
  const key = cacheKey(input);
  const hit = indexCache.get(key);
  return hit ? touchIndex(key, hit) : null;
}

/** Stores an index built elsewhere (for example loaded from IndexedDB) under this document version. */
export function cacheDocumentIndex(input: StudyWikiInput, index: DocumentIndex): DocumentIndex {
  return touchIndex(cacheKey(input), index);
}

/** Builds the deterministic index on demand; chat and exam paths use it when a background build is not ready. */
export function getDocumentIndexFor(input: StudyWikiInput): DocumentIndex {
  return getCachedDocumentIndex(input)
    ?? cacheDocumentIndex(input, buildDocumentIndex({ docId: input.docId, text: input.text, pageCount: input.pageCount }));
}

export function clearDocumentIndexCache() {
  indexCache.clear();
}

/** A token-bounded evidence pack from the index, with selected pages preferred. */
export function retrieveIndexedDocumentContext(
  input: StudyWikiInput,
  query: string,
  options: { maxChars?: number; pages?: number[]; strictPages?: boolean } = {},
): ReturnType<typeof retrieveIndexedContext> {
  return retrieveIndexedContext(getDocumentIndexFor(input), query, {
    maxChars: options.maxChars ?? WIKI_QUESTION_CHARS,
    ...(options.pages?.length ? { pages: options.pages } : {}),
    ...(options.strictPages ? { strictPages: true } : {}),
  });
}

/**
 * Prefers an index evidence pack but keeps the existing wiki/text path when the index is missing,
 * empty, or fails to build. Both paths return plain `[Page N]` text.
 */
export function retrieveIndexedContextOr(
  index: DocumentIndex | null | undefined,
  query: string,
  options: { maxChars: number; pages?: number[]; strictPages?: boolean },
  fallback: () => string,
): string {
  if (index) {
    try {
      const retrieved = retrieveIndexedContext(index, query, {
        maxChars: options.maxChars,
        ...(options.pages?.length ? { pages: options.pages } : {}),
        ...(options.strictPages ? { strictPages: true } : {}),
      });
      if (retrieved.text.trim()) return retrieved.text;
    } catch {
      /* A damaged index must never take chat or exam generation down; use the fallback below. */
    }
  }
  return fallback();
}

export function isCorrectAnswer(typed: string, answer: string): boolean {
  const normalize = (value: string) => value.trim().toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, "")
    .replace(/\s+/g, " ")
    .replace(/^(?:the|a|an)\s+/, "");
  const given = normalize(typed);
  return !!given && given === normalize(answer);
}

export function retrieveDocumentContext(input: StudyWikiInput, query: string, maxChars = WIKI_QUESTION_CHARS): StudyContext {
  return retrieveStudyContext(getDocumentWiki(input), query, maxChars);
}

export interface InteractionSource {
  page: number;
  snippet: string;
}

/** The local builder can return an explicit empty state; model results never do. */
export type LocalStudyInteraction = Omit<StudyInteraction, "empty"> & { empty: boolean; message?: string };

interface Fact {
  id: string;
  term: string;
  sources: InteractionSource[];
}

const TITLES: Record<StudyIntent, string> = {
  test: "Quick test",
  fill: "Fill in the blank",
  definitions: "Key definitions",
  mindmap: "Concept map",
  puzzle: "Word scramble",
};

const EMPTY_MESSAGE = "There isn't enough readable text in this document to build a study activity. Add readable text or select a passage, then try again.";

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wholeWord(term: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(term)}(?![\\p{L}\\p{N}])`, "iu");
}

function collectFacts(wiki: StudyWiki, context?: StudyContext): Fact[] {
  const preferred = new Set(context?.pageIds ?? []);
  const facts: Fact[] = [];
  for (const page of wiki.pages) {
    if (page.kind !== "concept") continue;
    const sources = page.sources.filter(source => source.snippet.trim().length >= 40);
    if (!sources.length || !page.title.trim()) continue;
    facts.push({ id: page.id, term: page.title, sources });
  }
  if (!facts.length) {
    for (const page of wiki.pages) {
      if (page.kind !== "source") continue;
      const sources = page.sources.filter(source => source.snippet.trim().length >= 40);
      if (!sources.length) continue;
      const term = page.terms.find(candidate => wholeWord(candidate).test(sources[0].snippet));
      if (!term) continue;
      facts.push({ id: page.id, term, sources });
    }
  }
  return facts.sort((left, right) =>
    Number(preferred.has(right.id)) - Number(preferred.has(left.id)) ||
    right.sources.length - left.sources.length);
}

function blankQuestion(fact: Fact, index: number): FillQuestion | null {
  const source = fact.sources.find(item => wholeWord(fact.term).test(item.snippet));
  if (!source || source.snippet.trim().length < 40) return null;
  const prompt = source.snippet.replace(wholeWord(fact.term), "_____");
  if (prompt === source.snippet) return null;
  return {
    id: `fill-${index + 1}`,
    prompt,
    answer: fact.term,
    page: source.page,
    source: source.snippet,
  };
}

function buildQuestions(facts: Fact[], limit: number): FillQuestion[] {
  const questions: FillQuestion[] = [];
  const used = new Set<string>();
  for (const fact of facts) {
    const key = fact.term.toLowerCase();
    if (used.has(key)) continue;
    const question = blankQuestion(fact, questions.length);
    if (!question) continue;
    questions.push(question);
    used.add(key);
    if (questions.length >= limit) break;
  }
  return questions;
}

function buildDefinitions(facts: Fact[], limit = 8): DefinitionItem[] {
  const seen = new Set<string>();
  const items: DefinitionItem[] = [];
  for (const fact of facts) {
    const key = fact.term.toLowerCase();
    if (seen.has(key) || !fact.sources.length) continue;
    const source = fact.sources[0];
    items.push({
      id: `term-${items.length + 1}`,
      term: fact.term,
      definition: source.snippet,
      page: source.page,
      source: source.snippet,
    });
    seen.add(key);
    if (items.length >= limit) break;
  }
  return items;
}

function buildMindMap(wiki: StudyWiki, facts: Fact[]): MindMapNode[] {
  const children: MindMapNode[] = facts.slice(0, 10).map(fact => ({
    id: fact.id,
    label: fact.term,
    ...(fact.sources[0] ? { page: fact.sources[0].page, snippet: fact.sources[0].snippet } : {}),
  }));
  return [{ id: "root", label: wiki.name }, ...children];
}

/** A deterministic shuffle keeps the same puzzle for the same term. */
export function scrambleWord(word: string): string {
  const letters = [...word];
  if (letters.length < 2) return word;
  const seed = letters.reduce((sum, letter) => sum + letter.codePointAt(0)!, 0);
  const shift = seed % letters.length;
  const scrambled = [...letters.slice(shift), ...letters.slice(0, shift)].join("");
  return scrambled.toLowerCase() === word.toLowerCase() ? [...letters.slice(1), letters[0]].join("") : scrambled;
}

function buildPuzzle(facts: Fact[]): WordPuzzle | undefined {
  const fact = facts.find(item => /^[\p{L}]+$/u.test(item.term) && item.term.length >= 4 && !!item.sources.length);
  if (!fact) return undefined;
  const source = fact.sources[0];
  return {
    answer: fact.term,
    scrambled: scrambleWord(fact.term),
    hint: `Starts with “${fact.term.slice(0, 1)}”, ${fact.term.length} letters`,
    page: source.page,
    source: source.snippet,
  };
}

export function buildStudyInteraction(wiki: StudyWiki, intent: StudyIntent, question: string, context?: StudyContext): LocalStudyInteraction {
  const facts = collectFacts(wiki, context);
  const empty = (payload: Partial<LocalStudyInteraction>): LocalStudyInteraction => ({
    kind: intent,
    title: TITLES[intent],
    empty: true,
    message: EMPTY_MESSAGE,
    ...payload,
  });

  if (!facts.length) return empty({});

  if (intent === "definitions") {
    const definitions = buildDefinitions(facts);
    return definitions.length
      ? { kind: intent, title: TITLES[intent], empty: false, definitions }
      : empty({});
  }
  if (intent === "mindmap") {
    const nodes = buildMindMap(wiki, facts);
    return nodes.length > 1
      ? { kind: intent, title: TITLES[intent], empty: false, nodes }
      : empty({});
  }
  if (intent === "puzzle") {
    const puzzle = buildPuzzle(facts);
    return puzzle
      ? { kind: intent, title: TITLES[intent], empty: false, puzzle }
      : empty({});
  }
  const questions = buildQuestions(facts, questionCountFor(question));
  return questions.length
    ? { kind: intent, title: TITLES[intent], empty: false, questions }
    : empty({});
}

/** Detects an intent and answers locally from the cached micro-wiki; other prompts return null. */
export function localStudyInteraction(input: StudyWikiInput, question: string, context?: StudyContext): LocalStudyInteraction | null {
  const intent = detectStudyIntent(question);
  if (!intent) return null;
  return buildStudyInteraction(getDocumentWiki(input), intent, question, context);
}
