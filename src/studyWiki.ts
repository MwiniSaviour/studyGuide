export type WikiPageKind = "source" | "concept" | "overview";

export interface WikiSourceRef {
  page: number;
  snippet: string;
}

export interface WikiPage {
  id: string;
  title: string;
  kind: WikiPageKind;
  pageStart: number;
  pageEnd: number;
  summary: string;
  body: string;
  terms: string[];
  links: string[];
  sources: WikiSourceRef[];
}

export interface WikiIndexEntry {
  id: string;
  title: string;
  kind: WikiPageKind;
  pageStart: number;
  pageEnd: number;
  terms: string[];
}

export interface StudyWiki {
  docId: string;
  name: string;
  pageCount: number;
  pages: WikiPage[];
  index: WikiIndexEntry[];
  overview: WikiPage;
}

export interface StudyWikiInput {
  docId: string;
  name: string;
  text: string;
  pageCount: number;
}

export interface StudyCitation {
  pageId: string;
  page: number;
  snippet: string;
}

export interface StudyContext {
  text: string;
  context: string;
  pageIds: string[];
  selectedPageIds: string[];
  citations: StudyCitation[];
  truncated: boolean;
  charCount: number;
}

const MAX_CONCEPT_PAGES = 40;
const MAX_RETRIEVED_PAGES = 24;
const DEFAULT_MAX_CHARS = 4000;
const MIN_PARTIAL_BLOCK = 24;
const MAX_SOURCE_SNIPPETS = 2;
const MAX_CONCEPT_SNIPPETS = 4;

const STOPWORDS = new Set([
  "about", "above", "across", "after", "again", "against", "almost", "along", "already", "although",
  "always", "among", "another", "any", "anyone", "anything", "around", "because", "been", "before",
  "being", "below", "beside", "between", "both", "cannot", "could", "did", "does", "doing", "done",
  "down", "during", "each", "either", "else", "enough", "even", "ever", "every", "everyone", "everything",
  "from", "further", "get", "gets", "getting", "give", "given", "goes", "going", "gone", "had", "has",
  "have", "having", "here", "however", "into", "its", "itself", "just", "keep", "kept", "know", "known",
  "last", "later", "least", "less", "like", "likely", "made", "make", "makes", "many", "may", "maybe",
  "might", "more", "most", "much", "must", "near", "need", "needs", "never", "next", "none", "nothing",
  "now", "often", "once", "only", "onto", "other", "others", "otherwise", "our", "ours", "over", "own",
  "part", "parts", "per", "perhaps", "put", "rather", "really", "same", "say", "says", "see", "seem",
  "seems", "several", "shall", "should", "show", "shows", "side", "since", "some", "someone", "something",
  "sometimes", "still", "such", "take", "taken", "takes", "than", "that", "the", "their", "theirs", "them",
  "then", "there", "therefore", "these", "they", "thing", "things", "this", "those", "though", "through",
  "thus", "together", "too", "toward", "towards", "under", "until", "upon", "used", "uses", "using", "usually",
  "very", "via", "want", "well", "were", "what", "when", "where", "whether", "which", "while", "who", "whom",
  "whose", "why", "will", "with", "within", "without", "would", "your", "yours", "page", "pages", "document",
  "section", "chapter", "figure", "table", "contents", "introduction", "overview", "summary", "conclusion",
]);

