import { describe, expect, it } from "vitest";
import {
  applyEdit,
  applySplice,
  type ByteBuffer,
  diffBytes,
  diffValues,
  type Edit,
  equalValues,
  History,
  type SaveDocument,
  type SaveValue,
  type Splice,
} from "../src";

function documentOf(root: SaveValue): SaveDocument {
  return { formatId: "test", source: new Uint8Array(), root };
}

const sample = () =>
  new Map<string, SaveValue>([
    ["name", "Ada"],
    ["gold", 10],
    ["items", ["sword", "torch"]],
  ]);

describe("history", () => {
  it("undoes and redoes, restoring key order", () => {
    const doc = documentOf(sample());
    const history = new History<Edit>((edit) => applyEdit(doc, edit));
    history.apply({ op: "remove", path: ["name"] });
    history.apply({ op: "add", path: ["items", 1], value: "bow" });
    history.apply({ op: "set", path: ["gold"], value: 99 });
    const edited = structuredClone(doc.root);

    while (history.undo());
    expect(equalValues(doc.root, sample())).toBe(true);
    expect(history.canUndo).toBe(false);

    while (history.redo());
    expect(equalValues(doc.root, edited)).toBe(true);
  });

  it("drops the redo stack on a new edit and keeps it when an edit fails", () => {
    const doc = documentOf(sample());
    const history = new History<Edit>((edit) => applyEdit(doc, edit));
    history.apply({ op: "set", path: ["gold"], value: 1 });
    history.undo();
    expect(() => history.apply({ op: "set", path: ["missing"], value: 1 })).toThrow("Cannot set");
    expect(history.canRedo).toBe(true);
    history.apply({ op: "set", path: ["gold"], value: 2 });
    expect(history.canRedo).toBe(false);
  });

  it.each<Edit>([
    { op: "set", path: ["items", 2], value: 1 },
    { op: "add", path: ["items", 3], value: 1 },
    { op: "remove", path: ["items", -1] },
    { op: "add", path: ["gold"], value: 1 },
    { op: "set", path: ["gold", "deep"], value: 1 },
    { op: "remove", path: [] },
  ])("rejects %j without touching the document", (edit) => {
    const doc = documentOf(sample());
    expect(() => applyEdit(doc, edit)).toThrow();
    expect(equalValues(doc.root, sample())).toBe(true);
  });
});

describe("diff", () => {
  it("reports one removal from a list, not a change to every later item", () => {
    expect(diffValues(["a", "b", "c"], ["b", "c"])).toEqual([{ path: [0], before: "a" }]);
  });

  it("reports added, removed and changed keys", () => {
    const after = sample();
    after.delete("name");
    after.set("gold", 11).set("level", 2);
    expect(diffValues(sample(), after)).toEqual([
      { path: ["name"], before: "Ada" },
      { path: ["gold"], before: 10, after: 11 },
      { path: ["level"], after: 2 },
    ]);
  });

  it("finds byte runs, or the changed span when the length differs", () => {
    const before = Uint8Array.of(1, 2, 3, 4, 5);
    expect(diffBytes(before, Uint8Array.of(1, 9, 3, 9, 9))).toEqual([
      { offset: 1, before: Uint8Array.of(2), after: Uint8Array.of(9) },
      { offset: 3, before: Uint8Array.of(4, 5), after: Uint8Array.of(9, 9) },
    ]);
    expect(diffBytes(before, Uint8Array.of(1, 2, 7, 7, 4, 5))).toEqual([
      { offset: 2, before: Uint8Array.of(3), after: Uint8Array.of(7, 7) },
    ]);
  });
});

describe("hex editing", () => {
  it("overwrites, inserts and deletes with undo", () => {
    const original = Uint8Array.of(1, 2, 3, 4);
    const buffer: ByteBuffer = { bytes: original.slice() };
    const history = new History<Splice>((splice) => applySplice(buffer, splice));

    history.apply({ offset: 0, deleteCount: 1, insert: Uint8Array.of(9) });
    history.apply({ offset: 2, deleteCount: 0, insert: Uint8Array.of(7, 7) });
    history.apply({ offset: 4, deleteCount: 2, insert: new Uint8Array() });
    expect(buffer.bytes).toEqual(Uint8Array.of(9, 2, 7, 7));

    while (history.undo());
    expect(buffer.bytes).toEqual(original);
  });

  it("rejects a splice past the end", () => {
    const buffer = { bytes: Uint8Array.of(1) };
    expect(() => applySplice(buffer, { offset: 1, deleteCount: 1, insert: buffer.bytes })).toThrow(
      RangeError,
    );
  });
});
