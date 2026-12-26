# Plain text (`text`)

The whole file is one editable string. No structure is assumed.

## Detection

Non-empty valid UTF-8 without control characters other than tab, line feed and carriage return.
Confidence 20, so any structured format wins.

## Saving

The string is written as UTF-8. A leading BOM is hidden while editing and restored on save. Line
endings are whatever the edited string contains: an editor that normalises `\r\n` must restore it.

## Fixtures

`fixtures/text/luanti-env_meta.txt` and `luanti-map_meta.txt`: world files written by a Luanti
5.18.1 server (see [sqlite.md](sqlite.md)). Their `key = value` syntax is not parsed.
