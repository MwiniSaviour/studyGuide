// Saved passage discussions. They live with a document's notes so a chat can be reopened and continued.

export interface SavedTurn {
  role: "user" | "assistant";
  content: string;
  error?: boolean;
}

export interface SavedPassage {
  text: string;
  page: number;
  markId?: string;
  anchor?: { left: number; right: number; top: number; bottom: number };
  /** A serialized DOM range, so the passage can be highlighted again when the chat is saved. */
  range?: unknown;
  image?: { dataUrl: string; mime: string; pageNumber: number; region: unknown };
  pageText?: string;
  surroundingText?: string;
  pageTruncated?: boolean;
  pageRecognized?: boolean;
}

export interface SavedDiscussion {
  id: string;
  createdAt: number;
  updatedAt: number;
  passage: SavedPassage;
  turns: SavedTurn[];
}

export interface SavedRangeData {
  startPath: number[];
  endPath: number[];
  startOffset: number;
  endOffset: number;
  text: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isIndex = (value: unknown): value is number => isNumber(value) && Number.isInteger(value) && value >= 0;
const normalize = (value: string) => value.replace(/\s+/g, " ").trim();

function validateRange(value: unknown): SavedRangeData | null {
  if (!isRecord(value)) return null;
  const { startPath, endPath, startOffset, endOffset, text } = value;
  if (!Array.isArray(startPath) || !Array.isArray(endPath)) return null;
  if (!startPath.every(isIndex) || !endPath.every(isIndex)) return null;
  if (!isIndex(startOffset) || !isIndex(endOffset) || typeof text !== "string") return null;
  return { startPath: [...startPath], endPath: [...endPath], startOffset, endOffset, text };
}

function validateAnchor(value: unknown): SavedPassage["anchor"] {
  if (!isRecord(value)) return undefined;
  const { left, right, top, bottom } = value;
  if (![left, right, top, bottom].every(isNumber)) return undefined;
  return { left: left as number, right: right as number, top: top as number, bottom: bottom as number };
}

function validateImage(value: unknown): SavedPassage["image"] {
  if (!isRecord(value)) return undefined;
  if (typeof value.dataUrl !== "string" || typeof value.mime !== "string" || !isNumber(value.pageNumber)) return undefined;
  return { dataUrl: value.dataUrl, mime: value.mime, pageNumber: value.pageNumber, region: value.region };
}

/** Drops malformed or oversized fields from a passage before it is written to IndexedDB or an export. */
export function validateSavedPassage(value: unknown): SavedPassage | null {
  if (!isRecord(value) || typeof value.text !== "string") return null;
  if (!isNumber(value.page) || !Number.isInteger(value.page) || value.page < 1) return null;
  const passage: SavedPassage = { text: value.text, page: value.page };
  if (typeof value.markId === "string" && value.markId) passage.markId = value.markId;
  const anchor = validateAnchor(value.anchor);
  if (anchor) passage.anchor = anchor;
  const range = validateRange(value.range);
  if (range) passage.range = range;
  const image = validateImage(value.image);
  if (image) passage.image = image;
  if (typeof value.pageText === "string") passage.pageText = value.pageText;
  if (typeof value.surroundingText === "string") passage.surroundingText = value.surroundingText;
  if (typeof value.pageTruncated === "boolean") passage.pageTruncated = value.pageTruncated;
  if (typeof value.pageRecognized === "boolean") passage.pageRecognized = value.pageRecognized;
  return passage;
}

export function validateSavedTurns(value: unknown): SavedTurn[] | null {
  if (!Array.isArray(value)) return null;
  const turns: SavedTurn[] = [];
  for (const item of value) {
    if (!isRecord(item) || (item.role !== "user" && item.role !== "assistant")) continue;
    const content = typeof item.content === "string" ? item.content.slice(0, 20_000) : "";
    if (!content.trim() && !item.error) continue;
    turns.push({ role: item.role, content, ...(item.error ? { error: true } : {}) });
  }
  return turns;
}

export function validateSavedDiscussion(value: unknown): SavedDiscussion | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || !value.id.trim()) return null;
  if (!isNumber(value.createdAt) || !isNumber(value.updatedAt)) return null;
  const passage = validateSavedPassage(value.passage);
  const turns = validateSavedTurns(value.turns);
  if (!passage || !turns) return null;
  return { id: value.id, createdAt: value.createdAt, updatedAt: value.updatedAt, passage, turns };
}