const WORD_RE = /[\p{L}][\p{L}\p{N}'’\-]*/gu;

function wordsIn(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}

function normalizeWord(raw: string): string {
  return raw.toLowerCase().replace(/^['’\-]+|['’\-]+$/g, "");
}

function isTermWord(key: string): boolean {
  return key.length >= 4 && /\p{L}/u.test(key) && !STOPWORDS.has(key);
}

function keywordsIn(text: string): string[] {
  const result: string[] = [];
  for (const raw of wordsIn(text)) {
    const key = normalizeWord(raw);
    if (isTermWord(key)) result.push(key);
  }
  return result;
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function capText(text: string, max: number): string {
  const clean = text.trim();
  if (clean.length <= max) return clean;
  let cut = clean.slice(0, max);
  const space = cut.lastIndexOf(" ");
  if (space >= Math.floor(max * 0.6)) cut = cut.slice(0, space);
  return cut.trim();
}

interface ParsedPage {
  page: number;
  text: string;
}

function parsePages(text: string): ParsedPage[] {
  const matches = [...text.matchAll(/\[Page\s+(\d+)\]\s*\n/g)];
  if (!matches.length) {
    const body = text.trim();
    return body ? [{ page: 1, text: body }] : [];
  }
  const pages: ParsedPage[] = [];
  const seen = new Set<number>();
  matches.forEach((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index ?? text.length : text.length;
    const page = Number(match[1]);
    const body = text.slice(start, end).trim();
    if (seen.has(page) || !wordChars(body)) return;
    seen.add(page);
    pages.push({ page, text: body });
  });
  return pages.sort((left, right) => left.page - right.page);
}

function wordChars(text: string): boolean {
  return /\p{L}|\p{N}/u.test(text);
}

function segmentsIn(text: string): string[] {
  const segments: string[] = [];
  const pattern = /[^.!?\n]+[.!?]?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    const trimmed = match[0].trim();
    if (trimmed) segments.push(trimmed);
  }
  return segments;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWord(text: string, term: string): boolean {
  if (!term) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(term)}(?=$|[^\\p{L}\\p{N}])`, "iu").test(text);
}

function snippetAround(text: string, term: string): string | null {
  const lower = text.toLowerCase();
  const index = lower.indexOf(term.toLowerCase());
  if (index < 0) return null;
  const lineStart = text.lastIndexOf("\n", index);
  const lineEnd = text.indexOf("\n", index + term.length);
  const start = lineStart >= 0 ? lineStart + 1 : 0;
  const end = lineEnd >= 0 ? lineEnd : text.length;
  let candidate = text.slice(start, end);
  if (candidate.trim().length < 40) {
    const expandedStart = Math.max(0, index - 100);
    const expandedEnd = Math.min(text.length, index + term.length + 140);
    candidate = text.slice(expandedStart, expandedEnd);
  }
  return capText(candidate, 260);
}

function pageSnippet(text: string, term?: string): string | null {
  const segments = segmentsIn(text);
  if (term) {
    const matching = segments.find(segment => containsWord(segment, term));
    if (matching) return capText(matching, 260);
    return snippetAround(text, term);
  }
  const preferred = segments.find(segment => segment.length >= 40) ?? segments[0];
  return preferred ? capText(preferred, 260) : null;
}

function sourceSnippets(text: string): string[] {
  const segments = segmentsIn(text);
  const usable = segments.filter(segment => segment.length >= 40);
  return (usable.length ? usable : segments)
    .slice(0, MAX_SOURCE_SNIPPETS)
    .map(segment => capText(segment, 260))
    .filter(snippet => snippet.length > 0);
}

function sourceSummary(text: string): string {
  const segments = segmentsIn(text);
  const usable = segments.filter(segment => segment.length >= 30).slice(0, 2);
  const chosen = usable.length ? usable : segments.slice(0, 2);
  if (!chosen.length) return "";
  return capText(chosen.join(" "), 320);
}

function termFrequency(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  const order = new Map<string, number>();
  let seen = 0;
  for (const raw of wordsIn(text)) {
    const key = normalizeWord(raw);
    if (!isTermWord(key)) continue;
    if (!counts.has(key)) order.set(key, seen++);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const ordered = [...counts.entries()].sort((left, right) =>
    right[1] - left[1] || (order.get(left[0]) ?? 0) - (order.get(right[0]) ?? 0) || compareText(left[0], right[0]));
  return new Map(ordered.map(([key, count]) => [key, count]));
}

function topTerms(text: string, limit: number): string[] {
  return [...termFrequency(text).keys()].slice(0, limit);
}

interface TermStat {
  key: string;
  display: string;
  count: number;
  headingHits: number;
  pages: Set<number>;
}

function isHeadingLine(line: string): boolean {
  const text = line.trim();
  if (text.length < 3 || text.length > 80) return false;
  if (/[.!?;:,]$/.test(text)) return false;
  const words = text.split(/\s+/);
  if (words.length > 10) return false;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 3) return false;
  return /^[A-Z0-9]/.test(text) || text === text.toUpperCase();
}

function collectTermStats(pages: ParsedPage[]): TermStat[] {
  const stats = new Map<string, TermStat>();
  for (const page of pages) {
    for (const raw of wordsIn(page.text)) {
      const key = normalizeWord(raw);
      if (!isTermWord(key)) continue;
      let stat = stats.get(key);
      if (!stat) {
        stat = { key, display: raw, count: 0, headingHits: 0, pages: new Set() };
        stats.set(key, stat);
      }
      stat.count++;
      stat.pages.add(page.page);
    }
    for (const line of page.text.split(/\r?\n/)) {
      if (!isHeadingLine(line)) continue;
      for (const raw of wordsIn(line)) {
        const key = normalizeWord(raw);
        const stat = stats.get(key);
        if (stat) stat.headingHits++;
      }
    }
  }
  return [...stats.values()]
    .filter(stat => stat.count >= 2 && (stat.pages.size >= 2 || stat.headingHits >= 1 || stat.count >= 3))
    .sort((left, right) =>
      (right.count + right.headingHits * 2 + right.pages.size) -
      (left.count + left.headingHits * 2 + left.pages.size) ||
      right.count - left.count ||
      compareText(left.key, right.key))
    .slice(0, MAX_CONCEPT_PAGES);
}

function titleCase(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function slugify(value: string, fallback: string): string {
  const slug = value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return slug || fallback;
}

interface ConceptDraft {
  page: WikiPage;
  key: string;
  pages: number[];
}

function buildConcepts(pages: ParsedPage[]): ConceptDraft[] {
  const stats = collectTermStats(pages);
  const pageText = new Map(pages.map(page => [page.page, page.text]));
  const usedIds = new Set<string>();
  const concepts: ConceptDraft[] = [];

  for (const stat of stats) {
    const pageNumbers = [...stat.pages].sort((left, right) => left - right);
    const refs: WikiSourceRef[] = [];
    for (const pageNumber of pageNumbers) {
      const text = pageText.get(pageNumber);
      if (!text) continue;
      const snippet = pageSnippet(text, stat.key);
      if (snippet) refs.push({ page: pageNumber, snippet });
      if (refs.length >= MAX_CONCEPT_SNIPPETS) break;
    }
    if (!refs.length) continue;

    const sourceNumbers = refs.map(ref => ref.page);
    const start = Math.min(...sourceNumbers);
    const end = Math.max(...sourceNumbers);
    const title = titleCase(stat.display.replace(/^['’\-]+|['’\-]+$/g, ""));
    if (!title) continue;

    let id = `concept-${slugify(stat.key, "term")}`;
    if (usedIds.has(id)) {
      let suffix = 2;
      while (usedIds.has(`${id}-${suffix}`)) suffix++;
      id = `${id}-${suffix}`;
    }
    usedIds.add(id);

    const related = topTerms(pageNumbers.map(page => pageText.get(page) ?? "").join(" "), 10)
      .filter(term => term !== stat.key)
      .slice(0, 6);
    const lead = refs[0].snippet;
    concepts.push({
      key: stat.key,
      pages: pageNumbers,
      page: {
        id,
        title,
        kind: "concept",
        pageStart: start,
        pageEnd: end,
        summary: capText(`${title}: ${lead}`, 300),
        body: capText(refs.map(ref => ref.snippet).join(" "), 1200),
        terms: related,
        links: [],
        sources: refs,
      },
    });
  }
  return concepts;
}

function buildOverview(input: StudyWikiInput, pageCount: number, readablePages: number[], concepts: ConceptDraft[]): WikiPage {
  const readable = readablePages.length;
  const summary = readable
    ? `${input.name} is a ${pageCount}-page document with readable text on ${readable} page${readable === 1 ? "" : "s"}.`
    : `No readable text was found in ${input.name}.`;
  return {
    id: "overview",
    title: "Overview",
    kind: "overview",
    pageStart: pageCount > 0 ? 1 : 0,
    pageEnd: pageCount,
    summary,
    body: summary,
    terms: concepts.slice(0, 8).map(concept => concept.key),
    links: concepts.slice(0, 8).map(concept => concept.page.id),
    sources: [],
  };
}

function buildSourcePages(pages: ParsedPage[], concepts: ConceptDraft[]): WikiPage[] {
  return pages.map(page => {
    const links = concepts
      .filter(concept => containsWord(page.text, concept.key))
      .map(concept => concept.page.id)
      .slice(0, 8);
    const snippets: WikiSourceRef[] = sourceSnippets(page.text)
      .map(snippet => ({ page: page.page, snippet }));
    return {
      id: `page-${page.page}`,
      title: `Page ${page.page}`,
      kind: "source" as const,
      pageStart: page.page,
      pageEnd: page.page,
      summary: sourceSummary(page.text),
      body: page.text,
      terms: topTerms(page.text, 12),
      links,
      sources: snippets,
    };
  });
}

function linkConcepts(concepts: ConceptDraft[]): WikiPage[] {
  return concepts.map((concept, index) => {
    const relatedConcepts = concepts
      .filter((other, otherIndex) => otherIndex !== index && other.pages.some(page => concept.pages.includes(page)))
      .slice(0, 4)
      .map(other => other.page.id);
    const sourceIds = concept.pages.slice(0, 4).map(page => `page-${page}`);
    return { ...concept.page, links: unique([...relatedConcepts, ...sourceIds]).slice(0, 8) };
  });
}

export function buildStudyWiki(input: StudyWikiInput): StudyWiki {
  const text = typeof input.text === "string" ? input.text : "";
  const parsed = parsePages(text);
  const declaredPages = Number.isFinite(input.pageCount) ? Math.max(0, Math.trunc(input.pageCount)) : 0;
  const maxParsedPage = parsed.reduce((max, page) => Math.max(max, page.page), 0);
  const pageCount = Math.max(1, declaredPages, maxParsedPage);

  const concepts = buildConcepts(parsed);
  const overview = buildOverview(
    { ...input, text },
    pageCount,
    parsed.map(page => page.page),
    concepts,
  );
  const sourcePages = buildSourcePages(parsed, concepts);
  const conceptPages = linkConcepts(concepts);
  const index: WikiIndexEntry[] = [overview, ...conceptPages].map(page => ({
    id: page.id,
    title: page.title,
    kind: page.kind,
    pageStart: page.pageStart,
    pageEnd: page.pageEnd,
    terms: page.terms,
  }));

  return {
    docId: input.docId,
    name: input.name,
    pageCount,
    pages: [overview, ...sourcePages, ...conceptPages],
    index,
    overview,
  };
}

function pageTokens(page: WikiPage): string[] {
  return keywordsIn([page.title, page.summary, page.body, page.terms.join(" ")].join(" "));
}

interface ScoredPage {
  page: WikiPage;
  score: number;
}

function scorePages(pages: WikiPage[], queryTerms: string[]): ScoredPage[] {
  if (!queryTerms.length) return [];
  const docs = pages.map(page => {
    const tokens = pageTokens(page);
    const frequency = new Map<string, number>();
    for (const token of tokens) frequency.set(token, (frequency.get(token) ?? 0) + 1);
    return { page, frequency, length: Math.max(1, tokens.length) };
  });
  if (!docs.length) return [];

  const total = docs.length;
  const averageLength = docs.reduce((sum, doc) => sum + doc.length, 0) / total || 1;
  const documentFrequency = new Map<string, number>();
  for (const doc of docs) {
    for (const term of doc.frequency.keys()) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }

  const k1 = 1.2;
  const b = 0.75;
  const scored: ScoredPage[] = [];
  for (const doc of docs) {
    let score = 0;
    for (const term of queryTerms) {
      const frequency = doc.frequency.get(term) ?? 0;
      if (!frequency) continue;
      const df = documentFrequency.get(term) ?? 0;
      const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
      score += idf * (frequency * (k1 + 1)) /
        (frequency + k1 * (1 - b + b * doc.length / averageLength));
    }
    if (score > 0) scored.push({ page: doc.page, score });
  }

  return scored.sort((left, right) =>
    right.score - left.score ||
    left.page.pageStart - right.page.pageStart ||
    compareText(left.page.id, right.page.id));
}

function formatPageBlock(page: WikiPage): string {
  const maxSources = page.kind === "concept" ? MAX_CONCEPT_SNIPPETS : MAX_SOURCE_SNIPPETS;
  const lines = [
    `## ${page.title} (${page.kind}, pages ${page.pageStart}-${page.pageEnd})`,
    page.summary,
  ];
  for (const source of page.sources.slice(0, maxSources)) {
    lines.push(`[Page ${source.page}]\n${source.snippet}`);
  }
  return `${lines.filter(line => line.length > 0).join("\n")}\n\n`;
}

