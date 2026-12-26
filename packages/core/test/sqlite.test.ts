import { describe, expect, it } from "vitest";
import { applyEdit, type Edit, type SaveValue } from "../src";
import { engine, fixture, format } from "./support";

const sqlite = format("sqlite");

function database(...statements: string[]): Uint8Array {
  const db = new engine.Database();
  for (const statement of statements) db.run(statement);
  const bytes = db.export();
  db.close();
  return bytes;
}

/** Runs `sql` against a saved file, bypassing the code under test. */
function select(bytes: Uint8Array, sql: string): unknown[][] {
  const db = new engine.Database(bytes);
  const rows = db.exec(sql)[0]?.values ?? [];
  db.close();
  return rows;
}

function save(bytes: Uint8Array, ...edits: Edit[]): Uint8Array {
  const doc = sqlite.parse(bytes);
  for (const edit of edits) applyEdit(doc, edit);
  return sqlite.serialize(doc);
}

function rows(bytes: Uint8Array, table: string): Map<string, SaveValue>[] {
  const root = sqlite.parse(bytes).root as Map<string, Map<string, SaveValue>[]>;
  return root.get(table) ?? [];
}

const row = (values: Record<string, SaveValue>) => new Map(Object.entries(values));

describe("sqlite", () => {
  const bytes = database(
    "CREATE TABLE hero (id INTEGER PRIMARY KEY, name TEXT UNIQUE, gold INTEGER, luck REAL, any)",
    "CREATE INDEX hero_gold ON hero (gold)",
    "CREATE VIEW rich AS SELECT * FROM hero WHERE gold > 10",
    "INSERT INTO hero VALUES (1, 'Ada', 9223372036854775807, 1.0, 2.0), (2, 'Bo', 5, 0.5, x'')",
  );

  it("keeps integer, real, text and blob apart", () => {
    const [ada, bo] = rows(bytes, "hero");
    expect(ada).toEqual(row({ id: 1n, name: "Ada", gold: 9223372036854775807n, luck: 1, any: 2 }));
    expect(bo?.get("any")).toEqual(new Uint8Array());

    const saved = save(
      bytes,
      { op: "set", path: ["hero", 0, "gold"], value: 9223372036854775806n },
      { op: "set", path: ["hero", 0, "any"], value: 3 },
      { op: "set", path: ["hero", 1, "any"], value: "a\u0000b" },
    );
    expect(
      select(saved, "SELECT CAST(gold AS TEXT), typeof(any), length(CAST(any AS BLOB)) FROM hero"),
    ).toEqual([
      ["9223372036854775806", "real", 3],
      ["5", "text", 3],
    ]);
  });

  it("adds and deletes rows and leaves the schema and source alone", () => {
    const untouched = bytes.slice();
    const saved = save(
      bytes,
      { op: "remove", path: ["hero", 0] },
      {
        op: "add",
        path: ["hero", 0],
        value: row({ id: 7n, name: "Cy", gold: 1n, luck: 2, any: null }),
      },
    );
    expect(select(saved, "SELECT id, name, typeof(luck) FROM hero ORDER BY id")).toEqual([
      [2, "Bo", "real"],
      [7, "Cy", "real"],
    ]);
    const schema = "SELECT type, name, sql FROM sqlite_schema ORDER BY name";
    expect(select(saved, schema)).toEqual(select(bytes, schema));
    expect(bytes).toEqual(untouched);
  });

  it("updates a WITHOUT ROWID table by its primary key", () => {
    const flags = database(
      "CREATE TABLE flags (scope TEXT, name TEXT, value INTEGER, PRIMARY KEY (name, scope)) WITHOUT ROWID",
      "INSERT INTO flags VALUES ('a', 'door', 0), ('b', 'door', 0)",
    );
    const saved = save(flags, { op: "set", path: ["flags", 1, "value"], value: 1n });
    expect(select(saved, "SELECT scope, value FROM flags ORDER BY scope")).toEqual([
      ["a", 0],
      ["b", 1],
    ]);
  });

  it("edits a file left in WAL mode", () => {
    const wal = bytes.slice();
    wal[18] = 2;
    wal[19] = 2;
    const saved = save(wal, { op: "set", path: ["hero", 1, "gold"], value: 50n });
    expect(rows(saved, "hero")[1]?.get("gold")).toBe(50n);
    expect([saved[18], saved[19]]).toEqual([2, 2]);
  });

  it("lets the column decide whether a whole number is an integer or a real", () => {
    const saved = save(
      bytes,
      { op: "set", path: ["hero", 0, "gold"], value: 12 },
      { op: "set", path: ["hero", 0, "luck"], value: 3n },
    );
    expect(select(saved, "SELECT typeof(gold), typeof(luck) FROM hero WHERE id = 1")).toEqual([
      ["integer", "real"],
    ]);
  });

  it.each([
    ["a type conversion", { op: "set", path: ["hero", 0, "gold"], value: "12" }],
    ["a fraction in an integer column", { op: "set", path: ["hero", 0, "id"], value: 1.5 }],
    ["a duplicate unique value", { op: "set", path: ["hero", 0, "name"], value: "Bo" }],
    ["a boolean", { op: "set", path: ["hero", 0, "gold"], value: true }],
    ["a missing column", { op: "remove", path: ["hero", 0, "gold"] }],
    ["a dropped table", { op: "remove", path: ["hero"] }],
  ] satisfies [string, Edit][])("refuses %s", (_, edit) => {
    expect(() => save(bytes, edit)).toThrow();
  });

  it("refuses an edit that a trigger would amplify", () => {
    const counted = database(
      "CREATE TABLE hero (gold INTEGER, edits INTEGER)",
      "CREATE TRIGGER tally AFTER UPDATE OF gold ON hero BEGIN UPDATE hero SET edits = edits + 1; END",
      "INSERT INTO hero VALUES (1, 0)",
    );
    expect(() => save(counted, { op: "set", path: ["hero", 0, "gold"], value: 2n })).toThrow(
      "differently than edited",
    );
  });

  it("never cascades or orphans rows behind the user's back", () => {
    const auth = fixture("sqlite/luanti-auth.sqlite");
    const removePlayer: Edit = { op: "remove", path: ["auth", 0] };
    expect(() => save(auth, removePlayer)).toThrow("differently than edited");

    const privileges = rows(auth, "user_privileges").map(
      (): Edit => ({ op: "remove", path: ["user_privileges", 0] }),
    );
    const saved = save(auth, removePlayer, ...privileges);
    expect(select(saved, "SELECT count(*) FROM auth")).toEqual([[0]]);
  });
});