/** Saved notes are user data from an older record: never let one bad discussion break the whole panel. */
export function validateSavedDiscussions(value: unknown): Record<string, SavedDiscussion> {
  const result: Record<string, SavedDiscussion> = {};
  if (!isRecord(value)) return result;
  for (const [key, item] of Object.entries(value)) {
    const discussion = validateSavedDiscussion(item);
    if (discussion) result[key] = discussion;
  }
  return result;
}

export function createSavedDiscussion(passage: SavedPassage, turns: SavedTurn[],
  meta: { id?: string; createdAt?: number } = {}): SavedDiscussion {
  const now = Date.now();
  return {
    id: meta.id || crypto.randomUUID(),
    createdAt: isNumber(meta.createdAt) ? meta.createdAt : now,
    updatedAt: now,
    passage: validateSavedPassage(passage) ?? { text: String(passage?.text ?? ""), page: 1 },
    turns: validateSavedTurns(turns) ?? [],
  };
}

/** A short label for the Notes panel: the newest question, then the first answer. */
export function discussionPreview(discussion: SavedDiscussion): string {
  const followUp = discussion.turns.find((turn, index) => index > 0 && turn.role === "user" && turn.content.trim() && !turn.error);
  const answer = discussion.turns.find(turn => turn.role === "assistant" && turn.content.trim() && !turn.error);
  const opening = discussion.turns.find(turn => turn.role === "user" && turn.content.trim());
  const source = followUp ?? answer ?? opening;
  return normalize(source?.content ?? discussion.passage.text).slice(0, 160);
}

/** Stores a live selection as node paths from document, so it survives a JSON export. */
export function serializeRange(range: Range | null | undefined): SavedRangeData | undefined {
  if (!range || typeof document === "undefined") return undefined;
  const pathOf = (node: Node): number[] | null => {
    const path: number[] = [];
    let current: Node | null = node;
    while (current && current !== document) {
      const parent: Node | null = current.parentNode;
      if (!parent) return null;
      let index = 0;
      for (let sibling = parent.firstChild; sibling && sibling !== current; sibling = sibling.nextSibling) index++;
      path.unshift(index);
      current = parent;
    }
    return current === document ? path : null;
  };
  try {
    const startPath = pathOf(range.startContainer);
    const endPath = pathOf(range.endContainer);
    if (!startPath || !endPath) return undefined;
    return { startPath, endPath, startOffset: range.startOffset, endOffset: range.endOffset, text: normalize(range.toString()) };
  } catch {
    return undefined;
  }
}

function textFallback(text: string): Range | null {
  if (typeof document === "undefined" || !text) return null;
  // The rendered page is the source of truth: sidebar notes can quote the same words.
  const layers = [...document.querySelectorAll(".textLayer")];
  for (const root of layers.length ? layers : [document]) {
    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const content = node.textContent ?? "";
        const index = content.indexOf(text);
        if (index < 0) continue;
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + text.length);
        return range;
      }
    } catch { /* the page may not be rendered */ }
  }
  return null;
}

/** Rebuilds a selection from a saved passage. Falls back to finding the exact text on the rendered page. */
export function restoreRange(value: unknown): Range | null {
  const saved = validateRange(value);
  if (!saved || typeof document === "undefined") return null;
  const nodeAt = (path: number[]): Node | null => {
    let node: Node = document;
    for (const index of path) {
      if (index >= node.childNodes.length) return null;
      node = node.childNodes[index];
    }
    return node;
  };
  try {
    const start = nodeAt(saved.startPath);
    const end = nodeAt(saved.endPath);
    if (!start || !end || !document.contains(start) || !document.contains(end)) return textFallback(saved.text);
    if (saved.startOffset > (start.textContent?.length ?? 0) || saved.endOffset > (end.textContent?.length ?? 0)) return textFallback(saved.text);
    const range = document.createRange();
    range.setStart(start, saved.startOffset);
    range.setEnd(end, saved.endOffset);
    return normalize(range.toString()) === saved.text ? range : textFallback(saved.text);
  } catch {
    return null;
  }
}
