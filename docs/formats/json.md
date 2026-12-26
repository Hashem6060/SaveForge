# JSON (`json`)

Basis: RFC 8259. No claim depends on a shipped artifact, so there is no REA evidence.

## Detection

Valid UTF-8 that parses as strict JSON, with an optional BOM. Object or array root: confidence 90.
Scalar root: 30.

## Editing and saving

- Only edited values are rewritten. Whitespace, key order, string escapes and number spelling of
  everything else are copied from the original.
- Integers beyond ±(2^53 − 1) are read as `bigint` and stay exact.
- A number written with `.` or an exponent keeps a `.0` when set to a whole number.
- New values are written compactly, without indentation.
- A string that holds a JSON object or array can be edited as that object or list. The string is
  rewritten by the same rules, and undo restores it exactly.

## Not supported (the file is then treated as plain text)

- Duplicate keys in one object.
- Comments, trailing commas, `NaN`, `Infinity`.
- UTF-16 and other non-UTF-8 encodings are not recognised at all.

## Fixtures

`fixtures/json/adarkroom.json`: A Dark Room 1.3 (adarkroom.doublespeakgames.com),
`localStorage.gameState` as written by `Engine.saveGame()`. The fire was lit in-game; stores, perks
and income were set through the game's `$SM` state API.
