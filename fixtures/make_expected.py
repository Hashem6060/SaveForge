"""Writes <fixture>.expected.json using Python's own decoders, independently of SaveForge.

The SugarCube fixtures are not covered: their expected values were reported by the game itself.

Run after adding or replacing a fixture: python fixtures/make_expected.py
"""

import base64
import gzip
import json
import pathlib
import sqlite3

ROOT = pathlib.Path(__file__).resolve().parent


def sqlite_tables(path):
    db = sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    names = db.execute(
        "SELECT name FROM sqlite_schema "
        "WHERE type = 'table' AND name NOT LIKE 'sqlite!_%' ESCAPE '!'"
    ).fetchall()

    def plain(value):
        return {"$blob": base64.b64encode(value).decode()} if isinstance(value, bytes) else value

    tables = {
        name: [
            {column: plain(row[column]) for column in row.keys()}
            for row in db.execute(f'SELECT * FROM "{name}" ORDER BY rowid')
        ]
        for (name,) in names
    }
    db.close()
    return tables


DECODERS = {
    "json": lambda path: json.loads(path.read_bytes()),
    "base64-json": lambda path: json.loads(base64.b64decode(path.read_bytes())),
    "gzip-json": lambda path: json.loads(gzip.decompress(path.read_bytes())),
    "text": lambda path: path.read_bytes().decode(),
    "sqlite": sqlite_tables,
}

for folder, decode in DECODERS.items():
    for path in sorted((ROOT / folder).iterdir()):
        if path.name.endswith(".expected.json"):
            continue
        expected = json.dumps(decode(path), ensure_ascii=False, separators=(",", ":"))
        path.with_name(f"{path.name}.expected.json").write_text(
            expected + "\n", encoding="utf-8", newline="\n"
        )
        print(f"{folder}/{path.name}")
