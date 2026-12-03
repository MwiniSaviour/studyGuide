import type { ReadingChunk } from "./voiceModels";

export const SPEECH_WPM = 180;

export interface ReadingPosition {
  fraction: number;
  elapsed: number;
  total: number;
}

function words(text: string) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function readingPosition(chunks: ReadingChunk[], index: number, rate = 1): ReadingPosition {
  if (!chunks.length) return { fraction: 0, elapsed: 0, total: 0 };
  const safeRate = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const current = Math.min(Math.max(0, Math.trunc(index)), chunks.length);
  let totalWords = 0;
  let elapsedWords = 0;
  for (let i = 0; i < chunks.length; i += 1) {
    const count = words(chunks[i].text);
    totalWords += count;
    if (i < current) elapsedWords += count;
  }
  const secondsPerWord = 60 / (SPEECH_WPM * safeRate);
  return {
    fraction: current / chunks.length,
    elapsed: elapsedWords * secondsPerWord,
    total: totalWords * secondsPerWord,
  };
}

export function formatClock(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}
