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

export function findRevealTargets(pages: number[], text: string, root: ParentNode = document): HTMLElement[] {
  const needle = String(text || "").trim().toLowerCase();
  const terms = revealTerms(needle);
  const targets: HTMLElement[] = [];
  for (const target of pages) {
    const pageElement = root.querySelector<HTMLElement>(`.page[data-page-number="${target}"]`);
    if (!pageElement) continue;
    const spans = [...pageElement.querySelectorAll<HTMLElement>(".textLayer span")];
    if (!spans.length) {
      targets.push(pageElement);
      continue;
    }
    const pageText = spans.map(span => span.textContent || "").join(" ").toLowerCase();
    const coverage = terms.filter(term => pageText.includes(term)).length / Math.max(1, terms.length);
    const lengthRatio = needle.replace(/\s+/g, "").length / Math.max(1, pageText.replace(/\s+/g, "").length);
    const wholePage = !terms || coverage >= 0.85 && lengthRatio >= 0.6
      || needle.length > 120 && coverage >= 0.6 && lengthRatio >= 0.4;
    const matches = wholePage ? spans : spans.filter(span => {
      const value = (span.textContent || "").toLowerCase();
      return terms.some(term => value.includes(term));
    });
    if (wholePage || matches.length > 12) targets.push(pageElement);
    else targets.push(...matches);
  }
  return targets;
}
