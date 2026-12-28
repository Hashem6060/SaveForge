// The behavior the UI is built on: typed input, nested JSON, search, batch, save-over, hex.
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  applyEdit,
  BACKUPS_KEPT,
  batchEdit,
  diffValues,
  type Edit,
  encodeUtf8,
  type Folder,
  fieldSession,
  findBytes,
  findValues,
  hexRows,
  matchesPath,
  openSave,
  saveInto,
  saveOver,
  searchBytes,
  sessionBytes,
  textToValue,
  zipFiles,
} from "../src";
import { fixture, format, registry } from "./support";

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/** A save whose player is stored as a JSON string, as Bitburner does. */
const nested = JSON.stringify({ player: JSON.stringify({ money: 5, name: "Ada" }), day: 1 });

describe("typed input", () => {
  it.each([
    ["12", 1, 12],
    ["1.5", 1, 1.5],
    ["12", 1n, 12n],
    ["9007199254740993", 1, 9007199254740993n],
    [" true ", false, true],
    ["12", "text", "12"],
    ["7", null, 7n],
    ["", null, null],
    ["hi", null, "hi"],
    ["0f a0", Uint8Array.of(0), Uint8Array.of(0x6f)],
  ])("reads %j in place of %o", (input, current, expected) => {
    const value = textToValue(input, current);
    // A blob that is printable text ("\0" is not) is edited as text, otherwise as hex.
    expect(value).toEqual(current instanceof Uint8Array ? Uint8Array.of(0x0f, 0xa0) : expected);
  });

  it("edits a text blob as text", () => {
    expect(textToValue("99", encodeUtf8("1250"))).toEqual(encodeUtf8("99"));
  });

  it.each([
    ["", 1],
    ["lots", 1],
    ["1.5", 1n],
    ["yes", true],
    ["abc", Uint8Array.of(0)],
  ])("refuses %j in place of %o", (input, current) => {
    expect(() => textToValue(input, current)).toThrow();
  });
});

describe("JSON inside a string", () => {
  it("is edited in place, diffed by field and restored exactly by undo", () => {
    const bytes = encodeUtf8(nested);
    const session = fieldSession(format("json"), bytes);
    if (session.kind !== "fields") throw new Error("expected fields");

    session.history.apply({ op: "set", path: ["player", "money"], value: 900 });
    expect(decode(sessionBytes(session))).toBe(nested.replace('money\\":5', 'money\\":900'));
    expect(diffValues(format("json").parse(bytes).root, session.doc.root)).toEqual([
      { path: ["player", "money"], before: 5, after: 900 },
    ]);

    session.history.undo();
    expect(sessionBytes(session)).toBe(bytes);
    session.history.redo();
    expect(decode(sessionBytes(session))).toContain('money\\":900');
  });

  it("rejects a path that leads nowhere inside the string", () => {
    const doc = format("json").parse(encodeUtf8(nested));
    const edit: Edit = { op: "set", path: ["player", "missing"], value: 1 };
    expect(() => applyEdit(doc, edit)).toThrow("Cannot set");
  });
});

describe("search", () => {
  const root = format("json").parse(encodeUtf8(nested)).root;
  const paths = (query: string, keep?: Set<string>) =>
    findValues(root, query, undefined, keep).map((leaf) => leaf.path.join("."));

  it("finds by name or value, looking inside JSON strings", () => {
    expect(paths("MONEY")).toEqual(["player.money"]);
    expect(paths("ada")).toEqual(["player.name"]);
    expect(findValues(root, "", "number").map((leaf) => leaf.value)).toEqual([5, 1]);
  });

  it("keeps an edited value listed after it stops matching", () => {
    expect(paths("nothing", new Set([JSON.stringify(["player", "money"])]))).toEqual([
      "player.money",
    ]);
  });
});

describe("batch edit", () => {
  it.each([
    ["stores.wood", ["stores", "wood"], true],
    ["auth.*.gold", ["auth", 0, "gold"], true],
    ["**.gold", ["gold"], true],
    ["**.gold", ["a", "b", "gold"], true],
    ["*.gold", ["gold"], false],
    ["stores", ["stores", "wood"], false],
  ])("matches %s against %j: %s", (pattern, path, expected) => {
    expect(matchesPath(pattern, path)).toBe(expected);
  });

  it("edits every file it can and reports the rest", () => {
    const wood = fixture("json/adarkroom.json");
    const results = batchEdit(
      registry,
      [
        { name: "a.json", bytes: wood },
        { name: "b.txt", bytes: fixture("base64-json/adarkroom-export.txt") },
        { name: "c.bin", bytes: Uint8Array.of(0, 1, 2) },
        { name: "d.json", bytes: encodeUtf8('{"stores":{"wood":"text stays text"}}') },
        { name: "e.json", bytes: encodeUtf8('{"stores":{"wood":true}}') },
      ],
      { path: "stores.wood", value: "5" },
    );

    expect(results.map((result) => [result.name, result.changed, Boolean(result.error)])).toEqual([
      ["a.json", 1, false],
      ["b.txt", 1, false],
      ["c.bin", 0, true],
      ["d.json", 1, false],
      ["e.json", 0, true],
    ]);
    expect(decode(results[0]?.bytes as Uint8Array)).toBe(
      decode(wood).replace('"wood":150', '"wood":5'),
    );
    expect(decode(results[3]?.bytes as Uint8Array)).toBe('{"stores":{"wood":"5"}}');
    expect(wood).toEqual(fixture("json/adarkroom.json"));
  });

  it("zips files without letting equal names overwrite each other", () => {
    const zipped = zipFiles([
      { name: "save", bytes: Uint8Array.of(1) },
      { name: "save", bytes: Uint8Array.of(2) },
    ]);
    expect(unzipSync(zipped)).toEqual({ save: Uint8Array.of(1), "2-save": Uint8Array.of(2) });
  });
});

