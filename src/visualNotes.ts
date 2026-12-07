import type { NormalizedRegion } from "./imageSelection";

export interface VisualNote {
  page: number;
  text: string;
  createdAt: number;
  failed?: boolean;
  id?: string;
  source?: string;
  region?: NormalizedRegion;
}

export function imageDiscussionNote(answer: string, passage: { page: number; region?: NormalizedRegion },
  meta: { id?: string; createdAt?: number } = {}): VisualNote {
  const { region } = passage;
  const area = region
    ? ` (left ${region.left.toFixed(3)}, top ${region.top.toFixed(3)}, right ${region.right.toFixed(3)}, bottom ${region.bottom.toFixed(3)})`
    : "";
  return {
    page: passage.page,
    text: `[Page ${passage.page} · selected image region${area}]\n${answer.trim()}`,
    createdAt: meta.createdAt ?? Date.now(),
    id: meta.id ?? crypto.randomUUID(),
    source: "image-discussion",
    region,
  };
}

export function appendVisualNote(notes: VisualNote[], note: VisualNote): VisualNote[] {
  return note.id ? [...notes.filter(existing => existing.id !== note.id), note] : [...notes, note];
}

/** Keeps image-discussion notes written elsewhere from being lost by Ask AI's own note autosave. */
export function mergeStoredVisualNotes(own: VisualNote[], stored: VisualNote[]): VisualNote[] {
  const external = stored.filter(note => note.source === "image-discussion" && note.id);
  return [...own.filter(note => note.source !== "image-discussion" && !external.some(item => item.id === note.id)), ...external];
}

const STOPWORDS = new Set(["the", "a", "an", "and", "or", "of", "for", "on", "in", "to", "is", "are", "what", "does", "do", "how", "why", "with", "about", "this", "that", "it", "as", "by", "show", "describe"]);

export async function renderPageImage(pdf: { getPage(n: number): Promise<{ getViewport(options: { scale: number; rotation: number }): { width: number; height: number }; render(params: unknown): { promise: Promise<void>; cancel(): void } }> }, pageNumber: number, maxEdge = 1536, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  const page = await pdf.getPage(pageNumber);
  signal?.throwIfAborted();
  const base = page.getViewport({ scale: 1, rotation: 0 });
  const scale = Math.min(1, maxEdge / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale, rotation: 0 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const task = page.render({ canvas, viewport });
  const cancel = () => task.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    await task.promise;
    signal?.throwIfAborted();
    return canvas.toDataURL("image/jpeg", 0.7);
  } finally {
    signal?.removeEventListener("abort", cancel);
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function pageOrder(current: number, count: number): number[] {
  if (count < 1) return [];
  const start = Math.min(Math.max(1, current), count);
  const order = [start];
  for (let distance = 1; distance < count; distance++) {
    if (start + distance <= count) order.push(start + distance);
    if (start - distance >= 1) order.push(start - distance);
  }
  return order;
}

function pageBlocks(text: string): Map<number, string> {
  const blocks = new Map<number, string>();
  const matches = [...text.matchAll(/\[Page (\d+)\]\n/g)];
  matches.forEach((match, index) => {
    const start = match.index + match[0].length;
    const end = index + 1 < matches.length ? matches[index + 1].index : text.length;
    blocks.set(Number(match[1]), text.slice(start, end).trim());
  });
  return blocks;
}

export function hasUsableText(text: string): boolean {
  const blocks = [...pageBlocks(text).values()];
  return blocks.some(block => block.replace(/\s+/g, " ").length >= 60);
}

export function visibleNotes(text: string, question: string, notes: VisualNote[]): VisualNote[] {
  const blocks = pageBlocks(text);
  const words = (question.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(word => !STOPWORDS.has(word));
  return notes.filter(note => {
    if (note.failed || !note.text) return false;
    const block = blocks.get(note.page);
    const textPoor = block !== undefined ? block.replace(/\s+/g, " ").length < 60 : true;
    if (textPoor) return true;
    const available = note.text.toLowerCase();
    return words.some(word => available.includes(word));
  });
}

export function capNotes(notes: VisualNote[], maxCount = 8, maxChars = 2000): VisualNote[] {
  const result: VisualNote[] = [];
  let remaining = maxChars;
  for (const note of notes) {
    if (result.length >= maxCount || remaining <= 0) break;
    const text = note.text.slice(0, remaining);
    if (!text) break;
    result.push({ ...note, text });
    remaining -= text.length;
  }
  return result;
}
