import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface Presentation {
  data: Uint8Array;
  notes: { page: number; text: string }[];
}

const EMU_PER_POINT = 12_700;

function entities(text: string) {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))).replace(/&amp;/g, "&");
}

function texts(xml: string): string[] {
  return [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map(match => entities(match[1]).trim()).filter(Boolean);
}

function slideSize(xml: string): { width: number; height: number } {
  const match = xml.match(/<p:sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/);
  return match ? { width: Number(match[1]) / EMU_PER_POINT, height: Number(match[2]) / EMU_PER_POINT }
    : { width: 720, height: 540 };
}

async function rels(zip: JSZip, slidePath: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const relPath = slidePath.replace("ppt/slides/", "ppt/slides/_rels/") + ".rels";
  const raw = await zip.file(relPath)?.async("string") ?? "";
  for (const match of raw.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Type="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    const target = match[3].replace(/^\.\.\//, "ppt/").replace(/^\//, "");
    map.set(match[1], target.startsWith("ppt/") ? target : `ppt/slides/${target}`);
  }
  return map;
}

/** Converts a .pptx to a PDF with one page per slide. Text and images stay in the PDF so reading, search,
 * focus mode and the assistant's page renderer all work the same way they do for other documents. */
export async function convertPptx(blob: Blob, signal: AbortSignal): Promise<Presentation> {
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  const slides = Object.keys(zip.files).filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => Number(a.match(/slide(\d+)/)![1]) - Number(b.match(/slide(\d+)/)![1]));
  if (!slides.length) throw new Error("No slides were found in this presentation.");

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const { width, height } = slideSize(await zip.file("ppt/presentation.xml")?.async("string") ?? "");
  const notes: { page: number; text: string }[] = [];

  for (let index = 0; index < slides.length; index++) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    const slide = slides[index];
    const xml = await zip.file(slide)!.async("string");
    const page = pdf.addPage([width, height]);
    const links = await rels(zip, slide);

    for (const match of xml.matchAll(/<a:blip[^>]*r:embed="([^"]+)"/g)) {
      const path = links.get(match[1]);
      const file = path && zip.file(path);
      if (!file) continue;
      const bytes = await file.async("uint8array");
      try {
        const image = /\.png$/i.test(path) ? await pdf.embedPng(bytes)
          : /\.(jpe?g)$/i.test(path) ? await pdf.embedJpg(bytes) : null;
        if (!image) continue;
        const scale = Math.min((width * 0.8) / image.width, (height * 0.7) / image.height, 1);
        page.drawImage(image, { x: (width - image.width * scale) / 2, y: height * 0.3,
          width: image.width * scale, height: image.height * scale });
      } catch { /* an unsupported image is skipped; the slide text still opens */ }
    }

    let y = height - 24;
    for (const line of texts(xml)) {
      const clean = line.replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
      if (!clean || y < 24) continue;
      const size = 13;
      const wraps = clean.match(new RegExp(`.{1,${Math.max(20, Math.floor(width / (size * 0.5)))}}`, "g")) ?? [clean];
      for (const wrap of wraps) {
        if (y < 24) break;
        page.drawText(wrap, { x: 18, y, size, font, color: rgb(0.15, 0.15, 0.15) });
        y -= size + 4;
      }
      y -= 4;
    }

    const notesRel = [...links.entries()].find(([, target]) => /notesSlide\d+\.xml$/i.test(target));
    const notesFile = notesRel && zip.file(notesRel[1]);
    const noteText = notesFile ? texts(await notesFile.async("string"))
      .filter(line => !/^\d+$/.test(line)).join(" ").trim() : "";
    notes.push({ page: index + 1, text: noteText });
  }
  return { data: await pdf.save(), notes };
}
