const STOP_WORDS = new Set(["about", "after", "according", "answer", "based", "document", "following", "from", "given", "into", "names", "page", "passage", "question", "source", "that", "their", "these", "this", "those", "text", "using", "which", "with", "would"]);

export function revealPages(text: string, page: number): number[] {
  const pages = new Set<number>([page]);
  for (const match of String(text).matchAll(/\b(?:p(?:ages?)?\.?\s*)(\d{1,4})(?:\s*(?:-|–|to|and|through)\s*(\d{1,4}))?\b/gi)) {
    const first = Number(match[1]);
    const last = match[2] ? Number(match[2]) : first;
    if (!Number.isFinite(first) || !Number.isFinite(last)) continue;
    for (let value = Math.min(first, last); value <= Math.max(first, last); value += 1) pages.add(value);
  }
  return [...pages];
}

export function revealTerms(text: string): string[] {
  const terms = String(text).toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  return [...new Set(terms.filter(term => !STOP_WORDS.has(term)))];
}
