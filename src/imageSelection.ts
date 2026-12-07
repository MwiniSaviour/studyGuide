export interface NormalizedRegion {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A selected part of a rendered page image, ready to send to the assistant. */
export interface ImageSelection {
  /** The cropped region as a PNG data URL. */
  dataUrl: string;
  mime: "image/png";
  pageNumber: number;
  region: NormalizedRegion;
}

export interface DisplayRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Turns two points on the displayed image into an ordered, normalized rectangle. */
export function normalizeRegion(
  start: { x: number; y: number },
  end: { x: number; y: number },
): NormalizedRegion {
  return {
    left: clamp01(Math.min(start.x, end.x)),
    top: clamp01(Math.min(start.y, end.y)),
    right: clamp01(Math.max(start.x, end.x)),
    bottom: clamp01(Math.max(start.y, end.y)),
  };
}

/** A selection smaller than this is a click, not an area worth asking about. */
export function isUsableRegion(region: NormalizedRegion, min = 0.01) {
  return region.right - region.left >= min && region.bottom - region.top >= min;
}

/** Where the normalized selection sits inside a displayed canvas. */
export function displayRectFor(region: NormalizedRegion, box: DisplayRect): DisplayRect {
  return {
    left: box.left + region.left * box.width,
    top: box.top + region.top * box.height,
    width: (region.right - region.left) * box.width,
    height: (region.bottom - region.top) * box.height,
  };
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Converts a normalized selection into whole-pixel source coordinates on the rendered canvas. */
export function cropRectForRegion(region: NormalizedRegion, width: number, height: number): CropRect {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const left = clamp01(Math.min(region.left, region.right));
  const top = clamp01(Math.min(region.top, region.bottom));
  const right = clamp01(Math.max(region.left, region.right));
  const bottom = clamp01(Math.max(region.top, region.bottom));
  const sx = Math.min(w - 1, Math.floor(left * w));
  const sy = Math.min(h - 1, Math.floor(top * h));
  const ex = Math.max(sx + 1, Math.min(w, Math.ceil(right * w)));
  const ey = Math.max(sy + 1, Math.min(h, Math.ceil(bottom * h)));
  return { sx, sy, sw: ex - sx, sh: ey - sy };
}

/** Crops the selected region out of the viewer's already-rendered canvas. */
export function cropCanvasToDataUrl(source: HTMLCanvasElement, region: NormalizedRegion): string {
  const { sx, sy, sw, sh } = cropRectForRegion(region, source.width, source.height);
  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const context = out.getContext("2d");
  if (!context) {
    out.width = out.height = 0;
    throw new Error("The selected area couldn't be cropped.");
  }
  context.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  const url = out.toDataURL("image/png");
  out.width = out.height = 0;
  return url;
}

/** The text of one page from documentText's `[Page N]` format. */
export function pageTextFromDocument(text: string, pageNumber: number): string {
  const matches = [...text.matchAll(/\[Page (\d+)\]\n/g)];
  const index = matches.findIndex(match => Number(match[1]) === pageNumber);
  if (index === -1) return "";
  const start = (matches[index].index ?? 0) + matches[index][0].length;
  const end = index + 1 < matches.length ? (matches[index + 1].index ?? text.length) : text.length;
  return text.slice(start, end).trim();
}

export interface ImageContextInput {
  pageNumber: number;
  region: NormalizedRegion;
  pageText?: string;
  /** What a vision model saw, when one was available. */
  description?: string | null;
}

/** The document text sent with an image question: the crop's location, its interpretation, and the page text. */
export function buildImageDocumentText({ pageNumber, region, pageText, description }: ImageContextInput): string {
  const area = [
    `left ${region.left.toFixed(3)}`,
    `top ${region.top.toFixed(3)}`,
    `right ${region.right.toFixed(3)}`,
    `bottom ${region.bottom.toFixed(3)}`,
  ].join(", ");
  const image = description?.trim()
    ? `[What the selected image region shows]\n${description.trim()}`
    : "[What the selected image region shows]\nThe selected image region could not be visually interpreted because no vision-capable model is available. Use the page text below, and do not claim to have seen the image.";
  const page = pageText?.trim() || "(No extractable text on this page.)";
  return [
    `[Selected image region — page ${pageNumber}]`,
    `Area: ${area} (each value is a fraction of the page image).`,
    image,
    `[Page ${pageNumber} text]\n${page}`,
  ].join("\n\n");
}
