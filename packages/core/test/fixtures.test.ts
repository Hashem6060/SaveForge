// Real saves (see docs/formats/), checked against expected JSON from an independent source:
// Python's decoders (fixtures/make_expected.py) or, for SugarCube, the running game.
import { readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  applyEdit,
  diffValues,
  type Edit,
  encodeUtf8,
  History,
  type SaveDocument,
  type SaveValue,
} from "../src";
import { detected, FIXTURES, fixture, format } from "./support";

const EDITS: Record<string, Edit> = {
  "lzstring-sugarcube/forge-2.36.1.save": { op: "set", path: ["gold"], value: 999 },
  "lzstring-sugarcube/forge-2.37.3.save": { op: "set", path: ["hero", "level"], value: 40 },
  "json/adarkroom.json": { op: "set", path: ["stores", "wood"], value: 99999 },
  "base64-json/adarkroom-export.txt": { op: "set", path: ["stores", "wood"], value: 99999 },
  "gzip-json/bitburner.json.gz": { op: "set", path: ["data", "VersionSave"], value: "99" },
  "text/luanti-env_meta.txt": { op: "set", path: [], value: "day_count = 7\n" },
  "text/luanti-map_meta.txt": { op: "set", path: [], value: "seed = 1\n" },
  "sqlite/luanti-auth.sqlite": { op: "set", path: ["auth", 0, "last_login"], value: 42n },
  "sqlite/luanti-map.sqlite": {
    op: "set",
    path: ["blocks", 0, "data"],
    value: new Uint8Array([1, 2, 3]),
  },
  "sqlite/luanti-mod-storage.sqlite": {
    op: "set",
    path: ["entries", 2, "value"],
    value: encodeUtf8("99999"),
  },
};

const FILE_NAMES = [undefined, "slot.json", "slot.gz", "slot.sqlite", "slot.txt", "slot.sav"];

/** The shape of the expected JSON. */
function plain(value: SaveValue): unknown {
  if (value instanceof Map) {
    return Object.fromEntries([...value].map(([key, item]) => [key, plain(item)]));
  }
  if (Array.isArray(value)) return value.map(plain);
  if (value instanceof Uint8Array) return { $blob: Buffer.from(value).toString("base64") };
  return typeof value === "bigint" ? Number(value) : value;
}

const fixtures = readdirSync(FIXTURES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .flatMap(({ name }) =>
    readdirSync(new URL(`${name}/`, FIXTURES))
      .filter((file) => !file.endsWith(".expected.json"))
      .map((file) => [`${name}/${file}`, name] as const),
  );

it("has an edit case for every fixture", () => {
  expect(fixtures.map(([path]) => path).sort()).toEqual(Object.keys(EDITS).sort());
});

describe.each(fixtures)("%s", (path, id) => {
  const bytes = fixture(path);
  const saveFormat = format(id);

  it("is detected by content whatever the file is called", () => {
    for (const fileName of FILE_NAMES) expect(detected(bytes, fileName)).toBe(id);
  });

  it("parses to what an independent decoder reads", () => {
    const expected = JSON.parse(new TextDecoder().decode(fixture(`${path}.expected.json`)));
    expect(plain(saveFormat.parse(bytes).root)).toEqual(expected);
  });

  it("returns the original bytes when nothing, or nothing any more, is changed", () => {
    const doc = saveFormat.parse(bytes);
    expect(saveFormat.serialize(doc)).toBe(bytes);

    const history = new History<Edit>((edit) => applyEdit(doc, edit));
    history.apply(structuredClone(EDITS[path] as Edit));
    history.undo();
    expect(saveFormat.serialize(doc)).toBe(bytes);
    expect(bytes).toEqual(fixture(path));
  });

  it("saves only the edit, and editing back restores the content", () => {
    const save = (source: Uint8Array, edit: Edit): [Uint8Array, Edit, SaveDocument] => {
      const doc = saveFormat.parse(source);
      const inverse = applyEdit(doc, edit);
      const saved = saveFormat.serialize(doc);
      return [saved, inverse, saveFormat.parse(saved)];
    };
    const [edited, inverse, reread] = save(bytes, structuredClone(EDITS[path] as Edit));
    const changes = diffValues(saveFormat.parse(bytes).root, reread.root);
    expect(changes.map((change) => change.path)).toEqual([EDITS[path]?.path]);
    expect(changes[0]?.after).toEqual(EDITS[path]?.op === "set" ? EDITS[path].value : undefined);

    const [restored, , document] = save(edited, inverse);
    if (id === "sqlite") expect(document.root).toEqual(saveFormat.parse(bytes).root);
    else if (id === "gzip-json") expect(gunzipSync(restored)).toEqual(gunzipSync(bytes));
    else expect(restored).toEqual(bytes);
  });
});
