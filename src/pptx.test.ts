import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { convertPptx } from "./pptx";
import { openPdf } from "./testing/pdfjs";
import { withNotes } from "./presentationNotes";

async function presentation() {
  const zip = new JSZip();
  zip.file("ppt/presentation.xml", '<p:presentation xmlns:p="x"><p:sldSz cx="9144000" cy="6858000"/></p:presentation>');
  zip.file("ppt/slides/slide1.xml", '<p:sld xmlns:a="y"><a:t>Photosynthesis basics</a:t><a:t>Light reactions</a:t></p:sld>');
  zip.file("ppt/slides/_rels/slide1.xml.rels", '<Relationships><Relationship Id="rId2" Type="notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>');
  zip.file("ppt/notesSlides/notesSlide1.xml", '<p:notes xmlns:a="y"><a:t>1</a:t><a:t>Explain the Calvin cycle slowly.</a:t></p:notes>');
  const bytes = await zip.generateAsync({ type: "uint8array" });
  return new Blob([Uint8Array.from(bytes)], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}

describe("presentation import", () => {
  it("makes a searchable PDF page per slide and keeps speaker notes", async () => {
    const result = await convertPptx(await presentation(), new AbortController().signal);
    expect(result.notes).toEqual([{ page: 1, text: "Explain the Calvin cycle slowly." }]);
    const pdf = await openPdf(result.data);
    expect(pdf.numPages).toBe(1);
    const { items } = await (await pdf.getPage(1)).getTextContent();
    expect(items.map(item => ("str" in item ? item.str : "")).join(" ")).toContain("Photosynthesis basics");
  });

  it("embeds slide images so the assistant's page renderer can see them", async () => {
    const zip = new JSZip();
    zip.file("ppt/presentation.xml", '<p:presentation xmlns:p="x"><p:sldSz cx="7200000" cy="5400000"/></p:presentation>');
    zip.file("ppt/media/pic.png", Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PzWvWQAAAABJRU5ErkJggg==", "base64"));
    zip.file("ppt/slides/slide1.xml", '<p:sld xmlns:a="y" xmlns:r="z"><a:blip r:embed="rId1"/><a:t>Diagram</a:t></p:sld>');
    zip.file("ppt/slides/_rels/slide1.xml.rels", '<Relationships><Relationship Id="rId1" Type="image" Target="../media/pic.png"/></Relationships>');
    const blob = new Blob([Uint8Array.from(await zip.generateAsync({ type: "uint8array" }))]);
    const result = await convertPptx(blob, new AbortController().signal);
    expect(result.data.length).toBeGreaterThan(1000);
    expect(result.notes).toEqual([{ page: 1, text: "" }]);
  });

  it("adds speaker notes to the matching page block for the assistant", () => {
    const text = "[Page 1]\nSlide words here\n\n[Page 2]\nOther slide\n\n";
    expect(withNotes(text, [{ page: 2, text: "Say this out loud." }])).toContain("Speaker notes: Say this out loud.");
  });
});
