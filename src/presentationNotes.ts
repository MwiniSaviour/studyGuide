import { getStudyRecord, updateStudyRecord } from "./recent";

export interface SlideNote { page: number; text: string }

interface StoredNotes { id: string; notes: SlideNote[] }

const live = new WeakMap<object, SlideNote[]>();

export function rememberNotes(pdf: object, notes: SlideNote[] | undefined) {
  if (notes?.length) live.set(pdf, notes.filter(note => note.text && note.page > 0));
}

export function notesFor(pdf: object): SlideNote[] {
  return live.get(pdf) ?? [];
}

export async function saveNotes(id: string, notes: SlideNote[] | undefined) {
  if (!notes?.length) return;
  try {
    await updateStudyRecord<StoredNotes>(`presentation:${id}`, () => ({ id: `presentation:${id}`, notes }));
  } catch { /* notes are best effort; the slides still open */ }
}

export async function loadNotes(id: string): Promise<SlideNote[]> {
  try {
    const saved = await getStudyRecord<StoredNotes>(`presentation:${id}`);
    return Array.isArray(saved?.notes) ? saved.notes.filter(note => note && Number.isInteger(note.page) && typeof note.text === "string") : [];
  } catch { return []; }
}

/** Speaker notes are added to their slide's text block so the assistant cites the right slide. */
export function withNotes(text: string, notes: SlideNote[]): string {
  if (!notes.length) return text;
  const markers = [...text.matchAll(/\[Page (\d+)\]\n/g)];
  return markers.reduceRight((result, marker, index) => {
    const note = notes.find(item => item.page === Number(marker[1]));
    if (!note?.text) return result;
    const start = marker.index + marker[0].length;
    const end = index + 1 < markers.length ? markers[index + 1].index : result.length;
    const block = result.slice(start, end).trimEnd();
    return result.slice(0, start) + `${block}\nSpeaker notes: ${note.text}\n\n` + result.slice(end);
  }, text);
}
