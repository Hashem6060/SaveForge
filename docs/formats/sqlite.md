# SQLite (`sqlite`)

Basis: the SQLite file format, read and written by SQLite itself (sql.js).

## Detection

The 16-byte header `SQLite format 3\0`. Confidence 100.

## Model

Tables map to lists of rows, rows map column names to values. Integers are `bigint`, reals
`number`, text `string`, blobs `Uint8Array`. Views, virtual tables, generated columns and
SQLite's internal tables are not shown.

## Saving

- Unmodified: the original bytes.
- Modified: only the changed cells are updated, plus row inserts and deletes, in one transaction
  with foreign keys enforced. Schema, indexes and free pages are left to SQLite. The WAL or
  rollback-journal mode in the header is kept.
- The result is read back and compared with the edit. Nothing is returned if the database stored
  something else: type affinity conversion, a trigger, a cascade or an assigned key. The one
  accepted difference is a whole number stored as integer or real, as its column declares.
- Columns and tables cannot be added or removed.
- Rows keep their identity only while their cells are edited. Replacing a whole row object is
  saved as a delete and an insert, which can give it a new rowid.

## Limits

- Only the database file is read. Changes still in a `-wal` or `-journal` file are not seen, and
  such a file left beside the saved database may corrupt it. Close the game before editing.
- A table whose triggers modify rows cannot be edited where the trigger fires.
- Encrypted databases (e.g. SQLCipher) are not recognised.
- Text that is not valid UTF-8 displays with replacement characters; it is rewritten only if that
  cell is edited.

## Fixtures

Written by a Luanti 5.18.1 dedicated server running a minimal game whose one mod filled mod
storage, created the player `Brynja` (password `forge`) with privileges and placed one node.

- `fixtures/sqlite/luanti-auth.sqlite`: foreign key with `ON DELETE CASCADE`, `AUTOINCREMENT`.
- `fixtures/sqlite/luanti-map.sqlite`: 343 map blocks as blobs. The block encoding inside the
  blobs is unknown to SaveForge.
- `fixtures/sqlite/luanti-mod-storage.sqlite`: blob keys and values.
