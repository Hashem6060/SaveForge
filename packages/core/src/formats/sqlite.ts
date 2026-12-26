// SQLite saves as tables of rows. Format notes: docs/formats/sqlite.md
import { encodeUtf8, equalBytes } from "../bytes";
import { equalValues } from "../diff";
import type { SaveDocument, SaveFormat, SaveValue } from "./save-format";

/** The part of sql.js this format needs; pass the object `initSqlJs()` resolves to. */
export interface SqliteEngine {
  readonly Database: new (data: Uint8Array) => SqliteDatabase;
}

interface SqliteDatabase {
  run(sql: string, params?: unknown): unknown;
  prepare(sql: string): {
    step(): boolean;
    get(params: null, config: { useBigInt: true }): unknown[];
    free(): unknown;
  };
  export(): Uint8Array;
  close(): void;
}

interface Table {
  readonly name: string;
  readonly columns: string[];
  /** SQL expressions that identify one row. */
  readonly key: string[];
}

type Row = Map<string, SaveValue>;

/** Which stored row a parsed row object came from. */
interface Origin {
  readonly table: string;
  readonly key: SaveValue[];
}

const MAGIC = encodeUtf8("SQLite format 3\u0000");

function quote(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

/** An unambiguous, type-preserving rendering of stored values. */
function encode(values: SaveValue[]): string {
  return values
    .map((value) => {
      if (value instanceof Uint8Array) return `b${value.join(".")}`;
      if (typeof value === "string") return JSON.stringify(value);
      if (typeof value === "bigint") return `${value}n`;
      return Object.is(value, -0) ? "-0" : String(value);
    })
    .join(",");
}

/** Binding a JS number must store REAL, even when it has no fraction. */
function placeholder(value: SaveValue): string {
  return typeof value === "number" ? "CAST(? AS REAL)" : "?";
}

function query(db: SqliteDatabase, sql: string): SaveValue[][] {
  const statement = db.prepare(sql);
  try {
    const rows: SaveValue[][] = [];
    while (statement.step()) rows.push(statement.get(null, { useBigInt: true }) as SaveValue[]);
    return rows;
  } finally {
    statement.free();
  }
}

function readSchema(db: SqliteDatabase): Table[] {
  const tables: Table[] = [];
  // Views, virtual tables, their shadow tables and SQLite's own tables are not save data.
  const listed = query(
    db,
    `SELECT s.name, l.wr FROM sqlite_schema AS s
     JOIN pragma_table_list AS l ON l.schema = 'main' AND l.name = s.name
     WHERE l.type = 'table' AND s.type = 'table' AND s.name NOT LIKE 'sqlite!_%' ESCAPE '!'
     ORDER BY s.rowid`,
  );
  for (const [name, withoutRowid] of listed) {
    const info = query(db, `PRAGMA table_xinfo(${quote(name as string)})`);
    // cid, name, type, notnull, default, pk position, hidden (non-zero: generated)
    const columns = info.filter((column) => column[6] === 0n).map((column) => column[1] as string);
    let key: string[];
    if (withoutRowid === 1n) {
      key = info
        .filter((column) => column[5] !== 0n)
        .sort((a, b) => Number(a[5]) - Number(b[5]))
        .map((column) => quote(column[1] as string));
    } else {
      const taken = new Set(info.map((column) => (column[1] as string).toLowerCase()));
      const alias = ["_rowid_", "rowid", "oid"].find((candidate) => !taken.has(candidate));
      if (!alias) throw new Error(`Table "${name}" hides every rowid alias`);
      key = [alias];
    }
    tables.push({ name: name as string, columns, key });
  }
  return tables;
}

export function sqliteFormat(engine: SqliteEngine): SaveFormat {
  const origins = new WeakMap<Row, Origin>();

  function read(bytes: Uint8Array): { tables: Table[]; root: Map<string, Row[]> } {
    const db = new engine.Database(bytes);
    try {
      const tables = readSchema(db);
      const root = new Map<string, Row[]>();
      for (const { name, columns, key } of tables) {
        const selected = [...key, ...columns.map(quote)].join(",");
        const sql = `SELECT ${selected} FROM ${quote(name)} ORDER BY ${key.join(",")}`;
        const rows = query(db, sql).map((values) => {
          const row: Row = new Map(
            columns.map((column, i) => [column, values[key.length + i] as SaveValue]),
          );
          origins.set(row, { table: name, key: values.slice(0, key.length) });
          return row;
        });
        root.set(name, rows);
      }
      return { tables, root };
    } finally {
      db.close();
    }
  }

  /** The edited rows of every table, rejecting anything that would change the schema. */
  function editedRows(doc: SaveDocument, tables: Table[]): Map<string, Row[]> {
    const { root } = doc;
    if (!(root instanceof Map) || root.size !== tables.length) {
      throw new Error("Tables cannot be added or removed");
    }
    for (const { name, columns } of tables) {
      const rows = root.get(name);
      if (!Array.isArray(rows)) throw new Error(`Table "${name}" must stay a list of rows`);
      for (const row of rows) {
        if (
          !(row instanceof Map) ||
          row.size !== columns.length ||
          !columns.every((column) => row.has(column))
        ) {
          throw new Error(`Every row of "${name}" needs exactly the columns ${columns.join(", ")}`);
        }
        for (const [column, value] of row) {
          if (typeof value === "boolean" || Array.isArray(value) || value instanceof Map) {
            throw new Error(`SQLite cannot store the value of ${name}.${column}; use a number`);
          }
        }
      }
    }
    return root as Map<string, Row[]>;
  }

  function writeTable(db: SqliteDatabase, table: Table, stored: Row[], edited: Row[]): void {
    const { name, columns, key } = table;
    const where = key.map((part) => `${part} = ?`).join(" AND ");
    const remaining = new Map(stored.map((row) => [encode((origins.get(row) as Origin).key), row]));
    const updates: [Origin, Row, Row][] = [];
    const inserts: Row[] = [];

    for (const row of edited) {
      const origin = origins.get(row);
      const id = origin?.table === name ? encode(origin.key) : undefined;
      const before = id === undefined ? undefined : remaining.get(id);
      if (origin && before) {
        remaining.delete(id as string);
        updates.push([origin, before, row]);
      } else {
        inserts.push(row);
      }
    }

    for (const row of remaining.values()) {
      db.run(`DELETE FROM ${quote(name)} WHERE ${where}`, (origins.get(row) as Origin).key);
    }
    for (const [origin, before, row] of updates) {
      const changed = columns.filter(
        (column) => !equalValues(before.get(column) as SaveValue, row.get(column) as SaveValue),
      );
      if (changed.length === 0) continue;
      const values = changed.map((column) => row.get(column) as SaveValue);
      const assignments = changed.map((column, i) => {
        return `${quote(column)} = ${placeholder(values[i] as SaveValue)}`;
      });
      db.run(`UPDATE ${quote(name)} SET ${assignments.join(",")} WHERE ${where}`, [
        ...values,
        ...origin.key,
      ]);
    }
    for (const row of inserts) {
      const values = columns.map((column) => row.get(column) as SaveValue);
      db.run(
        `INSERT INTO ${quote(name)} (${columns.map(quote).join(",")})
         VALUES (${values.map(placeholder).join(",")})`,
        values,
      );
    }
  }

  return {
    id: "sqlite",
    name: "SQLite database",
    extensions: [".sqlite", ".sqlite3", ".db"],

    detect(bytes) {
      return equalBytes(bytes.subarray(0, MAGIC.length), MAGIC) ? 100 : 0;
    },

    parse(bytes) {
      return { formatId: "sqlite", source: bytes, root: read(bytes).root };
    },

    serialize(doc) {
      const stored = read(doc.source);
      if (equalValues(stored.root, doc.root)) return doc.source;
      const edited = editedRows(doc, stored.tables);

      let bytes: Uint8Array;
      const db = new engine.Database(doc.source);
      try {
        db.run("PRAGMA foreign_keys = ON");
        db.run("BEGIN");
        db.run("PRAGMA defer_foreign_keys = ON");
        for (const table of stored.tables) {
          const { name } = table;
          writeTable(db, table, stored.root.get(name) as Row[], edited.get(name) as Row[]);
        }
        db.run("COMMIT");
        bytes = db.export();
      } finally {
        db.close();
      }
      // `export` turns a WAL database into a rollback-journal one; keep the file's mode.
      bytes.set(doc.source.subarray(18, 20), 18);

      // Type affinity, triggers and cascades can store something other than what was
      // asked. Compare as unordered rows: new rows sort by their assigned rowid. A whole
      // number may come back as either integer or real, whichever the column declares.
      const written = read(bytes);
      for (const { name, columns } of stored.tables) {
        const [expected, actual] = [edited, written.root].map((root) =>
          (root.get(name) as Row[])
            .map((row) => {
              const values = columns.map((column) => row.get(column) as SaveValue);
              return encode(values.map((v) => (Number.isInteger(v) ? BigInt(v as number) : v)));
            })
            .sort()
            .join("\n"),
        );
        if (expected !== actual) {
          throw new Error(
            `The database would store table "${name}" differently than edited ` +
              "(column type conversion, a trigger or a cascade); nothing was saved",
          );
        }
      }
      return bytes;
    },
  };
}
