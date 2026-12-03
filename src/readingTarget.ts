import type { StudyActivity } from "./study";

export const DEFAULT_TARGET_WPM = 200;

export function countWords(text: string): number {
  return (text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) ?? []).length;
}

/** Word count for each 1-based page, taken from documentText's `[Page n]` blocks. */
export function pageWordCounts(text: string, pageCount: number): number[] {
  const counts = Array.from({ length: Math.max(0, pageCount) }, () => 0);
  const blocks = [...text.matchAll(/\[Page\s+(\d+)\]\s*([\s\S]*?)(?=\n\[Page\s+\d+\]|\s*$)/g)];
  for (const block of blocks) {
    const page = Number(block[1]);
    if (page >= 1 && page <= counts.length) counts[page - 1] = countWords(block[2]);
  }
  if (!blocks.length && counts.length === 1) counts[0] = countWords(text);
  return counts;
}

/** Words on the pages still to read, excluding the page currently open. */
export function wordsRemaining(pageWords: number[], currentPage: number): number {
  return pageWords.slice(currentPage).reduce((sum, words) => sum + words, 0);
}

export function targetMinutes(words: number, wpm: number): number | null {
  if (words <= 0 || !Number.isFinite(wpm) || wpm <= 0) return null;
  return Math.max(1, Math.round(words / wpm));
}

export function normalizeTargetWpm(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return DEFAULT_TARGET_WPM;
  return Math.min(1000, Math.max(50, Math.round(number)));
}

/** Your pace from saved reading sessions, without the old 5-minute / 3-page gate. */
export function readingStats(activities: StudyActivity[], docId: string, pageWords: number[]) {
  const relevant = activities.filter(activity => activity.docId === docId && activity.kind === "reading" &&
    activity.durationMs > 0 && (activity.pages ?? 0) > 0);
  const minutes = relevant.reduce((sum, activity) => sum + activity.durationMs, 0) / 60_000;
  const pages = relevant.reduce((sum, activity) => sum + (activity.pages ?? 0), 0);
  const avgMinutesPerPage = pages > 0 ? minutes / pages : null;
  const totalWords = pageWords.reduce((sum, words) => sum + words, 0);
  const avgWordsPerPage = pageWords.length > 0 ? totalWords / pageWords.length : 0;
  return {
    minutes,
    pages,
    avgMinutesPerPage,
    avgWordsPerPage,
    readingWpm: avgMinutesPerPage && avgWordsPerPage > 0 ? Math.round(avgWordsPerPage / avgMinutesPerPage) : null,
  };
}
