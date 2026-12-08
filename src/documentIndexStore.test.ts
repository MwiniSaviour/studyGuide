import { beforeAll, describe, expect, it, vi } from "vitest";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { buildDocumentIndex } from "./documentIndex";
import { clearDocumentIndex, getDocumentIndex, saveDocumentIndex } from "./documentIndexStore";

beforeAll(() => {
  Object.assign(globalThis, { indexedDB: new IDBFactory(), IDBKeyRange });
});

function makeIndex(docId: string) {
  return buildDocumentIndex({ docId, text: "[Page 1]\nAlpha beta gamma.", pageCount: 1 });
}

describe("document index store", () => {
  it("round-trips an index through IndexedDB", async () => {
    const index = makeIndex("doc-roundtrip");

    expect(await saveDocumentIndex(index.docId, index)).toBe(true);

    const loaded = await getDocumentIndex(index.docId);
    expect(loaded.generation).toBe(0);
    expect(loaded.index).toEqual(index);
  });

  it("clears an index and rejects writes from an earlier generation", async () => {
    const index = makeIndex("doc-clear");
    await saveDocumentIndex(index.docId, index);

    const generation = await clearDocumentIndex(index.docId);
    expect(generation).toBe(1);
    expect((await getDocumentIndex(index.docId)).index).toBeUndefined();

    expect(await saveDocumentIndex(index.docId, index, generation - 1)).toBe(false);
    expect((await getDocumentIndex(index.docId)).index).toBeUndefined();

    expect(await saveDocumentIndex(index.docId, index, generation)).toBe(true);
    expect((await getDocumentIndex(index.docId)).index).toEqual(index);
  });

  it("ignores stored indexes from an older schema version", async () => {
    const index = makeIndex("doc-version");
    await saveDocumentIndex(index.docId, { ...index, version: 0 });

    expect((await getDocumentIndex(index.docId)).index).toBeUndefined();
  });

  it("fails safely when IndexedDB is unavailable", async () => {
    vi.resetModules();
    vi.stubGlobal("indexedDB", undefined);
    const fresh = await import("./documentIndexStore");
    const index = makeIndex("doc-no-idb");

    expect(await fresh.getDocumentIndex("doc-no-idb")).toEqual({ generation: 0 });
    expect(await fresh.saveDocumentIndex("doc-no-idb", index)).toBe(false);
    expect(await fresh.clearDocumentIndex("doc-no-idb")).toBe(0);

    vi.unstubAllGlobals();
  });
});
