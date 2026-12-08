export const DOCUMENT_INDEX_VERSION = 1;

const MAX_CHUNK_CHARS = 900;
const SUMMARY_CHARS = 240;
const MAX_PAGE_TERMS = 10;

const EXAM_CUES = [
  "define",
  "explain",
  "describe",
  "compare",
  "calculate",
  "state",
  "list",
  "draw",
  "discuss",
  "why",
  "how",
  "formula",
  "law",
  "theorem",
];

const STOPWORDS = new Set([
  "a", "about", "above", "after", "again", "against", "all", "also", "am", "an", "and",
  "any", "are", "as", "at", "be", "because", "been", "before", "being", "below", "between",
  "both", "but", "by", "can", "could", "did", "do", "does", "doing", "done", "down", "during",
  "each", "etc", "few", "for", "from", "further", "had", "has", "have", "having", "he", "her",
  "here", "hers", "him", "his", "how", "i", "if", "in", "into", "is", "it", "its", "itself",
  "just", "may", "me", "might", "more", "most", "must", "my", "no", "nor", "not", "of", "off",
  "on", "once", "only", "or", "other", "our", "ours", "out", "over", "own", "same", "shall",
  "she", "should", "so", "some", "such", "than", "that", "the", "their", "theirs", "them",
  "then", "there", "these", "they", "this", "those", "through", "to", "too", "under", "until",
  "up", "very", "was", "we", "were", "what", "when", "where", "which", "while", "who", "whom",
  "why", "will", "with", "would", "you", "your", "yours",
]);

export interface IndexedChunk {
  id: string;
  page: number;
  text: string;
  tokens: number;
  terms: string[];
  cues: string[];
}

export interface IndexedPage {
  page: number;
  chars: number;
  tokens: number;
  summary: string;
  terms: string[];
  cues: string[];
}

export interface DocumentIndex {
  docId: string;
  version: number;
  builtAt: number;
  pageCount: number;
  fingerprint?: string;
  pages: IndexedPage[];
  chunks: IndexedChunk[];
  termFreq: Record<string, number>;
}

/** Cheap document-version fingerprint for deciding whether a stored index is still valid. */
export function documentIndexFingerprint(text: string): string {
  const value = String(text ?? "");
  if (!value) return "0::";
  return `${value.length}:${value.slice(0, 96)}:${value.slice(-96)}`;
}

interface PageBlock {
  page: number;
  text: string;
}

interface Span {
  text: string;
  offset: number;
}

export function indexTokenEstimate(text: string): number {
  return text.length ? Math.ceil(text.length / 4) : 0;
}