function formatOverviewBlock(wiki: StudyWiki): string {
  const conceptEntries = wiki.index.filter(entry => entry.kind === "concept");
  const lines = [
    `## ${wiki.name} overview (overview, pages ${wiki.overview.pageStart}-${wiki.overview.pageEnd})`,
    wiki.overview.summary,
  ];
  if (conceptEntries.length) {
    lines.push("Index:");
    for (const entry of conceptEntries) {
      lines.push(`- ${entry.title} (pages ${entry.pageStart}-${entry.pageEnd})`);
    }
  }
  return `${lines.join("\n")}\n\n`;
}

function normalizeBudget(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MAX_CHARS;
  return Math.max(0, Math.floor(value));
}

export function retrieveStudyContext(wiki: StudyWiki, query: string, maxChars = DEFAULT_MAX_CHARS): StudyContext {
  const budget = normalizeBudget(maxChars);
  const queryTerms = unique(keywordsIn(typeof query === "string" ? query : ""));
  const candidates = wiki.pages.filter(page => page.kind !== "overview");
  const scored = scorePages(candidates, queryTerms).slice(0, MAX_RETRIEVED_PAGES);

  const includeOverview = queryTerms.length === 0 || scored.length === 0 || scored.length < 3;
  const parts: string[] = [];
  const pageIds: string[] = [];
  const citations: StudyCitation[] = [];
  const seenCitations = new Set<string>();
  let remaining = budget;
  let truncated = false;

  const append = (block: string): "full" | "partial" | "none" => {
    if (remaining <= 0) return "none";
    if (block.length <= remaining) {
      parts.push(block);
      remaining -= block.length;
      return "full";
    }
    if (remaining < MIN_PARTIAL_BLOCK) return "none";
    parts.push(block.slice(0, remaining));
    remaining = 0;
    return "partial";
  };

  const addCitations = (page: WikiPage) => {
    const maxSources = page.kind === "concept" ? MAX_CONCEPT_SNIPPETS : MAX_SOURCE_SNIPPETS;
    for (const source of page.sources.slice(0, maxSources)) {
      const key = `${page.id}:${source.page}:${source.snippet}`;
      if (seenCitations.has(key)) continue;
      seenCitations.add(key);
      citations.push({ pageId: page.id, page: source.page, snippet: source.snippet });
    }
  };

  for (const item of scored) {
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    const block = formatPageBlock(item.page);
    const result = append(block);
    if (result === "none") {
      truncated = true;
      break;
    }
    pageIds.push(item.page.id);
    if (result === "full") addCitations(item.page);
    else truncated = true;
  }

  if (budget > 0 && includeOverview) {
    const result = append(formatOverviewBlock(wiki));
    if (result !== "none") pageIds.push("overview");
    if (result === "partial") truncated = true;
  }

  const text = parts.join("");
  return {
    text,
    context: text,
    pageIds,
    selectedPageIds: pageIds,
    citations,
    truncated,
    charCount: text.length,
  };
}
