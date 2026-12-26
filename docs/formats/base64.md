# Base64 (`base64-json`, `base64-text`, `base64-gzip-json`)

Basis: RFC 4648. A wrapper around another format, used by export files and pasted save codes.

## Detection

At least 8 characters of one Base64 alphabet (standard or URL-safe), optionally padded, wrapped
over lines or surrounded by whitespace, whose decoded bytes another format recognises. Confidence
is the payload's plus 5.

## Saving

The original's alphabet, padding, line width, line ending and surrounding whitespace are kept.

## Limits

- A URL-safe code that happens to contain neither `-` nor `_` is indistinguishable from a standard
  one and is re-encoded with the standard alphabet.
- Game-specific framing around the Base64 (prefixes, `!END!` suffixes, URL escaping, extra
  obfuscation) is not handled.

## Fixtures

`fixtures/base64-json/adarkroom-export.txt`: A Dark Room 1.3, the save code returned by
`Engine.export64()` for the state in `fixtures/json/adarkroom.json`.
