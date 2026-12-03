import { describe, expect, it } from "vitest";
import { buildFolderTree, filesIn } from "./folderImport";

const item = (path: string) => ({ name: path.split("/").pop()!, path, file: new File(["x"], path.split("/").pop()!) });

describe("course folder tree", () => {
  it("nests files by their folder path and keeps names sorted", () => {
    const tree = buildFolderTree([item("Module 2/b.pdf"), item("Module 1/a.pdf"), item("Module 1/notes/c.pdf"), item("intro.pdf")]);
    expect(tree.map(node => node.name)).toEqual(["Module 1", "Module 2", "intro.pdf"]);
    const first = tree.find(node => node.name === "Module 1");
    expect(first?.kind).toBe("folder");
    if (first?.kind === "folder") {
      expect(first.children.map(node => node.name)).toEqual(["notes", "a.pdf"]);
      const notes = first.children.find(node => node.name === "notes");
      expect(notes?.kind).toBe("folder");
    }
  });

  it("returns only files whose checkbox ids were selected", () => {
    const tree = buildFolderTree([item("Module/a.pdf"), item("Module/b.pdf")]);
    const selected = filesIn(tree, new Set(["file:Module/a.pdf"]));
    expect(selected.map(file => file.path)).toEqual(["Module/a.pdf"]);
  });
});
