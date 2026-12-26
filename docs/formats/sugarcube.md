# SugarCube save (`lzstring-sugarcube`)

Disk saves and save codes of Twine games using the SugarCube story format, usually
`<story>-<date>-<time>.save`. [LZString](lzstring.md) around JSON.

Evidence: SugarCube's source, `src/save.js`, `src/state.js` and `src/lib/diff.js` at tag `v2.36.1`
and commit `ba17b123` (2.37.3), github.com/tmedwards/sugarcube-2 (BSD-2-Clause).

## Layout

`{ id, state: { index, delta | history, expired?, seed? }, ... }`

- `history` is a list of moments `{ title, variables, ... }`; `index` is the current one.
- `delta` replaces it when delta encoding is on (the default): the first moment in full, then each
  moment as changes from the one before. `0` deletes a key, `[1, from, to]` removes list items,
  `[2, value]` sets a value, `[3, time]` sets a date (old saves), an object recurses.
- `Set`, `Map`, `Date` and class instances are stored as `["(revive:…)", data]`.
- Up to 2.36, lists and sets are copied into every step, changed or not. 2.37 diffs inside lists.

## Detection

LZString text holding JSON with a string `id` and a `state` whose history can be replayed to an
object of variables at `index`. Confidence 99.

## Model

The document is `variables` at the current moment. Everything else is left as written. "LZString
JSON" in "Open as" shows the whole save instead.

## Saving

Only the steps into and out of the current moment are rewritten, and only for the variables that
changed. Changed lists are written whole. Before anything is returned the new history is replayed
and compared: the current moment must hold the edit and every other moment must be unchanged.

## Limits

- Earlier and later moments keep their old values, so going back in the game shows them.
- Loading runs the current passage again; a variable that passage sets will be overwritten.
- Games often store derived values beside the raw one (e.g. a level beside a score). SaveForge
  cannot know the relation.
- A history that changes properties inside a revived object is not decoded; the file opens as
  "LZString JSON".
- Games with their own save handler may store other data that SaveForge shows but does not
  interpret.

## Fixtures

`fixtures/lzstring-sugarcube/`: the same five-moment test story compiled with SugarCube 2.36.1 and
2.37.3, played in a browser and saved with the game's Save to Disk. Expected values are
`SugarCube.State.variables` as the running game reported them. Saves edited by SaveForge were
loaded back into both versions, which showed the new values and the old ones one step back.
