const ALLOWED_TAGS = new Set(["B", "STRONG", "I", "U", "MARK", "SPAN", "BR", "P", "DIV", "IMG"]);
const BLOCK_TAGS = new Set(["P", "DIV"]);

function parse(html: string) {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

function safeStyle(value: string) {
  const rules: string[] = [];
  for (const match of value.matchAll(/(?:^|;)\s*(font-size|background-color)\s*:\s*([^;]+)/gi)) {
    const name = match[1].toLowerCase();
    const val = match[2].trim();
    if (name === "font-size" && /^\d+(?:\.\d+)?(?:px|em|%)?$/i.test(val)) rules.push(`font-size: ${val}`);
    if (name === "background-color" && (/^#[0-9a-f]{3,8}$/i.test(val) || /^rgba?\([\d.,\s%]+\)$/i.test(val))) {
      rules.push(`background-color: ${val}`);
    }
  }
  return rules.join("; ");
}

function clean(node: Node, out: Node) {
  if (node.nodeType === Node.TEXT_NODE) {
    out.appendChild(document.createTextNode(node.textContent ?? ""));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as HTMLElement;
  const tag = element.tagName.toUpperCase();
  if (tag === "SCRIPT" || tag === "STYLE" || tag === "IFRAME" || tag === "OBJECT") return;
  if (!ALLOWED_TAGS.has(tag)) {
    for (const child of Array.from(element.childNodes)) clean(child, out);
    return;
  }
  const copy = document.createElement(tag.toLowerCase());
  if (tag === "IMG") {
    const src = element.getAttribute("src") ?? "";
    if (!/^data:image\//i.test(src)) return;
    copy.setAttribute("src", src);
    copy.setAttribute("alt", element.getAttribute("alt") ?? "Pasted image");
    copy.setAttribute("class", "note-inline-image");
  } else {
    const style = safeStyle(element.getAttribute("style") ?? "");
    if (style) copy.setAttribute("style", style);
  }
  for (const child of Array.from(element.childNodes)) clean(child, copy);
  out.appendChild(copy);
}

export function sanitizeNoteHtml(html: string | null | undefined): string {
  if (!html) return "";
  const source = parse(html);
  const result = document.createElement("div");
  for (const child of Array.from(source.childNodes)) clean(child, result);
  return result.innerHTML;
}

export function htmlToPlain(html: string | null | undefined): string {
  if (!html) return "";
  const withBreaks = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div)>/gi, "\n");
  return (parse(withBreaks).textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

export function htmlImages(html: string | null | undefined): string[] {
  if (!html) return [];
  return Array.from(parse(html).querySelectorAll("img"))
    .map(img => img.getAttribute("src") ?? "")
    .filter(src => /^data:image\//i.test(src));
}

export function titleFromText(text: string): string {
  const line = text.split(/\r?\n/).map(part => part.trim()).find(Boolean) ?? "";
  return line.slice(0, 60).trim();
}

export function escapeNoteText(text: string): string {
  return text.replace(/[&<>"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);
}

export function htmlWithImages(text: string, images: string[] = []): string {
  const body = text.trim() ? `<p>${escapeNoteText(text.trim()).replace(/\r?\n/g, "<br>")}</p>` : "";
  return body + images.map(src => /^data:image\//i.test(src) ? `<img class="note-inline-image" src="${src}" alt="Pasted image">` : "").join("");
}

export function isBlockTag(tag: string) {
  return BLOCK_TAGS.has(tag.toUpperCase());
}