describe("save over", () => {
  function memoryFolder(files: Record<string, string>) {
    const store = new Map(Object.entries(files).map(([name, text]) => [name, encodeUtf8(text)]));
    const folder: Folder = {
      read: async (name) => store.get(name),
      write: async (name, bytes) => void store.set(name, bytes.slice()),
      list: async () => [...store.keys()],
      remove: async (name) => void store.delete(name),
    };
    const contents = () =>
      Object.fromEntries([...store].map(([name, bytes]) => [name, decode(bytes)]));
    return { folder, contents };
  }

  const at = (second: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, second));
  const save = (folder: Folder, expected: string, next: string, second: number) =>
    saveOver(folder, "slot.sav", encodeUtf8(expected), encodeUtf8(next), at(second));

  it("backs up first and keeps the newest five, leaving other files alone", async () => {
    const { folder, contents } = memoryFolder({ "slot.sav": "v0", "slot.sav.notes.bak": "mine" });
    for (let i = 1; i <= 7; i++) await save(folder, `v${i - 1}`, `v${i}`, i);

    const { "slot.sav": current, "slot.sav.notes.bak": notes, ...backups } = contents();
    expect([current, notes]).toEqual(["v7", "mine"]);
    expect(Object.values(backups).sort()).toEqual(["v2", "v3", "v4", "v5", "v6"]);
    expect(Object.keys(backups)).toHaveLength(BACKUPS_KEPT);
    expect(Object.keys(backups)).toContain("slot.sav.2026-01-01T00-00-07-000Z.bak");
  });

  it("writes nothing when the file is missing or has changed", async () => {
    const { folder, contents } = memoryFolder({ "slot.sav": "newer" });
    await expect(save(folder, "older", "edited", 1)).rejects.toThrow("has changed since");
    expect(contents()).toEqual({ "slot.sav": "newer" });
    await expect(save(memoryFolder({}).folder, "v0", "v1", 1)).rejects.toThrow("There is no");
  });

  it("creates a missing file, and replaces one only when its contents are known", async () => {
    const { folder, contents } = memoryFolder({});
    const into = (known: string | undefined, next: string, second: number) => {
      const expected = known === undefined ? undefined : encodeUtf8(known);
      return saveInto(folder, "slot.sav", expected, encodeUtf8(next), at(second));
    };

    expect(await into(undefined, "v1", 1)).toEqual({ backup: undefined });
    // Another tab or the game wrote this: nothing may change without asking.
    expect(await into(undefined, "v2", 2)).toBeUndefined();
    expect(await into("stale", "v2", 3)).toBeUndefined();
    expect(contents()).toEqual({ "slot.sav": "v1" });

    const replaced = await into("v1", "v2", 4);
    expect(contents()).toEqual({ "slot.sav": "v2", [replaced?.backup ?? ""]: "v1" });
  });

  it("leaves the save alone when the backup cannot be written", async () => {
    const { folder, contents } = memoryFolder({ "slot.sav": "v0" });
    const failing: Folder = {
      ...folder,
      write: async (name, bytes) => folder.write(name, bytes.subarray(1)),
    };
    await expect(save(failing, "v0", "v1", 1)).rejects.toThrow("backup could not be verified");
    expect(contents()["slot.sav"]).toBe("v0");
  });
});

describe("opening", () => {
  it("falls back to raw bytes, saying why", () => {
    const unknown = openSave(registry, Uint8Array.of(0, 1, 2), "a.sav");
    expect(unknown.session.kind).toBe("hex");
    expect(unknown.notice).toContain("No format recognised");

    const broken = fixture("sqlite/luanti-auth.sqlite").slice(0, 200);
    const damaged = openSave(registry, broken, "a.db");
    expect(damaged.session.kind).toBe("hex");
    expect(damaged.notice).toContain("SQLite database could not read this file");
  });

  it("never edits the opened bytes in raw mode", () => {
    const bytes = Uint8Array.of(0, 1, 2);
    const { session } = openSave(registry, bytes, "a.sav");
    if (session.kind !== "hex") throw new Error("expected hex");
    session.history.apply({ offset: 0, deleteCount: 1, insert: Uint8Array.of(9) });
    expect(sessionBytes(session)).toEqual(Uint8Array.of(9, 1, 2));
    expect(bytes).toEqual(Uint8Array.of(0, 1, 2));
  });
});

describe("hex view", () => {
  const bytes = Uint8Array.from({ length: 20 }, (_, i) => i + 0x3e);

  it("lays out rows and marks changed bytes", () => {
    const original = bytes.slice();
    original[17] = 0;
    const rows = hexRows(bytes, original, 16, 4);
    expect(rows.map((row) => row.offset)).toEqual([16]);
    expect(rows[0]?.cells.map((cell) => [cell.hex, cell.char, cell.changed])).toEqual([
      ["4e", "N", false],
      ["4f", "O", true],
      ["50", "P", false],
      ["51", "Q", false],
    ]);
  });

  it("finds text, hex and 32-bit numbers, wrapping around", () => {
    expect(findBytes(bytes, searchBytes("text", "AB"), 0)).toBe(3);
    expect(findBytes(bytes, searchBytes("hex", "3e 3f"), 1)).toBe(0);
    expect(findBytes(bytes, searchBytes("int32", "1094795585"), 0)).toBe(-1);
    expect(searchBytes("int32", "-2")).toEqual(Uint8Array.of(0xfe, 0xff, 0xff, 0xff));
    expect(() => searchBytes("int32", "1.5")).toThrow("32 bits");
  });
});