function words(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return matches.filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

function termCounts(text: string): Record<string, number> {
  const counts: Record<string, number> = Object.create(null);
  for (const word of words(text)) counts[word] = (counts[word] ?? 0) + 1;
  return counts;
}

function detectCues(text: string): string[] {
  const lower = text.toLowerCase();
  return EXAM_CUES.filter((cue) => new RegExp(`\\b${cue}\\b`, "u").test(lower));
}

function keyTerms(counts: Record<string, number>, limit = MAX_PAGE_TERMS): string[] {
  return Object.entries(counts)
    .sort(([left, leftCount], [right, rightCount]) => rightCount - leftCount || left.localeCompare(right))
    .slice(0, limit)
    .map(([term]) => term);
}

function summarize(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const sentences = clean.match(/[^.!?]+[.!?]*/g) ?? [clean];
  let summary = "";
  for (const sentence of sentences) {
    const next = summary ? `${summary} ${sentence.trim()}` : sentence.trim();
    if (summary && next.length > SUMMARY_CHARS) break;
    summary = next;
    if (summary.length >= SUMMARY_CHARS * 0.66) break;
  }
  summary = summary.trim();
  if (summary.length <= SUMMARY_CHARS) return summary;
  const cut = summary.slice(0, SUMMARY_CHARS);
  const space = cut.lastIndexOf(" ");
  return `${(space > 40 ? cut.slice(0, space) : cut).trim()}…`;
}

function parsePageBlocks(text: string): PageBlock[] {
  const source = text ?? "";
  const marker = /\[Page\s+(\d+)\]\s*\n?/giu;
  const matches = [...source.matchAll(marker)];
  if (!matches.length) {
    const clean = source.trim();
    return clean ? [{ page: 1, text: clean }] : [];
  }
  const byPage = new Map<number, string[]>();
  for (let i = 0; i < matches.length; i++) {
    const match = matches[i];
    const start = (match.index ?? 0) + match[0].length;
    const end = i + 1 < matches.length ? matches[i + 1].index ?? source.length : source.length;
    const page = Number(match[1]);
    const body = source.slice(start, end).trim();
    const parts = byPage.get(page);
    if (parts) parts.push(body);
    else byPage.set(page, [body]);
  }
  return [...byPage.entries()]
    .sort(([left], [right]) => left - right)
    .map(([page, parts]) => ({ page, text: parts.filter(Boolean).join("\n\n") }));
}

function splitSpanPieces(text: string): Span[] {
  const pieces: Span[] = [];
  const sentence = /[^.!?\n]+[.!?]*/g;
  let match: RegExpExecArray | null;
  while ((match = sentence.exec(text))) {
    const raw = match[0];
    if (!raw.trim()) continue;
    if (raw.length <= MAX_CHUNK_CHARS) {
      pieces.push({ text: raw, offset: match.index });
      continue;
    }
    let offset = match.index;
    let remaining = raw;
    while (remaining.length > MAX_CHUNK_CHARS) {
      let cut = remaining.lastIndexOf(" ", MAX_CHUNK_CHARS);
      if (cut <= 0) cut = MAX_CHUNK_CHARS;
      pieces.push({ text: remaining.slice(0, cut), offset });
      offset += cut;
      remaining = remaining.slice(cut);
    }
    if (remaining.trim()) pieces.push({ text: remaining, offset });
  }
  return pieces;
}

function makeChunk(page: number, offset: number, text: string): IndexedChunk {
  const terms = [...new Set(words(text))].sort();
  return {
    id: `p${page}:${offset}`,
    page,
    text,
    tokens: indexTokenEstimate(text),
    terms,
    cues: detectCues(text),
  };
}

function chunkPage(text: string, page: number): IndexedChunk[] {
  const pieces = splitSpanPieces(text);
  const chunks: IndexedChunk[] = [];
  let start: number | null = null;
  let end = 0;
  const flush = () => {
    if (start === null) return;
    const raw = text.slice(start, end);
    const leading = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (trimmed) chunks.push(makeChunk(page, start + leading, trimmed));
    start = null;
  };
  for (const piece of pieces) {
    const pieceStart = piece.offset;
    const pieceEnd = piece.offset + piece.text.length;
    if (start !== null && pieceEnd - start > MAX_CHUNK_CHARS) flush();
    if (start === null) start = pieceStart;
    end = pieceEnd;
  }
  flush();
  return chunks;
}

export function buildDocumentIndex(input: { docId: string; text: string; pageCount: number }): DocumentIndex {
  const blocks = parsePageBlocks(input.text);
  const pages: IndexedPage[] = [];
  const chunks: IndexedChunk[] = [];
  const termFreq: Record<string, number> = Object.create(null);

  for (const block of blocks) {
    const counts = termCounts(block.text);
    for (const [term, count] of Object.entries(counts)) {
      termFreq[term] = (termFreq[term] ?? 0) + count;
    }
    pages.push({
      page: block.page,
      chars: block.text.length,
      tokens: indexTokenEstimate(block.text),
      summary: summarize(block.text),
      terms: keyTerms(counts),
      cues: detectCues(block.text),
    });
    chunks.push(...chunkPage(block.text, block.page));
  }

  const parsedPageCount = pages.length ? Math.max(...pages.map((page) => page.page)) : 0;
  const pageCount = Number.isFinite(input.pageCount) && input.pageCount > 0
    ? Math.floor(input.pageCount)
    : parsedPageCount;

  return {
    docId: input.docId,
    version: DOCUMENT_INDEX_VERSION,
    builtAt: Date.now(),
    pageCount,
    fingerprint: documentIndexFingerprint(input.text),
    pages,
    chunks,
    termFreq,
  };
}

function chunkOffset(chunk: IndexedChunk): number {
  const colon = chunk.id.lastIndexOf(":");
  return colon >= 0 ? Number(chunk.id.slice(colon + 1)) || 0 : 0;
}

function renderChunks(chunks: IndexedChunk[]): string {
  const ordered = [...chunks].sort((left, right) => left.page - right.page || chunkOffset(left) - chunkOffset(right));
  let text = "";
  let lastPage: number | null = null;
  for (const chunk of ordered) {
    if (lastPage === null) text += `[Page ${chunk.page}]\n${chunk.text}`;
    else if (chunk.page !== lastPage) text += `\n\n[Page ${chunk.page}]\n${chunk.text}`;
    else text += `\n\n${chunk.text}`;
    lastPage = chunk.page;
  }
  return text;
}

export function retrieveIndexedContext(
  index: DocumentIndex,
  query: string,
  options: { maxChars: number; pages?: number[]; strictPages?: boolean },
): { text: string; pages: number[]; tokens: number; chunks: number } {
  const maxChars = Number.isFinite(options.maxChars) ? Math.max(0, Math.floor(options.maxChars)) : 0;
  if (!maxChars || !index.chunks.length) return { text: "", pages: [], tokens: 0, chunks: 0 };

  const queryTerms = [...new Set(words(query))];
  const queryCues = new Set(detectCues(query));
  const preferred = new Set(options.pages ?? []);
  const pool = options.strictPages && preferred.size
    ? index.chunks.filter((chunk) => preferred.has(chunk.page))
    : index.chunks;
  if (!pool.length) return { text: "", pages: [], tokens: 0, chunks: 0 };
  const termSets = new Map(pool.map((chunk) => [chunk.id, new Set(chunk.terms)]));

  const ranked = pool
    .map((chunk) => {
      const terms = termSets.get(chunk.id) ?? new Set<string>();
      const overlap = queryTerms.reduce((count, term) => count + (terms.has(term) ? 1 : 0), 0);
      const overlapScore = queryTerms.length ? (overlap / queryTerms.length) * 4 : 0;
      const cueScore = chunk.cues.length * 0.1 + chunk.cues.filter((cue) => queryCues.has(cue)).length * 0.5;
      const pageScore = preferred.has(chunk.page) ? 3 : 0;
      return { chunk, score: overlapScore + cueScore + pageScore };
    })
    .sort((left, right) => right.score - left.score
      || left.chunk.page - right.chunk.page
      || chunkOffset(left.chunk) - chunkOffset(right.chunk));

  const selected: IndexedChunk[] = [];
  const selectedPages = new Set<number>();
  let contentChars = 0;
  let markerChars = 0;

  for (const { chunk } of ranked) {
    const marker = selectedPages.has(chunk.page) ? 0 : `[Page ${chunk.page}]\n`.length;
    const separator = selected.length ? 2 : 0;
    if (contentChars + markerChars + marker + separator + chunk.text.length > maxChars) continue;
    selected.push(chunk);
    selectedPages.add(chunk.page);
    contentChars += chunk.text.length;
    markerChars += marker;
  }

  const ordered = [...selected].sort((left, right) => left.page - right.page || chunkOffset(left) - chunkOffset(right));
  const text = renderChunks(ordered);
  return {
    text,
    pages: [...new Set(ordered.map((chunk) => chunk.page))].sort((left, right) => left - right),
    tokens: indexTokenEstimate(text),
    chunks: ordered.length,
  };
}
