import type { PDFDocumentProxy } from "./pdf";
import { ocrSession } from "./lib/ocr";
import { notesFor, withNotes } from "./presentationNotes";

const MAX_DOC_CHARS = 400_000;

export type DocText = { text: string; truncated: boolean; recognized: boolean; contextPack?: boolean };
const textCache = new WeakMap<PDFDocumentProxy, { version: number; text: Promise<DocText> }>();

export function documentText(pdf: PDFDocumentProxy) {
  const session = ocrSession(pdf);
  const notes = notesFor(pdf);
  const version = (session?.version ?? 0) + notes.length * 1000;
  const hit = textCache.get(pdf);
  if (hit?.version === version) return hit.text;
  const text = (async () => {
    let text = "";
    let truncated = false;
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      const page = content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "")).join("")
        .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      const block = `[Page ${n}]\n${page}\n\n`;
      if (text.length + block.length > MAX_DOC_CHARS) {
        truncated = true;
        break;
      }
      text += block;
    }
    const recognized = !!session && (session.embedded.size > 0 || [...session.pages.values()].some((items) => items.length));
    return { text: withNotes(text, notes), truncated, recognized };
  })();
  textCache.set(pdf, { version, text });
  return text;
}

export function pagesFromDocumentText(text: string, pages: number[] | null | undefined) {
  if (!pages?.length) return text;
  const wanted = new Set(pages);
  return text.split(/(?=\[Page \d+\]\n)/).filter(part => {
    const match = /^\[Page (\d+)\]/.exec(part);
    return !!match && wanted.has(Number(match[1]));
  }).join("");
}

export { MAX_DOC_CHARS };
