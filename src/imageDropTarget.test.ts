// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { focusedImageDropHandler, imageFiles, registerImageDropTarget } from "./imageDropTarget";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("image drop targets", () => {
  it("returns the handler for the focused registered field", () => {
    const field = document.createElement("textarea");
    document.body.append(field);
    const handler = vi.fn();
    const unregister = registerImageDropTarget(field, handler);
    field.focus();
    expect(field.dataset.imageDrop).toBe("true");
    expect(focusedImageDropHandler()).toBe(handler);
    unregister();
    expect(focusedImageDropHandler()).toBeNull();
  });

  it("filters dropped files to images", () => {
    const image = new File(["x"], "photo.png", { type: "image/png" });
    const pdf = new File(["x"], "paper.pdf", { type: "application/pdf" });
    const list = { 0: image, 1: pdf, length: 2, item: (index: number) => index === 0 ? image : pdf } as unknown as FileList;
    expect(imageFiles(list)).toEqual([image]);
  });
});
