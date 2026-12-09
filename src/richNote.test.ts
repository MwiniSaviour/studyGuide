// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { htmlImages, htmlToPlain, sanitizeNoteHtml, titleFromText } from "./richNote";

describe("rich notes", () => {
  it("keeps formatting and inline images while removing scripts and remote sources", () => {
    const html = '<p onclick="bad()">Hello <b>world</b></p><script>alert(1)</script>'
      + '<img src="data:image/png;base64,AA" alt="Pasted image"><img src="https://example.com/x.png">';
    const clean = sanitizeNoteHtml(html);
    expect(clean).toContain("<b>world</b>");
    expect(clean).toContain("data:image/png;base64,AA");
    expect(clean).toContain('class="note-inline-image"');
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("https://example.com");
    expect(htmlImages(clean)).toEqual(["data:image/png;base64,AA"]);
  });

  it("derives plain text and a title from the first line", () => {
    const html = "<p><strong>Powers of two</strong></p><p>second line</p>";
    expect(htmlToPlain(html)).toBe("Powers of two\nsecond line");
    expect(titleFromText(htmlToPlain(html))).toBe("Powers of two");
  });
});
