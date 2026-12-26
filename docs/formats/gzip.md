# gzip JSON (`gzip-json`)

Basis: RFC 1952. A wrapper around [JSON](json.md).

## Detection

Magic `1f 8b 08`, a single member whose CRC-32 and length match the trailer, and a JSON payload.
Confidence 95. Truncated files, multi-member streams and trailing padding are rejected, because
recompressing them would silently drop or change bytes.

gzip content that is not JSON is not claimed.

## Saving

- Unmodified: the original bytes.
- Modified: the original header (timestamp, file name, OS byte) followed by a new deflate stream
  and trailer. Compression level follows the header's XFL byte (2 → 9, 4 → 1, otherwise 6). The
  compressed bytes are not expected to match the game's compressor.

## Fixtures

`fixtures/gzip-json/bitburner.json.gz`: Bitburner 3.0.2 (5b36fe2), a new game saved with
Options → Export Game. Header: no file name, XFL 0, OS byte `0x0a`.

Unknown: several Bitburner values, including `data.PlayerSave` (which holds money and skills), are
JSON documents stored inside strings. They are edited as strings; nested JSON is not expanded.
